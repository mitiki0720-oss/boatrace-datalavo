import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PUBLIC_FEEDS, checkTargetDate, evaluatePublication, jstToday, runGuard } from "./boatTodayPublicationGuard.mjs";
import { parseUpdateOptionsFromArgv } from "./updateBoatTodayRaceDetails.mjs";
import { preserveTodayRaceDetailsFeed, preserveVenueExtrasFeed } from "./boatExhibitionSnapshotPreservation.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clock = new Date("2026-12-01T12:00:00Z"), date = "2026-12-01", SHA = "a".repeat(40), newer = "b".repeat(40);
const copy = x => structuredClone(x);
// Synthetic source-shaped data, not an assertion about an actual official race.
function fixture() {
	const result = { status: "confirmed", finishOrder: ["1", "2", "3"], source: "official:owpc-html+raceresult", sourceUrl: "https://www.boatrace.jp/owpc/pc/race/raceresult?hd=20261201&jcd=14&rno=1", fetchedAt: "2026-12-01T10:59:00Z", payout3tan: { combination: "1-2-3", payout: "930円" }, startInfos: [{ frameNo: 1, startTiming: ".23" }], refunds: [] };
	const feed = { date, generatedAt: "2026-12-01T11:00:00Z", venues: [{ venueCode: "14", date, races: [{ raceNo: 1, result }] }] };
	const baseline = Object.fromEntries(PUBLIC_FEEDS.map(n => [n, copy(feed)]));
	delete baseline[PUBLIC_FEEDS[2]].venues[0].races[0].result;
	const feeds = copy(baseline);
	for (const n of PUBLIC_FEEDS) feeds[n].generatedAt = "2026-12-01T11:30:00Z";
	return { phase: "check", targetDate: date, now: clock, plan: { version: 1, targetDate: date, baseSHA: SHA }, remoteSHA: SHA, feeds, baseline };
}
const both = (x, f) => { for (const n of PUBLIC_FEEDS.slice(0, 2)) f(x.feeds[n].venues[0].races[0]); };
for (const mode of ["initial", "active", "results", "final"]) test("same-day " + mode + " publication passes the shared boundary", () => { const x = fixture(); x.mode = mode; assert.equal(evaluatePublication(x).status, "READY"); });
test("the recorded delayed final cannot publish yesterday", () => {
	assert.equal(checkTargetDate("2026-11-30", new Date("2026-12-01T04:52:29Z")).status, "SKIPPED_OLD_DATE");
});
for (const mode of ["active", "results"]) test("past-date " + mode + " is a hold, not an update", () => assert.equal(evaluatePublication({ ...fixture(), targetDate: "2026-11-30" }).exitCode, 20));
test("future targets are errors, never silently moved to today", () => assert.equal(checkTargetDate("2026-12-02", clock).status, "PUBLICATION_ERROR"));
test("missing, malformed and impossible dates are errors", () => { for (const d of [undefined, "", "2026-2-1", "2026-02-30", "2026-13-01", "auto"]) assert.equal(checkTargetDate(d, clock).exitCode, 1); });
test("JST differs from UTC at the correct boundary", () => {
	assert.equal(jstToday(new Date("2026-12-01T14:59:59Z")), "2026-12-01");
	assert.equal(jstToday(new Date("2026-12-01T15:00:00Z")), "2026-12-02");
});
test("date crossing during generation refuses the candidate", () => {
	assert.equal(checkTargetDate(date, new Date("2026-12-01T14:59:59Z")).allowed, true);
	const x = fixture(); x.now = new Date("2026-12-01T17:00:00Z");
	assert.equal(evaluatePublication(x).status, "SKIPPED_DATE_CHANGED");
});
test("a date crossing after a mock commit prevents a push", () => {
	const x = fixture(), events = [];
	assert.equal(evaluatePublication({ ...x, phase: "commit" }).allowed, true); events.push("mock-commit");
	const out = evaluatePublication({ ...x, phase: "push", now: new Date("2026-12-01T17:00:00Z") });
	if (out.allowed) events.push("mock-push");
	assert.equal(out.status, "SKIPPED_DATE_CHANGED"); assert.deepEqual(events, ["mock-commit"]);
});
test("remote advance refuses even a newer-looking wrapper", () => { const x = fixture(); x.remoteSHA = newer; assert.equal(evaluatePublication(x).status, "SKIPPED_SUPERSEDED"); });
test("old observation cannot be hidden by a new generatedAt", () => {
	const x = fixture(); both(x, r => r.result.fetchedAt = "2026-12-01T09:00:00Z");
	assert.match(evaluatePublication(x).reason, /observation regression/);
});
test("future observations are not accepted as fresh official evidence", () => {
	const x = fixture(); both(x, r => r.result.fetchedAt = "2026-12-01T13:00:00Z");
	assert.match(evaluatePublication(x).reason, /future observation/);
});
test("extras observation timestamps also cannot move backwards", () => {
	const x = fixture(), n = PUBLIC_FEEDS[2]; x.baseline[n].venues[0].races[0].officialBeforeInfo = { fetchedAt: "2026-12-01T10:00:00Z" }; x.feeds[n].venues[0].races[0].officialBeforeInfo = { fetchedAt: "2026-12-01T09:00:00Z" };
	assert.match(evaluatePublication(x).reason, /observation regression/);
});
test("retry rechecks date and remote instead of rebasing an old candidate", () => {
	const x = fixture(), attempts = [];
	for (const remote of [SHA, newer]) {
		const out = evaluatePublication({ ...x, phase: "push", remoteSHA: remote });
		if (!out.allowed) { assert.equal(out.status, "SKIPPED_SUPERSEDED"); break; }
		attempts.push("mock-push-failed");
	}
	assert.deepEqual(attempts, ["mock-push-failed"]);
});
test("mixed three-feed dates are rejected", () => {
	for (const n of PUBLIC_FEEDS) { const x = fixture(); x.feeds[n].date = "2026-11-30"; assert.equal(evaluatePublication(x).status, "PUBLICATION_ERROR"); }
});
test("Bash hold actually terminates the step before its next command", () => {
	const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
	const helper = path.join(root, "scripts/boatTodayPublicationGuard.sh").replaceAll("\\", "/");
	const out = spawnSync(bash, ["-c", 'node() { return 20; }\nsource "$1"\nboat_publication_guard --phase start\necho UNSAFE_STAGE', "guard-test", helper], { encoding: "utf8" });
	assert.equal(out.status, 0, out.stderr); assert.doesNotMatch(out.stdout, /UNSAFE_STAGE/);
});
test("Bash errors remain failures and cannot reach stage either", () => {
	const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash", helper = path.join(root, "scripts/boatTodayPublicationGuard.sh").replaceAll("\\", "/");
	const out = spawnSync(bash, ["-c", 'node() { return 1; }\nsource "$1"\nboat_publication_guard\necho UNSAFE_STAGE', "guard-test", helper], { encoding: "utf8" });
	assert.equal(out.status, 1); assert.doesNotMatch(out.stdout, /UNSAFE_STAGE/);
});
test("past-day CLI output isolation remains available outside the publication workflow", () => {
	const options = parseUpdateOptionsFromArgv(["--target-date", "2026-11-30", "--output-dir", "fixture-output"], {});
	assert.equal(options.targetDate, "2026-11-30");
	assert.ok(options.outputDir);
});
test("confirmed, ST, F/L, refunds and payouts are not mutated by the gate", () => {
	const x = fixture(); both(x, r => { r.result.startInfos[0].startTiming = "F.01"; r.result.refunds = ["1"]; });
	for (const n of PUBLIC_FEEDS.slice(0, 2)) x.baseline[n] = copy(x.feeds[n]);
	const before = JSON.stringify(x); assert.equal(evaluatePublication(x).allowed, true); assert.equal(JSON.stringify(x), before);
});
test("a verified newer official correction still passes", () => {
	const x = fixture(); both(x, r => { r.result.startInfos[0].startTiming = ".25"; r.result.fetchedAt = "2026-12-01T11:29:00Z"; });
	assert.equal(evaluatePublication(x).allowed, true);
});
test("unverified changed confirmed facts cannot pass", () => { const x = fixture(); both(x, r => r.result.finishOrder = ["2", "1", "3"]); assert.match(evaluatePublication(x).reason, /unverified/); });
test("confirmed cannot be erased by pending", () => { const x = fixture(); both(x, r => r.result.status = "pending"); assert.match(evaluatePublication(x).reason, /confirmed regression/); });
test("older root generations and lost races are refused", () => {
	const x = fixture(); x.feeds[PUBLIC_FEEDS[2]].generatedAt = "2026-12-01T10:00:00Z"; assert.match(evaluatePublication(x).reason, /generation regression/);
	const y = fixture(); y.feeds[PUBLIC_FEEDS[0]].venues[0].races = []; assert.match(evaluatePublication(y).reason, /lost race/);
});
test("missing timestamps, duplicate races and mismatched today results fail", () => {
	const x = fixture(); delete x.feeds[PUBLIC_FEEDS[0]].generatedAt; assert.equal(evaluatePublication(x).exitCode, 1);
	const y = fixture(); y.feeds[PUBLIC_FEEDS[0]].venues[0].races.push(copy(y.feeds[PUBLIC_FEEDS[0]].venues[0].races[0])); assert.match(evaluatePublication(y).reason, /Duplicate/);
	const z = fixture(); z.feeds[PUBLIC_FEEDS[0]].venues[0].races[0].result = undefined; assert.equal(evaluatePublication(z).exitCode, 1);
});
test("same input is deterministic and does not rewrite a plan", () => {
	const x = fixture(), before = JSON.stringify(x); assert.deepEqual(evaluatePublication(x), evaluatePublication(x)); assert.equal(JSON.stringify(x), before);
});
test("changed schedules must match the current day; unchanged failed-fetch fallback is retained", () => {
	const x = fixture(), name = "upcoming-schedule.generated.json";
	x.baseline[name] = { generatedAt: "2026-11-30T12:00:00Z", range: { startDate: "2026-11-30" }, items: [] };
	x.feeds[name] = copy(x.baseline[name]);
	assert.equal(evaluatePublication(x).allowed, true);
	x.feeds[name].generatedAt = "2026-12-01T11:30:00Z";
	assert.equal(evaluatePublication(x).exitCode, 1);
	x.feeds[name].range.startDate = date;
	assert.equal(evaluatePublication(x).allowed, true);
});
test("Pages refuses a build that crosses into the next JST day", () => {
	const x = fixture(), io = { now: () => new Date("2026-12-01T17:00:00Z"), gitSHA: () => SHA, gitFeeds: () => x.baseline, readFeeds: () => x.feeds };
	assert.equal(runGuard(["--phase", "inspect", "--target-date", "auto"], io).status, "SKIPPED_STALE_FEED");
});
test("start rejects old dates before reading or writing any source", () => {
	const calls = [], io = { now: () => clock, gitSHA: () => { calls.push("git"); return SHA; }, writePlan: () => calls.push("write") };
	assert.equal(runGuard(["--phase", "start", "--target-date", "2026-11-30", "--plan", "unused"], io).status, "SKIPPED_OLD_DATE"); assert.deepEqual(calls, []);
});
test("normal workflow gates every downstream side effect and every retry", () => {
	const text = fs.readFileSync(path.join(root, ".github/workflows/update-boat-data.yml"), "utf8");
	for (const name of ["Notify boat results", "Check generated files", "Verify official result output", "Commit official generated data"]) assert.match(text, new RegExp("- name: " + name + "\\s+if:.*publication_verify.outputs.status"));
	const commit = text.split("- name: Commit official generated data")[1].split("- name: Report auxiliary update failures")[0];
	assert.ok(commit.indexOf("--phase commit") < commit.indexOf("git add --")); assert.ok(commit.lastIndexOf("--phase commit") < commit.indexOf("git commit"));
	assert.match(commit, /for i in 1 2 3; do\s+git fetch origin main\s+boat_publication_guard --phase push/);
	assert.doesNotMatch(commit, /pull --rebase/);
	assert.match(text, /contains\(fromJSON\('\["PUBLISHED","UNCHANGED"\]'\), steps.publish_official.outputs.status\)/);
});
test("midnight, event and Pages paths are protected without changing their generators", () => {
	for (const name of ["update-boat-midnight-venues.yml", "update-boat-event-status.yml"]) {
		const text = fs.readFileSync(path.join(root, ".github/workflows", name), "utf8");
		assert.match(text, /--phase start/); assert.match(text, /--phase commit/); assert.match(text, /--phase push/); assert.doesNotMatch(text, /pull --rebase/);
		assert.match(text, /group: boat-race-generated-data-main\s+cancel-in-progress: false\s+queue: max/);
	}
	const pages = fs.readFileSync(path.join(root, ".github/workflows/deploy-pages.yml"), "utf8");
	assert.equal((pages.match(/--phase inspect/g) ?? []).length, 2);
	assert.match(pages, /CURRENT_SHA.*BUILT_SHA/);
	assert.match(pages, /- Update boat venue event status/);
	assert.match(pages, /Deploy to GitHub Pages\s+if:.*publication.outputs.status/);
});
test("official publication precedes auxiliary status reporting; retired analysis never executes", () => {
  const text = fs.readFileSync(path.join(root, ".github/workflows/update-boat-data.yml"), "utf8");
  assert.ok(text.indexOf("- name: Commit official generated data") < text.indexOf("- name: Report auxiliary update failures"));
  assert.match(text, /steps\.publish_official\.outcome == 'success'/);
  assert.match(text, /contains\(fromJSON\('\["PUBLISHED","UNCHANGED"\]'\), steps\.publish_official\.outputs\.status\)/);
  assert.doesNotMatch(text, /Run BOATRACE EX|Commit verified BOATRACE EX|run_boatrace_ex:|steps\.ex_prepare|steps\.ex_daily/);
});
test("no retired generator is reachable from the normal update runner, even on old CLI options", async () => {
  const {main, parseUpdateBoatDataOptions} = await import("./updateBoatData.mjs");
  for (const mode of ["initial","active","delta","results","final"]) {
    for (const flags of [[],["--skip-boatrace-ex"]]) {
      const calls=[];
      const options=parseUpdateBoatDataOptions(["--mode",mode,"--target-date","2026-11-22",...flags],{});
      await main(options,async args=>calls.push(args[0]));
      assert.ok(calls.includes("scripts/updateBoatTodayRaceDetails.mjs"));
      assert.ok(calls.every(p=>!/BoatEx(?!hibition)/.test(p)),calls.join(","));
      const blocked=[];
      await assert.rejects(()=>main(options,async args=>{blocked.push(args[0]);throw Error("official update blocked");}),/official update blocked/);
      assert.deepEqual(blocked,["scripts/updateBoatTodayRaceDetails.mjs"]);
    }
  }
});
test("filesystem mock remote retains bytes on holds and advances only accepted files", t => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-publication-"));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const remote = path.join(dir, "mock-remote"); fs.mkdirSync(remote);
	const x = fixture(); for (const n of PUBLIC_FEEDS) fs.writeFileSync(path.join(remote, n), JSON.stringify(x.baseline[n]));
	const before = PUBLIC_FEEDS.map(n => fs.readFileSync(path.join(remote, n), "utf8"));
	const publish = state => { const out = evaluatePublication(state); if (out.allowed) for (const n of PUBLIC_FEEDS) fs.writeFileSync(path.join(remote, n), JSON.stringify(state.feeds[n])); return out; };
	assert.equal(publish({ ...x, targetDate: "2026-11-30" }).exitCode, 20);
	assert.deepEqual(PUBLIC_FEEDS.map(n => fs.readFileSync(path.join(remote, n), "utf8")), before);
	assert.equal(publish({ ...x, remoteSHA: newer }).status, "SKIPPED_SUPERSEDED");
	assert.deepEqual(PUBLIC_FEEDS.map(n => fs.readFileSync(path.join(remote, n), "utf8")), before);
	assert.equal(publish(x).status, "READY"); assert.deepEqual(fs.readdirSync(remote).sort(), PUBLIC_FEEDS.slice().sort());
	assert.equal(publish(x).status, "READY");
});

