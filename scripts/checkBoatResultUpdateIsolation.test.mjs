import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { main as updateBoatData } from "./updateBoatData.mjs";
import { BOAT_UPDATE_SCHEDULES, resolveScheduledBoatSlot, resolveScheduledBoatTargetDate } from "./boatUpdateScheduleDate.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const normal = fs.readFileSync(path.join(root, ".github/workflows/update-boat-data.yml"), "utf8");
const midnight = fs.readFileSync(path.join(root, ".github/workflows/update-boat-midnight-venues.yml"), "utf8");

const stepAt = (name) => normal.indexOf(`- name: ${name}`);
const step = (name) => {
	const start = stepAt(name);
	assert.ok(start >= 0, `missing workflow step ${name}`);
	const next = normal.indexOf("\n      - name:", start + 1);
	return normal.slice(start, next < 0 ? undefined : next);
};

test("half-hour schedule preserves initial and final slots and two broad recovery windows", () => {
 const crons = [...normal.matchAll(/^\s+- cron: "([^"]+)"$/gm)].map(m=>m[1]);
 assert.deepEqual(crons, Object.keys(BOAT_UPDATE_SCHEDULES));
 const slots = crons.flatMap(cron=>BOAT_UPDATE_SCHEDULES[cron].hours.flatMap(h=>BOAT_UPDATE_SCHEDULES[cron].minutes.map(m=>({
   time: ((h+9)%24)*60+m, mode:BOAT_UPDATE_SCHEDULES[cron].mode,
 }))));
 assert.equal(slots.length,37);
 assert.equal(new Set(slots.map(s=>s.time)).size,37);
 const regular=slots.filter(s=>["delta","results"].includes(s.mode)).sort((a,b)=>a.time-b.time);
 assert.deepEqual(regular.map(s=>s.time),Array.from({length:33},(_,i)=>7*60+13+30*i));
 assert.deepEqual(regular.filter(s=>s.mode==="results").map(s=>s.time),[12*60+43,21*60+43]);
 assert.deepEqual(slots.filter(s=>s.mode==="initial").map(s=>s.time),[5,365,480]);
 assert.deepEqual(slots.filter(s=>s.mode==="final").map(s=>s.time),[23*60+30]);
 const update=step("Update BOATRACE generated data");
 assert.match(update,/boatUpdateScheduleDate\.mjs --schedule "\$EVENT_SCHEDULE" --slot/);
 assert.match(update,/TARGET_DATE="\$SCHEDULED_INTENDED_DATE"/);
 assert.match(update,/ARGS\+=\(--target-date "\$RESOLVED_TARGET_DATE"\)/);
 assert.match(update,/\[\[ "\$MODE" == "results" \|\| "\$MODE" == "delta" \]\]/);
 assert.ok(update.indexOf("boat_publication_guard --phase start")<update.indexOf("node scripts/ensureBoatResultsInputs.mjs"));
 assert.ok(update.indexOf("node scripts/ensureBoatResultsInputs.mjs")<update.indexOf('node scripts/updateBoatData.mjs "${ARGS[@]}"'));
});
test("scheduled UTC slots map to intended JST day across both midnight boundaries",()=>{
 const slot=(cron,time)=>resolveScheduledBoatSlot(cron,new Date(time));
 assert.deepEqual(slot("13 0-14,22-23 * * *","2026-12-12T22:14:00Z"),{mode:"delta",targetDate:"2026-12-13",scheduledAt:"2026-12-12T22:13:00.000Z"});
 assert.equal(slot("43 0-2,4-11,13,22-23 * * *","2026-12-13T15:08:00Z").targetDate,"2026-12-13");
 assert.equal(slot("13 0-14,22-23 * * *","2026-12-13T15:08:00Z").targetDate,"2026-12-13");
 assert.equal(slot("43 3,12 * * *","2026-12-13T15:08:00Z").mode,"results");
 assert.equal(slot("43 3,12 * * *","2026-12-13T15:08:00Z").targetDate,"2026-12-13");
 assert.equal(slot("5 15 * * *","2026-12-13T15:06:00Z").targetDate,"2026-12-14");
 assert.equal(slot("5 21 * * *","2026-12-13T21:10:00Z").targetDate,"2026-12-14");
 assert.equal(slot("0 23 * * *","2026-12-13T23:05:00Z").targetDate,"2026-12-14");
 assert.equal(resolveScheduledBoatTargetDate("30 14 * * *",new Date("2026-12-13T15:15:00Z")),"2026-12-13");
 assert.equal(resolveScheduledBoatTargetDate("not-a-cron"),null);
});

test("official data is validated and published before any EX generation", () => {
	assert.ok(stepAt("Verify official result output") < stepAt("Commit official generated data"));
	assert.ok(stepAt("Commit official generated data") < stepAt("Run BOATRACE EX prerequisites"));
	assert.ok(stepAt("Run BOATRACE EX prerequisites") < stepAt("Run BOATRACE EX daily pipeline"));
	assert.match(step("Update BOATRACE generated data"), /ARGS\+=\(--skip-boatrace-ex\)/);
	const commit = step("Commit official generated data");
	assert.match(commit, /git add -- public\/data\/boatrace\/today-race-details\.generated\.json/);
	assert.match(commit, /public\/data\/boatrace\/today\.generated\.json/);
	assert.match(commit, /git push origin HEAD:main/);
	assert.doesNotMatch(commit, /git add -- public\/data\/boatrace-ex/);
	assert.match(commit, /EX files changed before the official result commit/);
});

