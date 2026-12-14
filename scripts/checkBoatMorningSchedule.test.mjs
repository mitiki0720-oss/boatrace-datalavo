import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { getTodayIsoJst } from "./boatRaceDate.mjs";
import { main as updateBoatData, parseUpdateBoatDataOptions } from "./updateBoatData.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workflow = fs.readFileSync(path.join(root, ".github/workflows/update-boat-data.yml"), "utf8");
const morningCron = "0 23 * * *";
const hash = (text) => createHash("sha256").update(text).digest("hex");

test("08:00 JST cron is added once and earlier schedules remain", () => {
	const cronLines = [...workflow.matchAll(/^\s+- cron: "([^"]+)"$/gm)].map((match) => match[1]);
	assert.deepEqual(cronLines, ["5 17 * * *", "5 21 * * *", morningCron, "13 0-14,22-23 * * *", "43 0-2,4-11,13,22-23 * * *", "43 3,12 * * *", "30 14 * * *"]);
	assert.match(workflow, /group: boat-race-generated-data-main\s+cancel-in-progress: false/);
});

test("23:00 UTC maps to the next JST morning across day and year boundaries", () => {
	assert.equal(getTodayIsoJst(new Date("2026-11-21T23:00:00Z")), "2026-11-22");
	assert.equal(getTodayIsoJst(new Date("2026-12-31T23:00:00Z")), "2027-01-01");
	assert.equal(getTodayIsoJst(new Date("2028-02-28T23:00:00Z")), "2028-02-29");
	assert.equal(getTodayIsoJst(new Date("2026-11-21T21:05:00Z")), "2026-11-22");
});

test("morning uses the JST slot resolver and retired EX is absent", () => {
  assert.match(workflow, /boatUpdateScheduleDate\.mjs --schedule "\$EVENT_SCHEDULE" --slot/);
  assert.doesNotMatch(workflow, /run_boatrace_ex:|Run BOATRACE EX|generateBoatEx/);
  assert.match(workflow, /EX files changed before the official result commit/);
});
test("obsolete skip flag is accepted without changing official options", () => {
  const base=["--mode","initial","--target-date","2026-11-22"];
  assert.deepEqual(parseUpdateBoatDataOptions(base,{}),parseUpdateBoatDataOptions([...base,"--skip-boatrace-ex"],{}));
});

test("morning initial run keeps ordinary data and exhibition checks despite schedule 403", async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boat-morning-check-"));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const scheduleFile = path.join(dir, "upcoming-schedule.generated.json");
	fs.writeFileSync(scheduleFile, "previous schedule\n");
	const calls = [];
	const runner = async (args) => {
		calls.push(args);
		if (args[0] === "scripts/updateBoatTodayRaceDetails.mjs") {
			for (const name of ["today.generated.json", "today-race-details.generated.json"]) {
				fs.writeFileSync(path.join(dir, name), JSON.stringify({ date: "2026-11-22", mode: "initial" }));
			}
		}
		if (args[0] === "scripts/updateBoatUpcomingSchedule.mjs") {
			throw Object.assign(new Error("HTTP 403 month=202611"), { exitCode: 2 });
		}
	};
	const options = { mode: "initial", targetDate: "2026-11-22", outputDir: dir, skipBoatraceEx: true };
	await updateBoatData(options, runner);
	const firstRun = calls.map((args) => args[0]);
	assert.deepEqual(firstRun, [
		"scripts/updateBoatTodayRaceDetails.mjs",
		"scripts/updateBoatVenueExtras.mjs",
		"scripts/updateBoatUpcomingSchedule.mjs",
		"scripts/checkBoatExhibitionGaps.mjs",
		"scripts/checkBoatExhibitionCoverage.mjs",
	]);
	assert.deepEqual(calls[0].slice(1, 5), ["--mode", "initial", "--target-session", "auto"]);
	assert.ok(calls[0].includes("2026-11-22"));
	assert.equal(fs.readFileSync(scheduleFile, "utf8"), "previous schedule\n");
	const before = hash(fs.readFileSync(path.join(dir, "today.generated.json")));
	await updateBoatData(options, runner);
	assert.deepEqual(calls.slice(firstRun.length).map((args) => args[0]), firstRun);
	assert.equal(hash(fs.readFileSync(path.join(dir, "today.generated.json"))), before);
});

test("normal invocation cannot regenerate legacy EX", async () => {
  const calls=[];
  await updateBoatData({mode:"initial",targetDate:"2026-11-22"}, async args=>calls.push(args[0]));
  assert.deepEqual(calls,["scripts/updateBoatTodayRaceDetails.mjs","scripts/updateBoatVenueExtras.mjs","scripts/updateBoatUpcomingSchedule.mjs","scripts/checkBoatExhibitionGaps.mjs","scripts/checkBoatExhibitionCoverage.mjs"]);
});
