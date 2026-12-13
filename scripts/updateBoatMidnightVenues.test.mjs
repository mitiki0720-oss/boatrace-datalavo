import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { classifyMidnightRunDate, main } from "./updateBoatMidnightVenues.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const evening = new Date("2026-11-20T08:05:00.000Z"); // 17:05 JST
const lateEvening = new Date("2026-11-20T14:50:00.000Z"); // 23:50 JST
const delayed = new Date("2026-11-20T16:05:00.000Z"); // 01:05 JST, next day

function feed(date = "2026-11-20", midnight = true) {
	return {
		date,
		venues: [{
			venueCode: "24",
			venueName: "大村",
			title: midnight ? "ミッドナイト開催" : "通常開催",
			races: [{ raceNo: 1, deadlineTime: midnight ? "21:05" : "20:30" }],
		}],
	};
}

function sha(value) {
	return createHash("sha256").update(value).digest("hex");
}

async function fixture(source = feed()) {
	const directory = await mkdtemp(path.join(os.tmpdir(), "boat-midnight-delayed-"));
	const inputPath = path.join(directory, "today.generated.json");
	const auditPath = path.join(directory, "audit.json");
	const githubOutputPath = path.join(directory, "output.txt");
	const githubSummaryPath = path.join(directory, "summary.md");
	await writeFile(inputPath, `${JSON.stringify(source)}\n`);
	return {
		directory, inputPath, auditPath, githubOutputPath, githubSummaryPath,
		options: { inputPath, auditPath, githubOutputPath, githubSummaryPath, targetDate: "auto", scheduledRun: true },
		async dispose() { await rm(directory, { recursive: true, force: true }); },
	};
}

test("17:05 and 23:50 JST scheduled runs keep the matching target date", () => {
	for (const now of [evening, lateEvening]) {
		assert.deepEqual(classifyMidnightRunDate({
			sourceDate: "2026-11-20", targetDate: "2026-11-20", scheduledRun: true, autoTargetDate: true, now,
		}), { status: "RUN" });
	}
});

test("JST cutover skips a delayed schedule at 00:00 but resumes normal slots at 17:00", () => {
	for (const now of [
		new Date("2026-11-20T15:00:00.000Z"),
		new Date("2026-11-21T07:59:00.000Z"),
	]) {
		assert.equal(classifyMidnightRunDate({
			sourceDate: "2026-11-20", targetDate: "2026-11-21", scheduledRun: true, autoTargetDate: true, now,
		}).status, "SKIPPED_DELAYED");
	}
	assert.deepEqual(classifyMidnightRunDate({
		sourceDate: "2026-11-21", targetDate: "2026-11-21", scheduledRun: true, autoTargetDate: true,
		now: new Date("2026-11-21T08:00:00.000Z"),
	}), { status: "RUN" });
});

test("workflow passes schedule context and suppresses audit and commit on delayed skip", async () => {
	const workflow = await readFile(path.join(repoRoot, ".github/workflows/update-boat-midnight-venues.yml"), "utf8");
	assert.match(workflow, /cron: "20,50 8-14 \* \* \*"/);
	assert.match(workflow, /BOAT_MIDNIGHT_SCHEDULED: \$\{\{ github\.event_name == 'schedule' \}\}/);
	assert.match(workflow, /id: midnight_update/);
	assert.equal((workflow.match(/steps\.midnight_update\.outputs\.status != 'SKIPPED_DELAYED'/g) ?? []).length, 2);
	assert.match(workflow, /BOAT_MIDNIGHT_REQUIRE_AUDIT: "true"/);
	assert.match(workflow, /public\/data\/boatrace\/today\.generated\.json/);
	assert.match(workflow, /public\/data\/boatrace\/today-race-details\.generated\.json/);
	assert.doesNotMatch(workflow, /public\/data\/boatrace-ex/);
});