test("partial exhibition response cannot erase a valid boat time, F/L or .00", () => {
	const x = fixture();
	const rows = Array.from({length: 6}, (_,i) => ({ frameNo: i+1, exhibitionTime: "6.71", startTiming: [".00","F.01","L.02",".12",".15",".19"][i], course: String(i+1) }));
	both(x, r => { r.exhibitions = copy(rows); r.startExhibition = copy(rows); });
	for (const n of PUBLIC_FEEDS.slice(0,2)) x.baseline[n] = copy(x.feeds[n]);
	both(x, r => { r.exhibitions[5].exhibitionTime = "未取得"; r.startExhibition[5].exhibitionTime = ""; });
	assert.match(evaluatePublication(x).reason, /exhibition regression boat 6\/time/);
	both(x, r => { r.exhibitions = copy(rows); r.startExhibition = copy(rows); r.exhibitions[0].startTiming = ""; r.startExhibition[0].startTiming = ""; });
	assert.match(evaluatePublication(x).reason, /exhibition regression boat 1\/ST/);
	both(x, r => { r.exhibitions = copy(rows); r.startExhibition = copy(rows); r.exhibitions[1].startTiming = "-"; r.startExhibition[1].startTiming = "-"; });
	assert.match(evaluatePublication(x).reason, /exhibition regression boat 2\/ST/);
	both(x, r => { r.exhibitions = copy(rows); r.startExhibition = copy(rows); r.exhibitions[2].startTiming = "未取得"; r.startExhibition[2].startTiming = ""; });
	assert.match(evaluatePublication(x).reason, /exhibition regression boat 3\/ST/);
	both(x, r => { r.exhibitions = copy(rows); r.startExhibition = copy(rows); r.exhibitions[0].exhibitionTime = "6.70"; });
	assert.equal(evaluatePublication(x).status, "READY");
});
test("venue extras partial loss and divergent public mirrors are rejected", () => {
	const x = fixture(), n = PUBLIC_FEEDS[2];
	x.baseline[n].venues[0].races[0].officialBeforeInfo = { exhibitionRows: [{frameNo: 2, exhibitionTime: "6.75"}] };
	x.feeds[n].venues[0].races[0].officialBeforeInfo = { exhibitionRows: [{frameNo: 1, exhibitionTime: "6.76"}] };
	assert.match(evaluatePublication(x).reason, /exhibition regression boat 2\/time/);
	const y = fixture();
	y.feeds[PUBLIC_FEEDS[0]].venues[0].races[0].exhibitions = [{frameNo: 1, exhibitionTime: "6.75"}];
	assert.match(evaluatePublication(y).reason, /exhibition snapshots differ/);
});
test("new official identity does not excuse missing confirmed payout, ST or finish order", () => {
	for (const field of ["payout3tan", "startInfos", "finishOrder"]) {
		const x = fixture();
		both(x, r => { delete r.result[field]; r.result.fetchedAt = "2026-12-01T11:29:00Z"; });
		assert.match(evaluatePublication(x).reason, /confirmed field loss/);
	}
	const x = fixture();
	both(x, r => { r.result.status = "scheduled"; r.result.fetchedAt = "2026-12-01T11:29:00Z"; });
	assert.match(evaluatePublication(x).reason, /confirmed regression/);
});
test("explicit fresh official invalidation remains possible; status alone is insufficient", () => {
	const x = fixture();
	both(x, r => { r.result.status = "cancelled"; r.result.fetchedAt = "2026-12-01T11:29:00Z"; r.result.notes = "不成立"; r.result.finishOrder = []; delete r.result.payout3tan; });
	assert.equal(evaluatePublication(x).status, "READY");
	both(x, r => { r.result.notes = ""; });
	assert.match(evaluatePublication(x).reason, /confirmed regression/);
});