test("legacy EX is manual opt-in only; official final exhibition backfill remains scheduled", () => {
	const prepare = step("Run BOATRACE EX prerequisites");
	assert.equal(prepare.match(/^\s*if: (.*)$/m)?.[1]?.trim(), "${{ github.event_name == 'workflow_dispatch' && inputs.run_boatrace_ex == 'true' }}");
	assert.match(normal, /run_boatrace_ex:\s*description:[^\n]*\s*required: false\s*default: "false"/);
	assert.match(step("Run BOATRACE EX daily pipeline"), /steps\.ex_prepare\.outcome == 'success' && steps\.ex_prepare\.outputs\.ready == 'true'/);
	assert.match(step("Commit verified BOATRACE EX data"), /steps\.ex_prepare\.outcome == 'success' && steps\.ex_daily\.outcome == 'success'/);
	assert.equal(BOAT_UPDATE_SCHEDULES["30 14 * * *"].mode,"final");
});

test("auxiliary failure stays visible after official data publication", () => {
	assert.match(step("Notify boat results"), /continue-on-error: true/);
	assert.match(step("Run BOATRACE EX prerequisites"), /continue-on-error: true/);
	assert.match(step("Run BOATRACE EX prerequisites"), /timeout-minutes: 6/);
	assert.match(step("Run BOATRACE EX daily pipeline"), /continue-on-error: true/);
	assert.match(step("Run BOATRACE EX daily pipeline"), /timeout-minutes: 8/);
	assert.match(step("Run BOATRACE EX daily pipeline"), /steps\.ex_prepare\.outcome == 'success'/);
	assert.match(step("Commit verified BOATRACE EX data"), /steps\.ex_prepare\.outcome == 'success' && steps\.ex_daily\.outcome == 'success'/);
	const report = step("Report auxiliary update failures");
	assert.match(report, /steps\.publish_official\.outcome == 'success'/);
	assert.match(report, /SLACK_OUTCOME.*failure.*EX_PREP_OUTCOME.*failure.*EX_DAILY_OUTCOME.*failure/s);
	assert.match(report, /auxiliary status: failed/);
	assert.match(report, /::warning::Auxiliary update failed/);
	assert.doesNotMatch(report, /exit 1/);
});

test("normal and midnight updates serialize access to the same JSON files", () => {
	for (const workflow of [normal, midnight]) {
		assert.match(workflow, /concurrency:\s+group: boat-race-generated-data-main\s+cancel-in-progress: false\s+queue: max/);
	}
	assert.match(midnight, /20,50 8-14 \* \* \*/);
});

test("results mode still requests official result sections and survives schedule hold without EX", async () => {
	const calls = [];
	await updateBoatData({ mode: "results", targetDate: "2026-11-22", skipBoatraceEx: true }, async (args) => {
		calls.push(args);
		if (args[0] === "scripts/updateBoatUpcomingSchedule.mjs") {
			throw Object.assign(new Error("HTTP 403 month=202611"), { exitCode: 2 });
		}
	});
	assert.deepEqual(calls.map((args) => args[0]), [
		"scripts/updateBoatTodayRaceDetails.mjs", "scripts/updateBoatUpcomingSchedule.mjs",
	]);
	assert.ok(calls[0].includes("raceTitles,resultList,detailedResults,odds,beforeInfo,venueWeather"));
	assert.ok(calls[0].includes("2026-11-22"));
});

test("official result acquisition failure still stops before schedule, EX and publication", async () => {
	const calls = [];
	await assert.rejects(() => updateBoatData({ mode: "results", targetDate: "2026-11-22", skipBoatraceEx: true }, async (args) => {
		calls.push(args[0]);
		throw new Error("official result fetch failed");
	}), /official result fetch failed/);
	assert.deepEqual(calls, ["scripts/updateBoatTodayRaceDetails.mjs"]);
});

const validator = normal.match(/node --input-type=module <<'NODE'\r?\n([\s\S]*?)\r?\n\s+NODE/);
test("official feed verifier accepts matched results and rejects date, finish and payout discrepancies", (t) => {
	assert.ok(validator, "official feed verifier is missing");
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-result-isolation-"));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const dataDir = path.join(dir, "public/data/boatrace");
	fs.mkdirSync(dataDir, { recursive: true });
	const script = validator[1].split(/\r?\n/).map((line) => line.replace(/^          /, "")).join("\n");
	const race = (finishOrder = ["1", "2", "3"], payout = "930円") => ({ raceNo: 1, result: { status: "confirmed", finishOrder, payout3tan: { combination: "1-2-3", payout } } });
	const feed = (date = "2026-11-22", races = [race()]) => ({ date, venues: [{ venueCode: "14", races }] });
	const run = (detail, today) => {
		fs.writeFileSync(path.join(dataDir, "today-race-details.generated.json"), JSON.stringify(detail));
		fs.writeFileSync(path.join(dataDir, "today.generated.json"), JSON.stringify(today));
		return spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: dir, encoding: "utf8", env: { ...process.env, TARGET_DATE: "2026-11-22", UPDATE_MODE: "results" } });
	};
	let result = run(feed(), feed());
	assert.equal(result.status, 0, result.stderr);
	assert.match(result.stdout, /confirmed=1 payout3tan=1/);
	result = run(feed("2026-11-22", [{ raceNo: 2, result: { status: "pending", finishOrder: [], payout3tan: { payout: "930円" } } }]), feed("2026-11-22", [{ raceNo: 2, result: { status: "pending", finishOrder: [], payout3tan: { payout: "930円" } } }]));
	assert.equal(result.status, 0);
	assert.match(result.stdout, /pendingWithPayout=1/);
	assert.match(result.stderr, /Payout exists while finish order is pending/);
	for (const bad of [feed("2026-11-21"), feed("2026-11-22", [race(["2", "1", "3"])]), feed("2026-11-22", [race(undefined, "1200円")])]) {
		result = run(feed(), bad);
		assert.notEqual(result.status, 0);
	}
});
