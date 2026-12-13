import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { main } from "./updateBoatVenueEventStatuses.mjs";

test("one official snapshot updates both feeds, verifies offline, and preserves unchanged files", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "boat-event-snapshot-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const date = "2026-09-21";
  const files = ["today.generated.json", "today-race-details.generated.json"].map(name => path.join(dir, name));
  const original = { date, generatedAt: "fixture", venues: [{ venueCode: "02", venueName: "戸田", races: [{ raceNo: 1, exhibitions: [{ frameNo: 1, exhibitionTime: "6.71" }], result: { finishOrder: ["1","2","3"] } }] }] };
  for (const file of files) await writeFile(file, JSON.stringify(original));
  const official = { date, url: "fixture", statuses: [
    { date, venueCode: "02", venueName: "戸田", eventStatus: "postponed", eventStatusText: "中止順延", rawStatusText: "中止順延" },
    { date, venueCode: "03", venueName: "江戸川", eventStatus: "postponed", eventStatusText: "中止順延", rawStatusText: "中止順延" },
    { date, venueCode: "09", venueName: "津", eventStatus: "cancelled", eventStatusText: "5R以降中止順延", rawStatusText: "5R以降中止順延" }
  ] };
  let calls = 0;
  const snapshotFile = path.join(dir, "snapshot.json");
  const options = { targetDate: date, outputDir: dir, snapshotFile };
  const deps = { fetchOfficialVenueEventStatuses: async ({ targetDate }) => { assert.equal(targetDate, date); calls++; return official; } };
  const updated = await main(options, deps);
  assert.equal(calls, 1);
  assert.deepEqual(updated.map(x => x.changedVenues.length), [1,1]);
  assert.deepEqual(JSON.parse(await readFile(snapshotFile, "utf8")), official);
  for (const file of files) {
    const feed = JSON.parse(await readFile(file, "utf8"));
    assert.equal(feed.venues[0].eventStatus, "postponed");
    assert.deepEqual(feed.venues[0].races, original.venues[0].races);
  }
  const verify = fileURLToPath(new URL("./checkBoatVenueEventStatusLive.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [verify, "--target-date", date, "--snapshot-file", snapshotFile, "--feed-dir", dir], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const before = await Promise.all(files.map(async file => ({ text: await readFile(file,"utf8"), mtime: (await stat(file)).mtimeMs })));
  const unchanged = await main(options, deps);
  assert.equal(calls, 2);
  assert.deepEqual(unchanged.map(x => x.changedVenues.length), [0,0]);
  assert.deepEqual(await Promise.all(files.map(async file => ({ text: await readFile(file,"utf8"), mtime: (await stat(file)).mtimeMs }))), before);
  await assert.rejects(main(options, { fetchOfficialVenueEventStatuses: async () => ({ ...official, date: "2026-09-22" }) }), /Invalid official event status snapshot/);
});