test("official updates never rebase stale data; Slack writes share the outer queue", () => {
	const normal = fs.readFileSync(path.join(root, ".github/workflows/update-boat-data.yml"), "utf8");
	const commit = normal.split("- name: Commit official generated data")[1].split("- name: Report auxiliary update failures")[0];
  assert.match(commit, /boat_publication_guard --phase push/);
  assert.doesNotMatch(commit, /pull --rebase/);
  assert.doesNotMatch(normal, /EX_BASE_SHA|Commit verified BOATRACE EX|generateBoatEx/);
	const slack = fs.readFileSync(path.join(root, ".github/workflows/notify-boat-slack-hits.yml"), "utf8");
	assert.match(slack, /concurrency:\s+group: boat-race-generated-data-main\s+cancel-in-progress: false\s+queue: max/);
	assert.match(slack, /group: boatrace-slack-hit-state/);
	const event = fs.readFileSync(path.join(root, ".github/workflows/update-boat-event-status.yml"), "utf8");
	assert.match(event, /uses: actions\/checkout@v4\s+with:\s+ref: main\s+fetch-depth: 0/);
});

test("02:00 JST operational cutover blocks premature next-day publication and late previous-day writes",()=>{
 const before=new Date("2026-12-01T16:59:59Z"),after=new Date("2026-12-01T17:00:00Z");
 assert.equal(checkTargetDate("2026-12-01",before).allowed,true);
 assert.equal(checkTargetDate("2026-12-02",before).status,"SKIPPED_BEFORE_CUTOVER");
 assert.equal(checkTargetDate("2026-12-01",after).status,"SKIPPED_OLD_DATE");
 assert.equal(checkTargetDate("2026-12-02",after).allowed,true);
});

