import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PUBLIC_FEEDS, validatePublicFeeds } from "./boatTodayPublicationGuard.mjs";
import { planDailyReset, resetDailyFeeds } from "./resetBoatDailyFeeds.mjs";
import { resolveScheduledBoatSlot } from "./boatUpdateScheduleDate.mjs";
const old="2026-12-14",fresh="2026-12-15";
const before=new Date("2026-12-14T16:59:59Z"),after=new Date("2026-12-14T17:00:00Z");
const baseline=()=>Object.fromEntries(PUBLIC_FEEDS.map(n=>[n,{date:old,generatedAt:"2026-12-14T14:00:00Z",venues:[{venueCode:"22",date:old,races:[{raceNo:1}]}]}]));
test("exact JST cutoff, no previous-day objects in reset candidate",()=>{
 const b=baseline();assert.equal(planDailyReset(b,before).status,"BEFORE_CUTOVER");
 const p=planDailyReset(b,after);assert.equal(p.status,"RESET");
 assert.ok(PUBLIC_FEEDS.every(n=>p.feeds[n].date===fresh&&p.feeds[n].venues.length===0));
 validatePublicFeeds(p.feeds,b,fresh,after);
 assert.equal(planDailyReset(p.feeds,after).status,"ALREADY_CURRENT");
 assert.equal(b[PUBLIC_FEEDS[0]].venues.length,1);
});
test("mixed/future date cannot be erased; delayed reset never erases current data",()=>{
 const b=baseline();b[PUBLIC_FEEDS[0]].date=fresh;
 assert.throws(()=>planDailyReset(b,after),/mixed/);
 b[PUBLIC_FEEDS[0]].date="2026-12-16";assert.throws(()=>planDailyReset(b,after),/future/);
 const current=Object.fromEntries(PUBLIC_FEEDS.map(n=>[n,{date:fresh,venues:[{raceNo:1}]}]));
 assert.equal(planDailyReset(current,after).status,"ALREADY_CURRENT");
});
test("filesystem reset touches exactly three daily feeds and protects saved records",t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"boat-reset-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [n,x] of Object.entries(baseline()))fs.writeFileSync(path.join(dir,n),JSON.stringify(x));
 const protectedNames=["johnson-predictions.generated.json","slack-hit-notified-keys.generated.json","upcoming-schedule.generated.json","racer-registration-periods.generated.json","saved-predictions.txt"];
 for(const n of protectedNames)fs.writeFileSync(path.join(dir,n),"KEEP");
 assert.equal(resetDailyFeeds(dir,before).status,"BEFORE_CUTOVER");assert.equal(resetDailyFeeds(dir,after).status,"RESET");
 for(const n of protectedNames)assert.equal(fs.readFileSync(path.join(dir,n),"utf8"),"KEEP");
 for(const n of PUBLIC_FEEDS)assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,n),"utf8")).venues,[]);
});
test("02:05 JST initial update targets the new calendar day",()=>{
 assert.equal(resolveScheduledBoatSlot("5 17 * * *",new Date("2026-12-14T17:05:00Z")).targetDate,fresh);
 assert.equal(resolveScheduledBoatSlot("5 15 * * *",new Date("2026-12-14T17:05:00Z")),null);
});
