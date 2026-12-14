import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PUBLIC_FEEDS, checkTargetDate, validDate, validatePublicFeeds } from "./boatTodayPublicationGuard.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaultOutput = path.join(projectRoot, "public", "data", "boatrace");
const hasValue = (v) => v !== null && v !== undefined && v !== "" && (!Array.isArray(v) || v.length > 0);
const writeJson = (file, value) => fs.writeFile(file, JSON.stringify(value, null, 2) + "\n", "utf8");

async function readSnapshot(outputDir) {
	const rows = await Promise.all(PUBLIC_FEEDS.map(async (name) => {
		try {
			const bytes = await fs.readFile(path.join(outputDir, name));
			const feed = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
			if (!validDate(feed?.date) || !Array.isArray(feed?.venues)) throw new Error(name + ": invalid feed date/venues");
			return { name, bytes, feed };
		} catch (error) {
			if (error.code === "ENOENT") return { name, bytes: null, feed: null };
			throw error; // Corruption and permission errors must not be disguised as missing input.
		}
	}));
	return Object.fromEntries(rows.map((row) => [row.name, row]));
}
function assertTarget(targetDate, now) {
	const result = checkTargetDate(targetDate, now);
	if (!result.allowed) throw new Error(result.status + ": " + result.reason);
}
function raceMap(feed) {
	return new Map((feed?.venues ?? []).flatMap((v) => (v.races ?? []).map((r) => [String(v.venueCode).padStart(2, "0") + ":" + r.raceNo, r])));
}
function assertMaterialRetained(previous, next, label) {
	// Values may legitimately change after a new official observation; they must not disappear.
	const oldRaces = raceMap(previous), newRaces = raceMap(next);
	const sections = ["exhibitions", "oddsPreview", "beforeInfo", "officialBeforeInfo", "startExhibition"];
	function retained(a, b, where) {
		if (!hasValue(a)) return;
		if (!hasValue(b)) throw new Error("INITIAL_HOLD material lost: " + where);
		if (Array.isArray(a)) {
			if (!Array.isArray(b) || b.length < a.length) throw new Error("INITIAL_HOLD rows lost: " + where);
			if (a.every((row) => row && typeof row === "object" && row.frameNo != null)) {
				for (const row of a) retained(row, b.find((r) => Number(r.frameNo) === Number(row.frameNo)), where + "/frame" + row.frameNo);
			}
		} else if (typeof a === "object") {
			if (typeof b !== "object") throw new Error("INITIAL_HOLD section lost: " + where);
			for (const [key, value] of Object.entries(a)) retained(value, b[key], where + "/" + key);
		}
	}
	for (const [key, oldRace] of oldRaces) {
		const current = newRaces.get(key);
		if (!current) throw new Error("INITIAL_HOLD race lost: " + label + "/" + key);
		if (oldRace.result?.status === "cancelled" && current.result?.status !== "cancelled") {
			throw new Error("INITIAL_HOLD cancellation lost: " + label + "/" + key);
		}
		for (const section of sections) retained(oldRace[section], current[section], label + "/" + key + "/" + section);
		for (const section of ["payout3tan", "payout2tan", "payouts", "refunds", "refundText", "kimarite", "startInfo", "startInfos", "finishers", "finishOrder"]) {
			retained(oldRace.result?.[section], current.result?.[section], label + "/" + key + "/result/" + section);
		}
	}
}
export function buildResultsInitializationArgs({ targetDate, targetSession, outputDir }) {
	return ["scripts/updateBoatData.mjs", "--mode", "initial", "--target-date", targetDate,
		"--target-session", targetSession, "--output-dir", outputDir];
}
function runInitial(options) {
	const args = buildResultsInitializationArgs(options);
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, args, { cwd: projectRoot, stdio: "inherit" });
		child.on("error", reject);
		child.on("exit", (code) => code === 0 ? resolve() : reject(new Error("INITIAL_HOLD initial exited " + code)));
	});
}