// Regression: 2026-12-21 venue-extras 16:9 lost only the entry course when the
// venue-site start exhibition fetch dropped out, while official rows kept
// time/ST. Preservation used to trigger only when every exhibition row was
// gone, so the guard blocked the whole update. Missing facts must be carried
// over individually; valid new values must win; a new date must not inherit.
test("venue extras partial exhibition loss preserves missing facts and passes the guard", () => {
	const x = fixture(), n = PUBLIC_FEEDS[2];
	const previousRace = x.baseline[n].venues[0].races[0];
	previousRace.officialBeforeInfo = { exhibitionRows: [
		{ frameNo: 1, exhibitionTime: "6.73", startTiming: ".05", course: "" },
		{ frameNo: 2, exhibitionTime: "6.69", startTiming: ".12", course: "" },
	] };
	previousRace.startExhibition = [
		{ frameNo: 1, course: "1", exhibitionStartTiming: ".05" },
		{ frameNo: 2, course: "2", exhibitionStartTiming: ".12" },
	];
	const candidate = copy(x.baseline[n]);
	candidate.generatedAt = "2026-12-01T11:30:00Z";
	const candidateRace = candidate.venues[0].races[0];
	// Venue-site fetch dropped: start exhibition gone, official rows refreshed.
	delete candidateRace.startExhibition;
	candidateRace.officialBeforeInfo.exhibitionRows[0].exhibitionTime = "6.70";
	x.feeds[n] = candidate;
	assert.match(evaluatePublication(x).reason, /exhibition regression boat 1\/course/);
	const outcome = preserveVenueExtrasFeed(candidate, x.baseline[n], { generatedAt: candidate.generatedAt });
	assert.equal(outcome.preservedCount, 1);
	assert.deepEqual(candidateRace.startExhibition.map((row) => row.course), ["1", "2"]);
	assert.equal(candidateRace.officialBeforeInfo.exhibitionRows[0].exhibitionTime, "6.70");
	assert.equal(evaluatePublication(x).status, "READY");
});
test("exhibition preservation fills only missing facts, new values win, new date inherits nothing", () => {
	const previous = { date, generatedAt: "2026-12-01T11:00:00Z", venues: [{ venueCode: "16", races: [{ raceNo: 9,
		exhibitions: [{ frameNo: 1, exhibitionTime: "6.73", startTiming: ".05", course: "1" }],
		startExhibition: [{ frameNo: 1, course: "1" }, { frameNo: 2, course: "2" }],
	}] }] };
	const candidate = copy(previous);
	candidate.generatedAt = "2026-12-01T11:30:00Z";
	candidate.venues[0].races[0].exhibitions = [{ frameNo: 1, exhibitionTime: "6.70", startTiming: "", course: "3" }];
	candidate.venues[0].races[0].startExhibition = [{ frameNo: 1, course: "3" }];
	preserveTodayRaceDetailsFeed(candidate, previous, { generatedAt: candidate.generatedAt });
	const race = candidate.venues[0].races[0];
	assert.equal(race.exhibitions[0].exhibitionTime, "6.70");
	assert.equal(race.exhibitions[0].startTiming, ".05");
	assert.equal(race.exhibitions[0].course, "3");
	assert.deepEqual(race.startExhibition.map((row) => [row.frameNo, row.course]), [[1, "3"], [2, "2"]]);
	const nextDay = copy(candidate);
	nextDay.date = "2026-12-02";
	nextDay.venues[0].races[0].startExhibition = [];
	const outcome = preserveVenueExtrasFeed(nextDay, previous, { generatedAt: "2026-12-02T08:00:00+09:00" });
	assert.equal(outcome.preservedCount, 0);
	assert.deepEqual(nextDay.venues[0].races[0].startExhibition, []);
});

