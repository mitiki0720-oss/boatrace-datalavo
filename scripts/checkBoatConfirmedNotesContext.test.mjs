import assert from 'node:assert/strict';
import test from 'node:test';
import {loadOfficialResultFixture} from './fixtures/official-results-20261122/load.mjs';
import {getJstTimestampParts} from './boatRaceDate.mjs';
import {preserveTodayRaceDetailsFeed} from './boatExhibitionSnapshotPreservation.mjs';
import {mergeRaceResult,parseDetailedResultPage,fetchVenueRaceDetails,shouldSkipRaceUpdate} from './updateBoatTodayRaceDetails.mjs';

const stale='締切前のため結果未確定';
const ctx={expectedDate:'2026-11-22',expectedVenueCode:'12',expectedRaceNo:3};
const url='https://www.boatrace.jp/owpc/pc/race/raceresult?rno=3&jcd=12&hd=20261122';
const fixture=loadOfficialResultFixture();
const pending=()=>({status:'pending',finishOrder:[],notes:stale});
const official=()=>({...parseDetailedResultPage(fixture.details['suminoe-3']),status:'confirmed',source:'official:owpc-html+raceresult',sourceUrl:url,fetchedAt:'2026-11-22T20:00:00+09:00'});

test('URL-less pending requires independent context; matching confirmed/finished clears only the exact note',()=>{
 assert.equal(mergeRaceResult(pending(),official()).notes,stale);
 for(const status of ['confirmed','finished'])assert.equal(mergeRaceResult(pending(),{...official(),status},ctx).notes,undefined);
});
for(const [name,change] of [['date',{expectedDate:'2026-11-21'}],['venue',{expectedVenueCode:'24'}],['race',{expectedRaceNo:4}],['partial',{expectedDate:null}],['invalid-calendar',{expectedDate:'2026-02-30'}]]){
 test(`independent context rejects ${name} mismatch`,()=>assert.equal(mergeRaceResult(pending(),official(),{...ctx,...change}).notes,stale));
}
for(const sourceUrl of ['invalid','https://example.com/owpc/pc/race/raceresult?rno=3&jcd=12&hd=20261122',url.replace('20261122','20261121'),url.replace('jcd=12','jcd=24'),url.replace('rno=3','rno=4')]){
 test(`existing conflicting or invalid URL is not treated as missing: ${sourceUrl}`,()=>assert.equal(mergeRaceResult({...pending(),sourceUrl},official(),ctx).notes,stale));
}
test('a valid old result-list URL requires the independently known R and remains supported',()=>{
 const base={...pending(),sourceUrl:'https://www.boatrace.jp/owpc/pc/race/resultlist?jcd=12&hd=20261122'};
 assert.equal(mergeRaceResult(base,official(),ctx).notes,undefined);
 assert.equal(mergeRaceResult(base,official()).notes,stale);
});
for(const [name,change] of [['missing',{fetchedAt:undefined}],['invalid',{fetchedAt:'invalid'}],['date-only',{fetchedAt:'2026-11-22'}],['old',{fetchedAt:'2026-11-22T18:00:00+09:00'}],['unofficial',{source:'unknown'}],['unofficial-url',{sourceUrl:'https://example.com/result'}],['wrong-new-race',{sourceUrl:url.replace('rno=3','rno=4')}],['incomplete-order',{finishOrder:['1','2']}],['duplicate-order',{finishOrder:['1','1','2']}]]){
 test(`new result cleanup refuses ${name}`,()=>{
  const base={...pending(),fetchedAt:'2026-11-22T19:00:00+09:00'};
  assert.equal(mergeRaceResult(base,{...official(),...change},ctx).notes,stale);
 });
}
test('prior finalized time and malformed prior time cannot be bypassed by missing URL',()=>{
 assert.equal(mergeRaceResult({...pending(),finalizedAt:'2026-11-22T21:00:00+09:00'},official(),ctx).notes,stale);
 assert.equal(mergeRaceResult({...pending(),fetchedAt:'invalid'},official(),ctx).notes,stale);
 assert.equal(mergeRaceResult(pending(),{...official(),fetchedAt:'2026-11-31T20:00:00+09:00'},ctx).notes,stale);
});
test('missing old timestamp cannot authorize a capture older than the independently targeted JST day',()=>{
 assert.equal(mergeRaceResult(pending(),{...official(),fetchedAt:'2026-11-21T23:59:59+09:00'},ctx).notes,stale);
});
test('new official notes and remarks, legitimate old notes, and mixed text survive',()=>{
 for(const notes of ['失格','返還あり','欠場','中止','払戻訂正',stale+'・返還あり']){
  assert.equal(mergeRaceResult(pending(),{...official(),notes},ctx).notes,notes);
  assert.equal(mergeRaceResult({...pending(),notes},official(),ctx).notes,notes);
 }
 const merged=mergeRaceResult(pending(),{...official(),remarks:'公式返還あり'},ctx);
 assert.equal(merged.notes,'公式返還あり');assert.equal(merged.remarks,'公式返還あり');
});
test('pending, missing source and temporary failure do not authorize note cleanup',()=>{
 assert.equal(mergeRaceResult(pending(),null,ctx).notes,stale);
 assert.equal(mergeRaceResult(pending(),{status:'pending',finishOrder:[]},ctx).notes,stale);
 const fixed={...official(),notes:stale};
 const kept=mergeRaceResult(fixed,{status:'pending',finishOrder:[],notes:'結果未取得',startInfo:[{frameNo:1,st:'.99'}]},ctx);
 assert.equal(kept.status,'confirmed');assert.equal(kept.notes,stale);
 for(const k of ['finishOrder','startInfo','startInfos','finishers','payout3tan','kimarite','fetchedAt'])assert.deepEqual(kept[k],fixed[k],k);
 const legitimate={...official(),notes:'返還あり'};
 const unavailable=mergeRaceResult(legitimate,{status:'pending',finishOrder:[],notes:stale},ctx);
 assert.equal(unavailable.notes,'返還あり');assert.equal(unavailable.status,'confirmed');
});
test('existing confirmed stale note is repaired with context; equal-time replay is idempotent',()=>{
 const candidate=official();const base={...candidate,notes:stale};delete base.sourceUrl;
 const merged=mergeRaceResult(base,candidate,ctx);assert.equal(merged.notes,undefined);
 assert.deepEqual(mergeRaceResult(merged,candidate,ctx),merged);
});
test('note-only cleanup leaves ST, F/L, refunds, payouts, order and weather identical',()=>{
 const candidate=official();
 // Explicit synthetic F/L/refund variants; not claimed as the historical Suminoe race.
 candidate.refunds=['1'];candidate.refundText='1';candidate.startInfos[0]={...candidate.startInfos[0],st:'.01',startTiming:'F.01',flag:'F'};
 candidate.startInfos[1]={...candidate.startInfos[1],st:'.02',startTiming:'L.02',flag:'L'};candidate.startInfo=structuredClone(candidate.startInfos);
 const a=mergeRaceResult(pending(),candidate,ctx),b=mergeRaceResult({...pending(),notes:undefined},candidate,ctx);
 assert.equal(a.notes,undefined);assert.deepEqual(a,b);
 assert.deepEqual(a.startInfos,candidate.startInfos);assert.deepEqual(a.refunds,['1']);
});
test('actual venue pipeline: pre-deadline pending without URL -> list/detail -> confirmed -> stable replay',async t=>{
 const requests=[];
 t.mock.method(globalThis,'fetch',async input=>{
  const u=new URL(String(input));requests.push(u.href);
  if(u.pathname.endsWith('/resultlist'))return new Response(fixture.lists.suminoe);
  if(u.pathname.endsWith('/raceresult')&&u.searchParams.get('rno')==='3')return new Response(fixture.details['suminoe-3']);
  throw new Error('Unexpected fixture request '+u.href);
 });
 const venue={id:'suminoe',venueCode:'12',venueName:'住之江',date:ctx.expectedDate,session:'night',races:[{raceNo:3,raceId:'20261122-12-03',deadlineTime:'12:00',result:null,racers:[]}]};
 const options={mode:'results',targetDate:ctx.expectedDate,targetSession:'night',targetRaceNumbers:[3],fetchSections:{raceTitles:false,resultList:true,detailedResults:true,odds:false,beforeInfo:false,venueWeather:false}};
 const run=async(previous,at)=>{
  const timestamps=getJstTimestampParts(ctx.expectedDate,new Date(at));
  const next=await fetchVenueRaceDetails(venue,{fallbackVenueByCode:new Map([['12',previous]]),timestamps,updateOptions:options});
  // main() runs this preservation gate after venue merges and before either JSON is written.
  return preserveTodayRaceDetailsFeed({date:ctx.expectedDate,generatedAt:timestamps.generatedAt,venues:[next]},
   {date:ctx.expectedDate,venues:[previous]}, {generatedAt:timestamps.generatedAt}).feed.venues[0];
 };
 const before=await run(venue,'2026-11-22T11:59:00+09:00');const p=before.races.find(x=>x.raceNo===3).result;
 assert.equal(p.status,'pending');assert.equal(p.notes,stale);assert.equal(p.sourceUrl,undefined);
 const after=await run(before,'2026-11-22T20:00:00+09:00');const r=after.races.find(x=>x.raceNo===3).result;
 assert.equal(r.status,'confirmed');assert.equal(r.notes,undefined);assert.deepEqual(r.finishOrder,['1','2','5']);assert.deepEqual(r.startInfos,official().startInfos);
 const replay=await run(after,'2026-11-22T20:00:00+09:00');assert.deepEqual(replay.races.find(x=>x.raceNo===3).result,r);
 const staleConfirmed=structuredClone(after);staleConfirmed.races.find(x=>x.raceNo===3).result.notes=stale;
 assert.equal(shouldSkipRaceUpdate(staleConfirmed.races.find(x=>x.raceNo===3),'results'),false);
 const repaired=await run(staleConfirmed,'2026-11-22T20:01:00+09:00');
 assert.equal(repaired.races.find(x=>x.raceNo===3).result.notes,undefined);
 assert.ok(requests.some(u=>u.includes('/raceresult?')));
});
