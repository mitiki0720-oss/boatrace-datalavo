import assert from "node:assert/strict";
import { loadOfficialResultFixture } from "./fixtures/official-results-20261122/load.mjs";
import test from "node:test";
import { mergeRaceResult, parseDetailedResultPage } from "./updateBoatTodayRaceDetails.mjs";

const stale = "締切前のため結果未確定";
const url = "https://www.boatrace.jp/owpc/pc/race/raceresult?rno=3&jcd=12&hd=20261122";
const base = () => ({status:"pending", finishOrder:[], notes:stale, sourceUrl:url, fetchedAt:"2026-11-22T16:28:47+09:00"});
const official = () => ({status:"confirmed", finishOrder:["1","2","5"], source:"official:owpc-html+raceresult", sourceUrl:url, fetchedAt:"2026-11-22T20:56:00+09:00"});

test("same official race confirmed/finished clears only the exact obsolete note", () => {
  for(const status of ["confirmed","finished"]) assert.equal(mergeRaceResult(base(),{...official(),status}).notes,undefined);
});
test("pending and missing official result retain the note", () => {
  assert.equal(mergeRaceResult(base(),{status:"pending"}).notes,stale);
  assert.deepEqual(mergeRaceResult(base(),null),base());
  const confirmed={...official(),notes:stale};
  assert.equal(mergeRaceResult(confirmed,{status:"pending",finishOrder:[],notes:"結果未取得"}).notes,stale);
});
test("legitimate notes, remarks, and mixed text survive", () => {
  for(const text of ["失格", "返還あり", "欠場", "中止", "払い戻し訂正", `${stale}・返還あり`]) {
    assert.equal(mergeRaceResult({...base(),notes:text},official()).notes,text);
    assert.equal(mergeRaceResult(base(),{...official(),notes:text}).notes,text);
  }
  assert.equal(mergeRaceResult(base(),{...official(),remarks:"公式返還あり"}).notes,"公式返還あり");
});
test("wrong date/venue/R, untrusted source, old timestamp and incomplete finish refuse cleanup", () => {
  for(const changed of [{sourceUrl:url.replace("20261122","20261121")},{sourceUrl:url.replace("jcd=12","jcd=24")},{sourceUrl:url.replace("rno=3","rno=4")},{source:"unknown"},{fetchedAt:"2026-11-22T15:00:00+09:00"},{finishOrder:[]}]) {
    assert.equal(mergeRaceResult(base(),{...official(),...changed}).notes,stale);
  }
});
test("confirmed re-fetch is idempotent and all non-note data stay identical", () => {
  const first=mergeRaceResult(base(),official());
  assert.deepEqual(mergeRaceResult(first,official()),first);
  const control=mergeRaceResult({...base(),notes:undefined},official());
  assert.deepEqual(first,control);
});
test("three saved official captures reproduce obsolete notes and preserve all result facts", () => {
  const fixture=loadOfficialResultFixture();
  const feed=fixture.after;
  const initial=fixture.initial;
  for(const [code,no,name] of [["14",1,"naruto"],["12",3,"suminoe"],["24",3,"omura"]]) {
    const old=feed.venues.find(v=>v.venueCode===code).races.find(r=>r.raceNo===no).result;
    assert.equal(old.notes,stale);
    const parsed=parseDetailedResultPage(fixture.details[`${name}-${no}`]);
    assert.deepEqual(parsed.finishOrder,old.finishOrder);
    const next={...old,...parsed,notes:undefined};
    const fixed=mergeRaceResult(old,next);
    assert.equal(fixed.notes,undefined);
    if(code!=="14") {
      const pending=initial.venues.find(v=>v.venueCode===code).races.find(r=>r.raceNo===no).result;
      assert.equal(pending.status,"pending");
      const transitioned=mergeRaceResult(pending,next);
      assert.equal(transitioned.status,"confirmed");
      assert.equal(transitioned.notes,undefined);
      assert.deepEqual(transitioned.finishOrder,parsed.finishOrder);
    }
    const {notes,...facts}=fixed; const {notes:other,...control}=mergeRaceResult({...old,notes:undefined},next);
    assert.deepEqual(facts,control);
  }
});
