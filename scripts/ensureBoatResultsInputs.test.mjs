import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { ensureBoatResultsInputs, buildResultsInitializationArgs } from "./ensureBoatResultsInputs.mjs";
import { PUBLIC_FEEDS, evaluatePublication } from "./boatTodayPublicationGuard.mjs";
import { main as updateBoatData } from "./updateBoatData.mjs";
import { preserveTodayRaceDetailsFeed, preserveVenueExtrasFeed } from "./boatExhibitionSnapshotPreservation.mjs";

const targetDate = "2032-02-29";
const oldDate = "2032-02-28";
const now = () => new Date(targetDate + "T12:00:00+09:00");
const hash = (b) => crypto.createHash("sha256").update(b).digest("hex");
const clone = (x) => structuredClone(x);
const json = async (dir, name) => JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
const put = (dir, name, value) => fs.writeFile(path.join(dir, name), JSON.stringify(value));
function makeFeed(date = targetDate, confirmed = true) {
	return { version: 2, date, generatedAt: date + "T11:00:00+09:00", source: "fixture:official-shape",
		venues: [{ venueCode: "01", venueName: "桐生", date, races: [{
			raceNo: 1, raceId: date.replaceAll("-", "") + "-01-1", deadlineTime: "10:00",
			result: confirmed ? { status: "confirmed", finishOrder: ["1", "2", "3"], kimarite: "逃げ",
				startInfo: [{ frameNo: 6, stDisplay: "F.01" }], startInfos: [{ frameNo: 6, stDisplay: "F.01" }],
				payout3tan: { combination: "1-2-3", payout: "1,000円" },
				payouts: [{ betType: "3連単", combination: "1-2-3", payout: "1,000円" }],
				refunds: [{ frameNo: 6 }], refundText: "6号艇返還", notes: "公式返還（テスト模擬）",
				source: "official:owpc-html+raceresult", fetchedAt: date + "T11:00:00+09:00",
				sourceUrl: "https://www.boatrace.jp/owpc/pc/race/raceresult?hd=" + date.replaceAll("-", "") + "&jcd=01&rno=1",
			} : { status: "pending", notes: "締切前のため結果未確定" },
			exhibitions: Array.from({ length: 6 }, (_, i) => ({ frameNo: i + 1, exhibitionTime: "6.71", startTiming: ".12", tilt: "-0.5", course: i + 1 })),
			oddsPreview: { trifectaAll: [{ combination: "1-2-3", odds: "10.0" }], updatedAt: date + "T11:00:00+09:00" },
			officialBeforeInfo: { exhibitionRows: [{ frameNo: 1, tilt: "-0.5" }] },
		}] }] };
}
async function sandbox(t, dates = [targetDate, targetDate, targetDate]) {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "g6c2-test-"));
	t.after(async () => {
		if (path.dirname(path.resolve(dir)) !== path.resolve(os.tmpdir())) throw new Error("Unsafe test cleanup");
		await fs.rm(dir, { recursive: true, force: true });
	});
	for (const [i, name] of PUBLIC_FEEDS.entries()) if (dates[i] !== null) await put(dir, name, makeFeed(dates[i]));
	return dir;
}
async function snapshot(dir) {
	const pairs = await Promise.all(PUBLIC_FEEDS.map(async (name) => [name, await fs.readFile(path.join(dir, name)).then(hash).catch((e) => {
		if (e.code === "ENOENT") return null; throw e;
	})]));
	return Object.fromEntries(pairs);
}
async function freshInitial({ outputDir }) {
	for (const name of PUBLIC_FEEDS) await put(outputDir, name, makeFeed());
}
const ensure = (dir, initialize = freshInitial, extra = {}) => ensureBoatResultsInputs(
	{ targetDate, outputDir: dir, ...extra }, { now, initialize, log: () => {} },
);
test("all current-day inputs keep ordinary results and all bytes unchanged", async (t) => {
	const dir = await sandbox(t), before = await snapshot(dir);
	let called = false;
	assert.equal((await ensure(dir, async () => { called = true; })).status, "RESULTS_READY");
	assert.equal(called, false);
	assert.deepEqual(await snapshot(dir), before);
});
for (const [label, dates] of [
	["all previous day", [oldDate, oldDate, oldDate]],
	["missing today", [null, targetDate, targetDate]],
	["missing detail", [targetDate, null, targetDate]],
	["missing extras", [targetDate, targetDate, null]],
	["all missing", [null, null, null]],
	["mixed day", [oldDate, targetDate, oldDate]],
	["two days old", ["2032-02-27", "2032-02-27", "2032-02-27"]],
]) {
	test(label + ": staged existing initial path repairs only the three feeds", async (t) => {
		const dir = await sandbox(t, dates);
		const outcome = await ensure(dir, async (options) => {
			assert.notEqual(options.outputDir, dir);
			assert.equal(path.dirname(options.outputDir), path.resolve(os.tmpdir()));
			const args = buildResultsInitializationArgs(options);
			assert.equal(args[args.indexOf("--mode") + 1], "initial");
			assert.equal(args[args.indexOf("--target-date") + 1], targetDate);
			assert.ok(!args.includes("--skip-boatrace-ex"));
			if (dates[0] === targetDate || dates[1] === targetDate) {
				assert.deepEqual((await json(options.outputDir, PUBLIC_FEEDS[1])).venues[0].races[0].result, makeFeed().venues[0].races[0].result);
			}
			await freshInitial(options);
			await put(options.outputDir, "upcoming-schedule.generated.json", { fixtureOnly: true });
		});
		assert.equal(outcome.status, "INITIAL_COMPLETED");
		for (const name of PUBLIC_FEEDS) assert.equal((await json(dir, name)).date, targetDate);
		await assert.rejects(fs.access(path.join(dir, "upcoming-schedule.generated.json")), { code: "ENOENT" });
		let repeated = false;
		assert.equal((await ensure(dir, async () => { repeated = true; })).status, "RESULTS_READY");
		assert.equal(repeated, false);
	});
}
test("in-session recovery reuses existing initial orchestration and result/exhibition protections", async (t) => {
	const dir = await sandbox(t, [targetDate, targetDate, oldDate]);
	const original = await json(dir, PUBLIC_FEEDS[1]), calls = [];
	await ensure(dir, async (options) => updateBoatData({ ...options, mode: "initial", skipBoatraceEx: true }, async (args) => {
		calls.push(args[0]);
		const out = args[args.indexOf("--output-dir") + 1];
		assert.equal(out, options.outputDir);
		assert.notEqual(out, dir);
		if (args[0].endsWith("updateBoatTodayRaceDetails.mjs")) {
			const previous = await json(out, PUBLIC_FEEDS[1]);
			const candidate = clone(previous);
			candidate.venues[0].races[0].result = { status: "pending", notes: "結果未取得" };
			preserveTodayRaceDetailsFeed(candidate, previous);
			await put(out, PUBLIC_FEEDS[0], candidate); await put(out, PUBLIC_FEEDS[1], candidate);
		}
		if (args[0].endsWith("updateBoatVenueExtras.mjs")) {
			const previous = makeFeed(), candidate = clone(previous);
			preserveVenueExtrasFeed(candidate, previous);
			await put(out, PUBLIC_FEEDS[2], candidate);
		}
	}));
	const after = await json(dir, PUBLIC_FEEDS[1]);
	assert.deepEqual(after.venues[0].races[0].result, original.venues[0].races[0].result);
	assert.deepEqual(after.venues[0].races[0].exhibitions, original.venues[0].races[0].exhibitions);
	assert.deepEqual(after.venues[0].races[0].oddsPreview, original.venues[0].races[0].oddsPreview);
	assert.ok(calls.includes("scripts/updateBoatVenueExtras.mjs"));
	assert.ok(calls.includes("scripts/checkBoatExhibitionCoverage.mjs"));
	assert.ok(!calls.some((c) => /generateBoatEx|notify|Slack|deploy/.test(c)));
});
for (const issue of ["result", "exhibitions", "oddsPreview", "refunds", "cancelled"]) {
	test("loss of " + issue + " holds the original files and blocks continuation", async (t) => {
		const dir = await sandbox(t, [targetDate, targetDate, oldDate]);
		if (issue === "cancelled") {
			for (const name of PUBLIC_FEEDS.slice(0, 2)) {
				const feed = await json(dir, name); feed.venues[0].races[0].result = { status: "cancelled", refundText: "全返還" };
				await put(dir, name, feed);
			}
		}
		const before = await snapshot(dir);
		await assert.rejects(ensure(dir, async ({ outputDir }) => {
			await freshInitial({ outputDir });
			for (const name of PUBLIC_FEEDS.slice(0, 2)) {
				const feed = await json(outputDir, name), r = feed.venues[0].races[0];
				if (issue === "result" || issue === "cancelled") r.result = { status: "pending" };
				else if (issue === "refunds") delete r.result.refunds;
				else r[issue] = Array.isArray(r[issue]) ? [] : null;
				await put(outputDir, name, feed);
			}
		}));
		assert.deepEqual(await snapshot(dir), before);
	});
}
test("partial initial failure cannot modify the source or reach publishing", async (t) => {
	const dir = await sandbox(t, [oldDate, oldDate, oldDate]), before = await snapshot(dir);
	let published = false;
	await assert.rejects((async () => {
		await ensure(dir, async ({ outputDir }) => { await put(outputDir, PUBLIC_FEEDS[0], makeFeed()); throw new Error("HTTP failure fixture"); });
		published = true;
	})(), /HTTP failure fixture/);
	assert.equal(published, false); assert.deepEqual(await snapshot(dir), before);
});
test("invalid/future/mixed-date staged outputs are held", async (t) => {
	for (const kind of ["missing", "date", "future", "mixed"]) {
		const dir = await sandbox(t, [oldDate, oldDate, oldDate]), before = await snapshot(dir);
		await assert.rejects(ensure(dir, async ({ outputDir }) => {
			await freshInitial({ outputDir });
			const feed = makeFeed();
			if (kind === "missing") { await fs.unlink(path.join(outputDir, PUBLIC_FEEDS[2])); return; }
			if (kind === "date") feed.date = oldDate;
			if (kind === "future") feed.generatedAt = "2032-03-01T01:00:00+09:00";
			if (kind === "mixed") feed.venues[0].date = oldDate;
			await put(outputDir, PUBLIC_FEEDS[2], feed);
		}));
		assert.deepEqual(await snapshot(dir), before);
	}
});
test("date changes during recovery do not install yesterday data", async (t) => {
	const dir = await sandbox(t, [oldDate, oldDate, oldDate]), before = await snapshot(dir);
	let clock = now();
	await assert.rejects(ensureBoatResultsInputs({ targetDate, outputDir: dir }, {
		now: () => clock, log: () => {},
		initialize: async (options) => { await freshInitial(options); clock = new Date("2032-03-01T02:00:01+09:00"); },
	}), /SKIPPED_OLD_DATE/);
	assert.deepEqual(await snapshot(dir), before);
});
test("corrupt JSON and future input are errors, not silent repairs", async (t) => {
	for (const kind of ["corrupt", "future"]) {
		const dir = await sandbox(t);
		await fs.writeFile(path.join(dir, PUBLIC_FEEDS[2]), kind === "corrupt" ? "{bad-json" : JSON.stringify(makeFeed("2032-03-01")));
		const before = await snapshot(dir); let called = false;
		await assert.rejects(ensure(dir, async () => { called = true; }));
		assert.equal(called, false); assert.deepEqual(await snapshot(dir), before);
	}
});
test("disagreeing current-day primary feeds are not merged automatically", async (t) => {
	const dir = await sandbox(t, [targetDate, targetDate, oldDate]);
	const feed = await json(dir, PUBLIC_FEEDS[0]); feed.source = "different fixture source"; await put(dir, PUBLIC_FEEDS[0], feed);
	const before = await snapshot(dir);
	await assert.rejects(ensure(dir), /disagree/); assert.deepEqual(await snapshot(dir), before);
});
test("concurrent changes are retained and prevent staged output installation", async (t) => {
	const dir = await sandbox(t, [oldDate, oldDate, oldDate]);
	const changed = makeFeed(); changed.source = "external fixture update";
	await assert.rejects(ensure(dir, async (options) => {
		await freshInitial(options); await put(dir, PUBLIC_FEEDS[0], changed);
	}), /input changed/);
	assert.deepEqual(await json(dir, PUBLIC_FEEDS[0]), changed);
	assert.equal((await json(dir, PUBLIC_FEEDS[1])).date, oldDate);
});
test("initial, active and final paths do not invoke results initialization", async () => {
	for (const mode of ["initial", "active", "final"]) {
		let called = false;
		assert.equal((await ensureBoatResultsInputs({ mode }, { initialize: async () => { called = true; } })).status, "NOT_RESULTS");
		assert.equal(called, false);
	}
});
test("existing publication guard still rejects incomplete recovery", async (t) => {
	const dir = await sandbox(t);
	const feeds = Object.fromEntries(await Promise.all(PUBLIC_FEEDS.map(async (n) => [n, await json(dir, n)])));
	feeds[PUBLIC_FEEDS[2]].date = oldDate;
	const outcome = evaluatePublication({ phase: "check", targetDate, now: now(),
		plan: { version: 1, targetDate, baseSHA: "a".repeat(40) }, remoteSHA: "a".repeat(40), feeds,
		baseline: Object.fromEntries(PUBLIC_FEEDS.map((n) => [n, makeFeed()])) });
	assert.equal(outcome.allowed, false);
	assert.equal(outcome.status, "PUBLICATION_ERROR");
});
test("workflow uses recovery between the unchanged start and check guards, only for results and delta", async () => {
	const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
	const source = await fs.readFile(path.join(root, ".github/workflows/update-boat-data.yml"), "utf8");
	const start = source.indexOf("boat_publication_guard --phase start");
	const recovery = source.indexOf("node scripts/ensureBoatResultsInputs.mjs");
	const ordinary = source.indexOf('node scripts/updateBoatData.mjs "$' + '{ARGS[@]}"');
	const check = source.indexOf("boat_publication_guard --phase check", ordinary);
	assert.ok(start >= 0 && recovery > start && ordinary > recovery && check > ordinary);
	assert.ok(source.slice(start, recovery).includes('if [[ "$MODE" == "results" || "$MODE" == "delta" ]]; then'));
});

test("same-date daily reset requires real initialization, not ordinary results",async t=>{
 const dir=await sandbox(t);
 for(const name of PUBLIC_FEEDS)await put(dir,name,{version:1,date:targetDate,generatedAt:targetDate+"T02:00:00+09:00",source:"waiting-for-active-date-feed",venues:[]});
 const before=await snapshot(dir);
 await assert.rejects(ensure(dir,async()=>{}),/still waiting/);assert.deepEqual(await snapshot(dir),before);
 assert.equal((await ensure(dir)).status,"INITIAL_COMPLETED");
 assert.equal((await ensure(dir)).status,"RESULTS_READY");
});