test("a post-midnight scheduled run skips the previous-day feed without touching data or audit", async () => {
	const x = await fixture();
	try {
		await writeFile(x.auditPath, "existing audit\n");
		const beforeInput = sha(await readFile(x.inputPath));
		const beforeAudit = sha(await readFile(x.auditPath));
		const result = await main({ ...x.options, now: delayed });
		assert.equal(result.result.status, "skipped-delayed");
		assert.deepEqual(result.updatedDataFiles, []);
		assert.equal(sha(await readFile(x.inputPath)), beforeInput);
		assert.equal(sha(await readFile(x.auditPath)), beforeAudit);
		assert.match(await readFile(x.githubOutputPath, "utf8"), /status=SKIPPED_DELAYED/);
		assert.match(await readFile(x.githubSummaryPath, "utf8"), /SKIPPED_DELAYED/);
		assert.match(await readFile(x.githubSummaryPath, "utf8"), /Changed data files: none/);
	} finally { await x.dispose(); }
});

test("a delayed schedule also skips if the new day's feed is already present", async () => {
	const x = await fixture(feed("2026-11-21"));
	try {
		const result = await main({ ...x.options, now: delayed });
		assert.equal(result.result.status, "skipped-delayed");
	} finally { await x.dispose(); }
});

test("the second observed overnight failure date is classified as a skip", () => {
	assert.equal(classifyMidnightRunDate({
		sourceDate: "2026-11-21", targetDate: "2026-11-22", scheduledRun: true, autoTargetDate: true,
		now: new Date("2026-11-21T16:17:52.000Z"),
	}).status, "SKIPPED_DELAYED");
});

test("normal evening mismatch remains a failure", async () => {
	const x = await fixture(feed("2026-11-19"));
	try {
		await assert.rejects(main({ ...x.options, now: evening }), /today feed date 2026-11-19 does not match target date 2026-11-20/);
	} finally { await x.dispose(); }
});

test("corrupt input remains an error even during a delayed schedule", async () => {
	const x = await fixture();
	try {
		await writeFile(x.inputPath, "{ broken JSON");
		await assert.rejects(main({ ...x.options, now: delayed }), SyntaxError);
	} finally { await x.dispose(); }
});

test("two-day-old feed is not reclassified as a delayed skip", async () => {
	const x = await fixture(feed("2026-11-19"));
	try {
		await assert.rejects(main({ ...x.options, now: delayed }), /today feed date 2026-11-19 does not match target date 2026-11-21/);
	} finally { await x.dispose(); }
});

test("manual auto and explicit mismatched dates are not granted a delayed skip", async () => {
	const x = await fixture();
	try {
		await assert.rejects(main({ ...x.options, scheduledRun: false, now: delayed }), /does not match target date/);
		await assert.rejects(main({ ...x.options, targetDate: "2026-11-19", now: delayed }), /does not match target date/);
	} finally { await x.dispose(); }
});

test("normal no-midnight run reports no update and writes a checkable audit", async () => {
	const x = await fixture(feed("2026-11-20", false));
	try {
		const result = await main({ ...x.options, now: evening });
		assert.equal(result.result.status, "no-midnight-venues");
		assert.deepEqual(result.updatedDataFiles, []);
		assert.match(await readFile(x.githubOutputPath, "utf8"), /status=NO_MIDNIGHT_VENUES/);
		const check = execFileSync(process.execPath, ["scripts/checkBoatMidnightVenueUpdate.mjs", "2026-11-20"], {
			cwd: repoRoot, encoding: "utf8", env: {
				...process.env,
				BOAT_MIDNIGHT_AUDIT_PATH: x.auditPath,
				BOAT_MIDNIGHT_REQUIRE_AUDIT: "true",
				BOAT_MIDNIGHT_EXPECTED_STATUS: "NO_MIDNIGHT_VENUES",
			},
		});
		assert.match(check, /"result": "no-midnight-venues"/);
	} finally { await x.dispose(); }
});

