import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { hasOfficialResultIdentity, hasExplicitOfficialResultInvalidation } from "./boatExhibitionSnapshotPreservation.mjs";
import { getBoatOperationalDateKey } from "./lib/boatOperationalDate.mjs";

export const PUBLIC_FEEDS = ["today.generated.json", "today-race-details.generated.json", "venue-extras.generated.json"];
const confirmed = (x) => ["confirmed", "finished"].includes(x?.status);
const stamp = (x) => typeof x === "string" && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(x) && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null;
export function jstToday(now = new Date()) {
	if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new Error("Invalid publication clock");
	return new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}
export function validDate(value) {
	return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
		Number.isFinite(Date.parse(value + "T00:00:00Z")) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
}
const result = (status, reason, date) => ({ status, reason, targetDate: validDate(date) ? date : "", allowed: status === "READY", exitCode: status === "READY" ? 0 : status.startsWith("SKIPPED_") ? 20 : 1 });
export function checkTargetDate(targetDate, now, phase = "start") {
	const today = getBoatOperationalDateKey(now);
	if (!validDate(targetDate)) return result("PUBLICATION_ERROR", "Missing or invalid target date", targetDate);
	if (targetDate < today) return result(phase === "start" ? "SKIPPED_OLD_DATE" : "SKIPPED_DATE_CHANGED", "Target " + targetDate + " is older than JST today " + today, targetDate);
	if (targetDate > today) {
		if(targetDate===jstToday(now)) return result("SKIPPED_BEFORE_CUTOVER", "New day is not active before 02:00 JST",targetDate);
		return result("PUBLICATION_ERROR", "Future target date " + targetDate + "; JST active day " + today, targetDate);
	}
	return result("READY", "Target matches JST today " + today, targetDate);
}
function raceMap(feed, targetDate) {
	if (!Array.isArray(feed.venues)) throw new Error("Missing venues array");
	const races = new Map(), venues = new Set();
	for (const venue of feed.venues) {
		const code = String(venue.venueCode ?? "").padStart(2, "0");
		if (!/^(0[1-9]|1\d|2[0-4])$/.test(code) || venues.has(code)) throw new Error("Invalid or duplicate venue " + code);
		venues.add(code);
		if (venue.date && venue.date !== targetDate) throw new Error("Mixed venue date " + code);
		if (!Array.isArray(venue.races)) throw new Error("Missing races array " + code);
		for (const race of venue.races) {
			if (!Number.isInteger(race.raceNo) || race.raceNo < 1 || race.raceNo > 12) throw new Error("Invalid race number");
			if (race.date && race.date !== targetDate) throw new Error("Mixed race date");
			if (race.raceId && !String(race.raceId).startsWith(targetDate.replaceAll("-", ""))) throw new Error("Mixed race ID date");
			const key = code + ":" + race.raceNo;
			if (races.has(key)) throw new Error("Duplicate race " + key);
			races.set(key, { race, code });
		}
	}
	return races;
}
const resultFields = ["finishOrder", "finishers", "startInfo", "startInfos", "payout3tan", "payout2tan", "payout3fuku", "payout2fuku", "payoutWide", "payoutWin", "payoutPlace", "payouts", "payoutsFull", "refunds", "refundText", "kimarite", "winningMethod", "winningMove"];
const facts = x => Object.fromEntries(["status", ...resultFields, "notes", "remarks"].map(k => [k, x?.[k] ?? null]));
const known = v => v !== null && v !== undefined && !/^(?:|[-－—ー]+|未取得|未公開|確認中|未設定|不明|N\/A)$/iu.test(String(v).trim());
const hasData = v => Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.values(v).some(hasData) : known(v);
function lostData(before, after) {
	if (!hasData(before)) return false;
	if (!hasData(after)) return true;
	if (Array.isArray(before)) return !Array.isArray(after) || after.filter(hasData).length < before.filter(hasData).length;
	if (before && typeof before === "object") return Object.keys(before).some(k => lostData(before[k], after?.[k]));
	return false;
}
function exhibitionFacts(race) {
	const result = new Map();
	const official = race?.officialBeforeInfo;
	const sources = [race?.exhibitions, race?.startExhibition, official?.exhibitionRows, official?.beforeInfo, official?.startExhibition, race?.beforeInfo, race?.originalExhibition];
	for (const rows of sources) {
		for (const row of Array.isArray(rows) ? rows : []) {
			const n = Number(row?.frameNo ?? row?.frame ?? row?.lane ?? row?.boatNumber ?? row?.boatNo ?? row?.teiban ?? row?.waku);
			if (!Number.isInteger(n) || n < 1 || n > 6) continue;
			const time = String(row.exhibitionTime ?? row.displayTime ?? row.tenjiTime ?? row["展示タイム"] ?? "").normalize("NFKC").replace(/\s*秒$/u, "").trim();
			const st = String(row.startTiming ?? row.stDisplay ?? row.st ?? "").normalize("NFKC").trim().toUpperCase();
			const course = String(row.course ?? row.entryCourse ?? row.approachCourse ?? "").normalize("NFKC").trim();
			// Preserve coverage, not an old value: legitimate new observations may correct values.
			if (/^\d+(?:\.\d+)?$/.test(time) && Number(time) > 0) result.set(n + "/time", true);
			if (/^[FL]?(?:0)?\.\d{2}$/.test(st)) result.set(n + "/ST", true);
			if (/^[1-6]$/.test(course)) result.set(n + "/course", true);
		}
	}
	return result;
}
function checkExhibitionCoverage(current, previous, label) {
	const next = exhibitionFacts(current);
	for (const key of exhibitionFacts(previous).keys()) if (!next.has(key)) throw new Error(label + ": exhibition regression boat " + key);
}

