import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createDeltaHttp,retryAfterMs,DELTA_HTTP_DEFAULTS } from "./boatDeltaHttp.mjs";
import { canReplaceDeltaWeather,mergeDeltaRacers,canReplaceDeltaBefore,planBoatDelta } from "./boatDeadlineDelta.mjs";
import { refreshDeadlineDeltaVenue,shouldSkipRaceUpdate } from "./updateBoatTodayRaceDetails.mjs";
const url=n=>"https://www.boatrace.jp/owpc/pc/race/beforeinfo?jcd=01&rno="+n;
const response=(status=200,retry=null,body="official html")=>new Response(body,{status,headers:retry==null?{}:{"Retry-After":String(retry)}});
const settings={intervalMs:0,backoffMs:0,log:()=>{}};
test("production defaults and URL allowlist",async()=>{
 assert.deepEqual(DELTA_HTTP_DEFAULTS,{concurrency:2,intervalMs:750,timeoutMs:10000,budgetMs:180000,retries:1,backoffMs:2000});
 const http=createDeltaHttp({...settings,fetchImpl:async()=>response()});
 await assert.rejects(http.get("https://example.com/owpc/race"),/UNAPPROVED/);
 await assert.rejects(http.get("http://www.boatrace.jp/owpc/race"),/UNAPPROVED/);
 assert.throws(()=>createDeltaHttp({concurrency:3}),/Unsafe/);
});
test("concurrent requests max two, in-flight and completed URL dedup including query order",async()=>{
 let active=0,peak=0,calls=0;
 const http=createDeltaHttp({...settings,fetchImpl:async()=>{
  calls++;active++;peak=Math.max(peak,active);
  await new Promise(r=>setTimeout(r,10));active--;return response();
 }});
 const requests=[1,2,3,4,5,6].map(n=>http.get(url(n)));
 requests.push(http.get("https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=1&jcd=01"));
 assert.ok((await Promise.all(requests)).every(Boolean));
 await http.get(url(1));assert.equal(calls,6);assert.equal(peak,2);
 assert.equal(http.summary().duplicate,2);
});
test("minimum start spacing using virtual clock",async()=>{
 let t=1000;const starts=[];
 const http=createDeltaHttp({...settings,intervalMs:750,now:()=>t,sleep:async ms=>{t+=ms;},fetchImpl:async()=>{starts.push(t);return response();}});
 await Promise.all([1,2,3,4].map(n=>http.get(url(n))));
 for(let i=1;i<starts.length;i++)assert.ok(starts[i]-starts[i-1]>=750);
 assert.equal(starts.length,4);
});
test("429 respects Retry-After and globally delays next same-host attempt",async()=>{
 let t=1000,calls=0;const starts=[],events=[];
 const http=createDeltaHttp({...settings,now:()=>t,sleep:async ms=>{t+=ms;},log:e=>events.push(e),fetchImpl:async()=>{
  starts.push(t);return ++calls===1?response(429,3):response();
 }});
 assert.ok(await http.get(url(1)));assert.ok(await http.get(url(2)));
 assert.equal(calls,3);assert.ok(starts[1]-starts[0]>=3000);
 assert.equal(http.summary().retries,1);assert.equal(events.find(e=>e.status==="HTTP_429").retryAfterMs,3000);
 assert.equal(retryAfterMs(new Date(10000).toUTCString(),1000),9000);
});
test("503 retries at most once, failure deduplicated; 403 no retry; redirects not followed",async()=>{
 let calls=0;
 const http=createDeltaHttp({...settings,fetchImpl:async(u,opt)=>{calls++;assert.equal(opt.redirect,"manual");return response(u.includes("rno=1")?503:u.includes("rno=2")?403:302);}});
 assert.equal(await http.get(url(1)),null);assert.equal(await http.get(url(1)),null);
 assert.equal(await http.get(url(2)),null);assert.equal(await http.get(url(3)),null);
 assert.equal(calls,4);assert.equal(http.summary().retries,1);assert.equal(http.summary().failed,3);
});
test("timeout retries once; cutoff and long Retry-After never overrun budget",async()=>{
 let calls=0;const events=[];
 const http=createDeltaHttp({...settings,timeoutMs:5,log:e=>events.push(e),fetchImpl:async(_,opt)=>{
  calls++;await new Promise((_,reject)=>{opt.signal.addEventListener("abort",()=>reject(opt.signal.reason),{once:true});setTimeout(()=>reject(new Error("mock fallback")),50);});
 }});
 assert.equal(await http.get(url(1)),null);assert.equal(calls,2);assert.equal(events.filter(e=>e.status==="TIMEOUT").length,2);
 let t=1000;calls=0;
 const limited=createDeltaHttp({...settings,budgetMs:1000,now:()=>t,sleep:async ms=>{t+=ms;},fetchImpl:async()=>{calls++;return response(429,60);}});
 assert.equal(await limited.get(url(1)),null);assert.equal(await limited.get(url(2)),null);
 assert.equal(calls,1);assert.equal(t,1000);
 const cutoff=createDeltaHttp({...settings,now:()=>t,fetchImpl:async()=>{t+=100;return response();}});
 assert.equal(await cutoff.get(url(1),{deadline:1050}),null);
 assert.equal(cutoff.observation(url(1)),null);
});
test("actual acquisition clocks and body failures",async()=>{
 let t=1000;
 const http=createDeltaHttp({...settings,now:()=>t,fetchImpl:async()=>{t+=25;return response();}});
 assert.ok(await http.get(url(1)));
 assert.equal(http.observation(url(1)).startedAt,new Date(1000).toISOString());
 assert.equal(http.observation(url(1)).fetchedAt,new Date(1025).toISOString());
 const empty=createDeltaHttp({...settings,fetchImpl:async()=>response(200,null," ")});
 assert.equal(await empty.get(url(1)),null);assert.equal(empty.observation(url(1)),null);
});
test("weather partial, scope, time and zero protection; placeholder racer rows",()=>{
 const date="2026-12-13",fetchedAt=date+"T12:00:00+09:00",now=Date.parse(fetchedAt);
 const old={weather:"晴",windSpeed:"0",waveHeight:"0",fetchedAt:date+"T11:58:00+09:00"};
 const next={...old,weatherKind:"race-beforeinfo",weatherDate:date,requestedRaceNo:1,referenceRaceNo:1,fetchedAt};
 assert.ok(canReplaceDeltaWeather(old,next,date,1,"12:05",now));
 assert.ok(!canReplaceDeltaWeather(old,{...next,windSpeed:"確認中"},date,1,"12:05",now));
 assert.ok(!canReplaceDeltaWeather(old,{...next,referenceRaceNo:2},date,1,"12:05",now));
 assert.ok(!canReplaceDeltaWeather(old,{...next,fetchedAt:date+"T12:01:00+09:00"},date,1,"12:05",now));
 const rows=Array.from({length:6},(_,i)=>({frameNo:i+1,name:"r"+i,registrationNo:String(4001+i),motorNo:"12"}));
 assert.equal(mergeDeltaRacers(rows,rows.map(r=>({...r,motorNo:"-"})))[0].motorNo,"12");
});
test("real committed snapshot replay: controlled HTTP 503, no race fact lost or timestamp renewed",async()=>{
 const feed=JSON.parse(readFileSync(new URL("../public/data/boatrace/today-race-details.generated.json",import.meta.url),"utf8"));
 const at=new Date(feed.generatedAt);let t=at.getTime(),requests=0,planned=0;
 const http=createDeltaHttp({...settings,now:()=>t,sleep:async ms=>{t+=ms;},fetchImpl:async()=>{requests++;return response(503);}});
 const original=JSON.stringify(feed);
 for(const venue of feed.venues){
  const plan=planBoatDelta(venue,{date:feed.date,now:at,isComplete:r=>shouldSkipRaceUpdate(r,"results")});
  planned+=plan.cards.length+plan.before.length+plan.odds.length*2+(plan.results.length?1+Math.min(plan.results.length,3):0);
  const updated=await refreshDeadlineDeltaVenue(venue,venue,{date:feed.date,now:()=>at,http});
  assert.deepEqual(updated.venue.races,venue.races);
 }
 assert.equal(JSON.stringify(feed),original);
 assert.equal(requests,http.summary().attempts);assert.ok(requests<=planned*2);
 assert.ok(planned>0);
 console.log("[delta-http-real-replay]",feed.date,feed.generatedAt,JSON.stringify({venues:feed.venues.length,races:feed.venues.reduce((a,v)=>a+v.races.length,0),planned,requests,...http.summary()}));
});