test("normal update reports UPDATED only when generated data bytes change", async () => {
	const x = await fixture();
	try {
		let detailCalls = 0;
		let extrasCalls = 0;
		const result = await main({ ...x.options, now: evening }, {
			updateTodayRaceDetails: async ({ targetDate, targetVenues }) => {
				assert.equal(targetDate, "2026-11-20");
				assert.equal(targetVenues, "24");
				detailCalls += 1;
				await writeFile(x.inputPath, `${JSON.stringify({ ...feed(), refreshed: true })}\n`);
			},
			updateBoatVenueExtras: async () => { extrasCalls += 1; },
		});
		assert.equal(detailCalls, 1);
		assert.equal(extrasCalls, 1);
		assert.equal(result.result.status, "updated");
		assert.equal(result.updatedDataFiles.length, 1);
		assert.match(await readFile(x.githubOutputPath, "utf8"), /status=UPDATED/);
		assert.match(await readFile(x.auditPath, "utf8"), /"status": "updated"/);
	} finally { await x.dispose(); }
});

test("an idempotent refresh is UNCHANGED, not UPDATED", async () => {
	const x = await fixture();
	try {
		const result = await main({ ...x.options, now: evening }, {
			updateTodayRaceDetails: async () => {},
			updateBoatVenueExtras: async () => {},
		});
		assert.equal(result.result.status, "unchanged");
		assert.deepEqual(result.updatedDataFiles, []);
		assert.match(await readFile(x.githubOutputPath, "utf8"), /status=UNCHANGED/);
	} finally { await x.dispose(); }
});

test("missing required audit is rejected instead of reported as success", async () => {
	const x = await fixture();
	try {
		assert.throws(() => execFileSync(process.execPath, ["scripts/checkBoatMidnightVenueUpdate.mjs", "2026-11-20"], {
			cwd: repoRoot, stdio: "pipe", env: {
				...process.env, BOAT_MIDNIGHT_AUDIT_PATH: x.auditPath, BOAT_MIDNIGHT_REQUIRE_AUDIT: "true",
			},
		}), /Command failed/);
	} finally { await x.dispose(); }
});

test("midnight final backfill keeps both updaters and audits complete six-boat times", async () => {
	const source = feed();
	const race = source.venues[0].races[0];
	race.result = { status: "confirmed" };
	race.exhibitions = Array.from({ length: 6 }, (_, i) => ({ frameNo: i === 5 ? 5 : i + 1, exhibitionTime: "6.71" }));
	const x = await fixture(source);
	try {
		const calls = [];
		const result = await main({ ...x.options, now: lateEvening }, {
			updateTodayRaceDetails: async (options) => {
				calls.push(["details", options]);
				race.exhibitions[5] = { frameNo: 6, exhibitionTime: "6.76" };
				await writeFile(x.inputPath, JSON.stringify(source));
			},
			updateBoatVenueExtras: async (options) => { calls.push(["extras", options]); },
		});
		assert.equal(calls.length, 2);
		assert.equal(calls[0][1].mode, "final");
		assert.equal(calls[0][1].targetDate, "2026-11-20");
		assert.equal(calls[1][1].targetVenues, "24");
		assert.equal(result.coverage.before.exhibitionRaceCount, 1);
		assert.equal(result.coverage.before.completeExhibitionTimeRaceCount, 0);
		assert.equal(result.coverage.before.confirmedMissingExhibitionTimeRaceCount, 1);
		assert.equal(result.coverage.after.completeExhibitionTimeRaceCount, 1);
		assert.equal(result.coverage.after.confirmedMissingExhibitionTimeRaceCount, 0);
	} finally { await x.dispose(); }
});

test("identical unchanged audit evidence is not rewritten", async () => {
	const x = await fixture();
	try {
		const deps = { updateTodayRaceDetails: async () => {}, updateBoatVenueExtras: async () => {} };
		await main({ ...x.options, now: evening }, deps);
		const before = JSON.parse(await readFile(x.auditPath, "utf8"));
		before.generatedAt = "preserved-first-audit";
		await writeFile(x.auditPath, JSON.stringify(before));
		await main({ ...x.options, now: lateEvening }, deps);
		assert.deepEqual(JSON.parse(await readFile(x.auditPath, "utf8")), before);
	} finally { await x.dispose(); }
});