export async function ensureBoatResultsInputs(
	{ mode = "results", targetDate, targetSession = "auto", outputDir = defaultOutput },
	{ now = () => new Date(), initialize = runInitial, log = console.log } = {},
) {
	if (mode !== "results") return { status: "NOT_RESULTS", mode };
	assertTarget(targetDate, now());
	const original = await readSnapshot(outputDir);
	for (const row of Object.values(original)) {
		if (row.feed?.date > targetDate) throw new Error("INITIAL_HOLD future feed: " + row.name);
	}
	const waiting = feed => feed?.source === "waiting-for-active-date-feed" && feed.venues.length === 0;
	const reasons = PUBLIC_FEEDS.filter((name) => original[name].feed?.date !== targetDate || waiting(original[name].feed));
	if (reasons.length === 0) {
		const feeds = Object.fromEntries(PUBLIC_FEEDS.map((name) => [name, original[name].feed]));
		validatePublicFeeds(feeds, feeds, targetDate, now());
		log("[results-inputs] RESULTS_READY date=" + targetDate + "; ordinary results path unchanged");
		return { status: "RESULTS_READY", targetDate, reasons };
	}
	const today = original[PUBLIC_FEEDS[0]].feed, details = original[PUBLIC_FEEDS[1]].feed;
	if (today?.date === targetDate && details?.date === targetDate && !isDeepStrictEqual(today, details)) {
		throw new Error("INITIAL_HOLD current-day today/detail disagree; no automatic merge");
	}
	const tempRoot = path.resolve(os.tmpdir());
	const staging = await fs.mkdtemp(path.join(tempRoot, "boat-results-initial-"));
	try {
		for (const row of Object.values(original)) if (row.bytes) await fs.writeFile(path.join(staging, row.name), row.bytes);
		// Both files have the same official feed contract. Seed a missing/stale sibling
		// from a real current-day snapshot, never by changing its date or inventing races.
		const current = details?.date === targetDate ? details : today?.date === targetDate ? today : null;
		if (current) {
			await writeJson(path.join(staging, PUBLIC_FEEDS[0]), current);
			await writeJson(path.join(staging, PUBLIC_FEEDS[1]), current);
		}
		log("[results-inputs] INITIAL_REQUIRED date=" + targetDate + " files=" + reasons.join(","));
		await initialize({ targetDate, targetSession, outputDir: staging });
		assertTarget(targetDate, now());
		const generated = await readSnapshot(staging);
		const feeds = Object.fromEntries(PUBLIC_FEEDS.map((name) => [name, generated[name].feed]));
		if (PUBLIC_FEEDS.some(name => waiting(feeds[name]))) throw new Error("INITIAL_HOLD daily reset still waiting for official data");
		// Missing input has no previous facts. Existing real feeds remain the baseline.
		const baseline = Object.fromEntries(PUBLIC_FEEDS.map((name) => [name, original[name].feed ?? feeds[name]]));
		validatePublicFeeds(feeds, baseline, targetDate, now());
		for (const name of PUBLIC_FEEDS) {
			if (original[name].feed?.date === targetDate) assertMaterialRetained(original[name].feed, feeds[name], name);
		}
		for (const name of PUBLIC_FEEDS) {
			const fresh = await fs.readFile(path.join(outputDir, name)).catch((e) => { if (e.code === "ENOENT") return null; throw e; });
			const before = original[name].bytes;
			if (fresh === null ? before !== null : before === null || !fresh.equals(before)) {
				throw new Error("INITIAL_HOLD input changed during initialization: " + name);
			}
		}
		// Existing workflow guards still validate after results and before commit/push.
		// No Git, Slack, EX or Pages operation is performed by this helper.
		await fs.mkdir(outputDir, { recursive: true });
		for (const name of PUBLIC_FEEDS) await fs.writeFile(path.join(outputDir, name), generated[name].bytes);
		log("[results-inputs] INITIAL_COMPLETED date=" + targetDate + "; continue ordinary results");
		return { status: "INITIAL_COMPLETED", targetDate, reasons };
	} finally {
		if (path.dirname(path.resolve(staging)) !== tempRoot) throw new Error("Unsafe temporary cleanup path");
		await fs.rm(staging, { recursive: true, force: true });
	}
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i < 0 ? fallback : process.argv[i + 1]; };
	ensureBoatResultsInputs({ targetDate: arg("--target-date"), targetSession: arg("--target-session", "auto"), outputDir: arg("--output-dir", defaultOutput) })
		.catch((error) => { console.error("[results-inputs] INITIAL_HOLD " + error.message); process.exitCode = 1; });
}