// Regression: 2026-12-28 Edogawa 3R (today.generated.json). The finished
// race's result notes "【返還艇あり】" (a refund boat) matched the no-preserve
// pattern, so exhibition preservation was skipped for the whole race even
// though the guard does not waive regression for refunds. When a later fetch
// dropped only the venue-site entry course, every update failed with
// "today.generated.json: 02:3: exhibition regression boat 1/course".
// A refund note must not disable preservation; explicit exhibition states
// (欠場 etc.) still must.
test("today feed: refund result note does not disable exhibition preservation", () => {
	const x = fixture();
	const rows = [
		{ frameNo: 1, exhibitionTime: "6.74", startTiming: ".16", course: "1" },
		{ frameNo: 2, exhibitionTime: "6.69", startTiming: ".12", course: "2" },
	];
	for (const n of PUBLIC_FEEDS.slice(0, 2)) {
		x.baseline[n].venues[0].races[0].result.notes = "【返還艇あり】";
		x.baseline[n].venues[0].races[0].exhibitions = copy(rows);
		x.feeds[n].venues[0].races[0].result.notes = "【返還艇あり】";
		x.feeds[n].venues[0].races[0].exhibitions = copy(rows);
	}
	// Venue-site fetch dropped boat 1's course only; boat 2 was re-observed
	// with a fresh valid time that must win over the previous snapshot.
	both(x, (r) => { r.exhibitions[0].course = ""; r.exhibitions[1].exhibitionTime = "6.70"; });
	assert.match(evaluatePublication(x).reason, /today\.generated\.json: 14:1: exhibition regression boat 1\/course/);
	for (const n of PUBLIC_FEEDS.slice(0, 2)) {
		const outcome = preserveTodayRaceDetailsFeed(x.feeds[n], x.baseline[n], { generatedAt: x.feeds[n].generatedAt });
		assert.equal(outcome.preservedCount, 1);
	}
	const race = x.feeds[PUBLIC_FEEDS[0]].venues[0].races[0];
	assert.equal(race.exhibitions[0].course, "1");
	assert.equal(race.exhibitions[1].exhibitionTime, "6.70");
	assert.deepEqual(race.exhibitionSnapshotPreservation.preservedFields, ["exhibitions[1].course"]);
	assert.equal(evaluatePublication(x).status, "READY");
});
test("today feed: explicit exhibition absence still disables preservation", () => {
	const previous = { date, generatedAt: "2026-12-01T11:00:00Z", venues: [{ venueCode: "02", races: [{ raceNo: 3,
		exhibitions: [{ frameNo: 1, exhibitionTime: "6.74", startTiming: ".16", course: "1" }],
	}] }] };
	const candidate = copy(previous);
	candidate.generatedAt = "2026-12-01T11:30:00Z";
	candidate.venues[0].races[0].note = "1号艇欠場";
	candidate.venues[0].races[0].exhibitions = [{ frameNo: 1, exhibitionTime: "6.74", startTiming: ".16", course: "" }];
	const outcome = preserveTodayRaceDetailsFeed(candidate, previous, { generatedAt: candidate.generatedAt });
	assert.equal(outcome.preservedCount, 0);
	assert.equal(candidate.venues[0].races[0].exhibitions[0].course, "");
});