function checkObservationClocks(next, previous, label) {
	for (const key of ["fetchedAt", "observedAt", "updatedAt"]) {
		if (stamp(next?.[key]) !== null && stamp(previous?.[key]) !== null && stamp(next[key]) < stamp(previous[key])) throw new Error(label + ": observation regression " + key);
	}
}
export function validatePublicFeeds(feeds, baseline, targetDate, now) {
	const nextDetails = raceMap(feeds[PUBLIC_FEEDS[1]], targetDate);
	const oldDetails = baseline?.[PUBLIC_FEEDS[1]]?.date === targetDate ? raceMap(baseline[PUBLIC_FEEDS[1]], targetDate) : new Map();
	for (const name of PUBLIC_FEEDS) {
		const feed = feeds[name];
		if (!feed || feed.date !== targetDate) throw new Error(name + ": date mismatch or missing feed");
		const generated = stamp(feed.generatedAt);
		if (generated === null || generated > now.getTime()) throw new Error(name + ": invalid/future generatedAt");
		// A fresh wrapper timestamp cannot make a previous day's payload current.
		if (jstToday(new Date(generated)) !== targetDate) throw new Error(name + ": generatedAt JST date mismatch");
		const next = raceMap(feed, targetDate), old = baseline?.[name];
		if (!old) throw new Error(name + ": missing baseline");
		if (!validDate(old.date) || old.date > targetDate) throw new Error(name + ": invalid/future baseline date");
		if (old.date !== targetDate) continue; // A genuine new JST day may start pending.
		if (stamp(old.generatedAt) === null) throw new Error(name + ": invalid baseline generatedAt");
		if (generated < stamp(old.generatedAt)) throw new Error(name + ": generation regression");
		for (const [key, previous] of raceMap(old, targetDate)) {
			const current = next.get(key);
			if (!current) throw new Error(name + ": lost race " + key);
			for (const section of ["odds", "oddsPreview", "beforeInfo", "officialBeforeInfo", "exhibitionCoverage", "weatherActual"]) checkObservationClocks(current.race[section], previous.race[section], name + ": " + key + "/" + section);
			const officialRace = nextDetails.get(key)?.race;
			const invalidated = Boolean(officialRace && hasExplicitOfficialResultInvalidation(officialRace, targetDate, current.code, oldDetails.get(key)?.race.result));
			if (!invalidated) checkExhibitionCoverage(current.race, previous.race, name + ": " + key);
			const a = previous.race.result, b = current.race.result;
			if (stamp(b?.fetchedAt) !== null && stamp(b.fetchedAt) > now.getTime()) throw new Error(name + ": future observation " + key);
			if (!a) continue;
			if (stamp(a.fetchedAt) !== null && (stamp(b?.fetchedAt) === null || stamp(b.fetchedAt) < stamp(a.fetchedAt))) throw new Error(name + ": observation regression " + key);
			if (confirmed(a) && !invalidated) {
				if (!confirmed(b)) throw new Error(name + ": confirmed regression " + key);
				for (const field of resultFields) if (lostData(a[field], b?.[field])) throw new Error(name + ": confirmed field loss " + key + "/" + field);
			}
			if (confirmed(a) && !isDeepStrictEqual(facts(a), facts(b)) &&
				!hasOfficialResultIdentity(current.race, targetDate, current.code, a)) throw new Error(name + ": unverified changed confirmed result " + key);
		}
	}
	const a = raceMap(feeds[PUBLIC_FEEDS[0]], targetDate), b = raceMap(feeds[PUBLIC_FEEDS[1]], targetDate);
	if (a.size !== b.size || [...a].some(([key, row]) => !isDeepStrictEqual(row.race.result, b.get(key)?.race.result))) throw new Error("Today/detail results differ");
	if ([...a].some(([key, row]) => !isDeepStrictEqual(row.race.exhibitions ?? [], b.get(key)?.race.exhibitions ?? []) || !isDeepStrictEqual(row.race.startExhibition ?? [], b.get(key)?.race.startExhibition ?? []))) throw new Error("Today/detail exhibition snapshots differ");
	const schedule = feeds["upcoming-schedule.generated.json"];
	if (schedule && !isDeepStrictEqual(schedule, baseline?.["upcoming-schedule.generated.json"])) {
		if (schedule.range?.startDate !== targetDate || stamp(schedule.generatedAt) === null || jstToday(new Date(schedule.generatedAt)) !== targetDate || stamp(schedule.generatedAt) > now.getTime()) throw new Error("Changed upcoming schedule does not belong to the publication day");
	}
}
export function evaluatePublication({ phase, targetDate, now = new Date(), plan, remoteSHA, feeds, baseline }) {
	const date = checkTargetDate(targetDate, now, phase);
	if (!date.allowed) return date;
	if (phase === "start") return date;
	if (!plan || plan.version !== 1 || plan.targetDate !== targetDate || !/^[a-f0-9]{40}$/.test(plan.baseSHA ?? "")) return result("PUBLICATION_ERROR", "Invalid publication plan", targetDate);
	if (remoteSHA !== plan.baseSHA) return result("SKIPPED_SUPERSEDED", "Remote main advanced; regenerate from its new state, never rebase stale data", targetDate);
	try {
		validatePublicFeeds(feeds, baseline, targetDate, now);
		return result("READY", phase + ": JST date, base revision and all three feeds verified", targetDate);
	} catch (error) {
		return result("PUBLICATION_ERROR", error.message, targetDate);
	}
}
export function runGuard(argv, io) {
	const arg = (key, fallback) => { const i = argv.indexOf(key); return i < 0 ? fallback : argv[i + 1]; };
	const phase = arg("--phase", "check"), now = io.now(), today = getBoatOperationalDateKey(now);
	const planPath = arg("--plan"), requested = arg("--target-date");
	const plan = phase === "start" || phase === "inspect" ? null : io.readPlan(planPath);
	const targetDate = requested === "auto" ? today : requested ?? plan?.targetDate;
	let outcome = checkTargetDate(targetDate, now, phase);
	if (!outcome.allowed) return outcome;
	if (phase === "start") {
		if (!planPath) throw new Error("Missing --plan");
		io.writePlan(planPath, { version: 1, baseSHA: io.gitSHA("HEAD"), targetDate, startedAt: now.toISOString() });
		return outcome;
	}
	if (!["check", "commit", "push", "inspect"].includes(phase)) throw new Error("Unknown publication phase");
	const base = phase === "inspect" ? io.gitSHA("HEAD") : plan.baseSHA;
	const baseline = io.gitFeeds(base), feeds = io.readFeeds();
	if (phase === "inspect" && PUBLIC_FEEDS.some(n => validDate(feeds[n]?.date) && feeds[n].date < targetDate)) return result("SKIPPED_STALE_FEED", "Pages data is older than JST today; wait for a current-day generation", targetDate);
	return evaluatePublication({ phase, targetDate, now, plan: plan ?? { version: 1, baseSHA: base, targetDate }, remoteSHA: io.gitSHA(arg("--remote-ref", "origin/main")), feeds, baseline });
}
function emit(outcome) {
	console.log("[boat-publication] " + JSON.stringify(outcome));
	if (!outcome.allowed) console.warn((outcome.exitCode === 20 ? "::warning::" : "::error::") + outcome.status + ": " + outcome.reason);
	if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "status=" + outcome.status + "\ntarget_date=" + outcome.targetDate + "\n");
	if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "\n### BOATRACE publication\n- status: " + outcome.status + "\n- target JST date: " + outcome.targetDate + "\n- reason: " + outcome.reason.replace(/[\r\n]/g, " ") + "\n");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const git = args => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
	const parse = s => JSON.parse(s.replace(/^\uFEFF/, ""));
	const io = {
		now: () => new Date(),
		gitSHA: ref => git(["rev-parse", "--verify", ref]).trim(),
		readPlan: p => { if (!p) throw new Error("Missing --plan"); return parse(fs.readFileSync(p, "utf8")); },
		writePlan: (p, x) => fs.writeFileSync(p, JSON.stringify(x), { flag: "wx" }),
		readFeeds: () => {
			const names = [...PUBLIC_FEEDS];
			if (fs.existsSync("public/data/boatrace/upcoming-schedule.generated.json")) names.push("upcoming-schedule.generated.json");
			return Object.fromEntries(names.map(n => [n, parse(fs.readFileSync(path.join("public/data/boatrace", n), "utf8"))]));
		},
		gitFeeds: sha => {
			const feeds = Object.fromEntries(PUBLIC_FEEDS.map(n => [n, parse(git(["show", sha + ":public/data/boatrace/" + n]))]));
			const ref = sha + ":public/data/boatrace/upcoming-schedule.generated.json";
			if (git(["ls-tree", "--name-only", sha, "public/data/boatrace/upcoming-schedule.generated.json"]).trim()) feeds["upcoming-schedule.generated.json"] = parse(git(["show", ref]));
			return feeds;
		},
	};
	let outcome;
	try { outcome = runGuard(process.argv.slice(2), io); }
	catch (error) { outcome = result("PUBLICATION_ERROR", error.message, ""); }
	emit(outcome);
	process.exitCode = outcome.exitCode;
}
