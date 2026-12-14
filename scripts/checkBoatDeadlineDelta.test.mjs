import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { planBoatDelta, deadlineEpoch, canReplaceDeltaBefore, canReplaceDeltaOdds, isDeltaBeforeCutoff, mergeDeltaRacers } from "./boatDeadlineDelta.mjs";
import { refreshDeadlineDeltaVenue, shouldSkipRaceUpdate, parseUpdateOptionsFromArgv, inspectTrifectaOdds, classifyOddsEvidence, mergeOddsIntoRace, parseOddsPage } from "./updateBoatTodayRaceDetails.mjs";
import { main as update, parseUpdateBoatDataOptions } from "./updateBoatData.mjs";
const date = "2026-12-13", at = new Date(date+"T12:00:00+09:00");
const racers = Array.from({length:6},(_,i)=>({frameNo:i+1,registrationNo:String(4001+i),name:"test"+i,registrationPeriod:"100期"}));
const starts = Array.from({length:6},(_,i)=>({frameNo:i+1,course:i+1,startTiming:i===0?"F.01":i===1?"L.02":".00"}));
const rows = starts.map(r=>({...r,exhibitionTime:"6.70",tilt:"0"}));
const venue = (i=1)=>({venueCode:String(i).padStart(2,"0"),date,venueName:"venue"+i,session:["morning","day","night","midnight"][i%4],eventStatus:"normal",source:"official:owpc-html",races:Array.from({length:12},(_,j)=>({raceNo:j+1,deadlineTime:["11:30","12:00","12:05","12:30","12:31","13:00","13:01","", "14:00","15:00","21:00","23:50"][j],racers:structuredClone(racers),result:{status:"pending"}}))});
test("all 24 venue codes and mixed sessions; strict cutoff, unknown, completed",()=>{
 for(let i=1;i<=24;i++){
   const v=venue(i);
   const p=planBoatDelta(v,{date,now:at,isComplete:r=>r.raceNo===1});
   assert.deepEqual(p.completed,[1]);assert.deepEqual(p.results,[2]);
   assert.deepEqual(p.before,[3,4]);assert.deepEqual(p.odds,[3,4]);
   assert.deepEqual(p.unknown,[8]);assert.ok(p.cards.includes(8));assert.ok(!p.cards.includes(7));
 }
 assert.ok(Number.isNaN(deadlineEpoch(date,"24:00")));
 assert.ok(!isDeltaBeforeCutoff(date,"12:00",date+"T12:00:00+09:00"));
 assert.throws(()=>planBoatDelta(venue(),{date,now:new Date("2026-12-14T00:00:00+09:00")}),/DELTA_HOLD/);
 const midnight=planBoatDelta(venue(4),{date,now:new Date(date+"T23:40:00+09:00")});
 assert.deepEqual(midnight.before,[12]);
 const cancelled=venue();cancelled.eventStatus="cancelled";
 assert.deepEqual(planBoatDelta(cancelled,{date,now:at}).before,[]);
});
test("F/L/zero and partial snapshot protection; racer identity; odds timestamp/coverage",()=>{
 const old={exhibitions:rows,startExhibition:starts,exhibitionCoverage:{updatedAt:date+"T11:50:00+09:00"}};
 const next={exhibitions:rows,startExhibition:starts,fetchedAt:date+"T11:59:00+09:00"};
 assert.ok(canReplaceDeltaBefore(old,next));
 assert.ok(!canReplaceDeltaBefore(old,{...next,startExhibition:starts.slice(1)}));
 assert.ok(!canReplaceDeltaBefore(old,{...next,exhibitions:rows.slice(1)}));
 assert.ok(!canReplaceDeltaBefore(old,{...next,fetchedAt:date+"T11:40:00+09:00"}));
 assert.equal(mergeDeltaRacers(racers,racers.map(({registrationPeriod,...r})=>r))[0].registrationPeriod,"100期");
 assert.equal(mergeDeltaRacers(racers,racers.map(({registrationPeriod,...r},i)=>i===0?{...r,registrationNo:"4999"}:r))[0].registrationPeriod,undefined);
 const odds={trifectaAll:[{combination:"1-2-3",odds:"3.0"}],updatedAt:date+"T11:55:00+09:00"};
 assert.ok(canReplaceDeltaOdds(odds,odds,date+"T11:56:00+09:00",deadlineEpoch(date,"12:00")));
 assert.ok(!canReplaceDeltaOdds(odds,{...odds,trifectaAll:[]},date+"T11:56:00+09:00",deadlineEpoch(date,"12:00")));
});
test("integrated venue routing: actual request targets, pre/result separation, no loss on failure",async()=>{
 const v=venue();v.races[2].exhibitions=rows;v.races[2].startExhibition=starts;
 const prior=structuredClone(v), calls=[];
 const request={
  cards:async(_,ns)=>{calls.push(["cards",ns]);return[];},
  before:async(_,n)=>{calls.push(["before",n]);return null;},
  odds:async(_,n)=>{calls.push(["odds",n]);return null;},
  list:async()=>{calls.push(["list"]);return [{raceNo:3,result:{status:"confirmed",finishOrder:["1","2","3"]}}];},
  result:async(_,n)=>{calls.push(["result",n]);return null;},
 };
 const result=await refreshDeadlineDeltaVenue(v,prior,{date,now:()=>at,request});
 assert.deepEqual(calls.filter(c=>c[0]==="before").map(c=>c[1]),[3,4]);
 assert.deepEqual(calls.filter(c=>c[0]==="odds").map(c=>c[1]),[3,4]);
 assert.deepEqual(calls.filter(c=>c[0]==="result").map(c=>c[1]),[1,2]);
 assert.deepEqual(result.venue.races,prior.races);assert.deepEqual(v,prior);
});
test("response crossing cutoff never replaces valid pre-race snapshot",async()=>{
 const v=venue();v.races[2].exhibitions=rows;v.races[2].startExhibition=starts;
 let now=at;
 const req={cards:async()=>[],before:async(_,n)=>{now=new Date(date+"T12:05:01+09:00");return {raceNo:n,exhibitions:[],startExhibition:[],fetchedAt:now.toISOString()};},odds:async()=>null,list:async()=>[],result:async()=>null};
 const out=await refreshDeadlineDeltaVenue(v,v,{date,now:()=>now,request:req,targetRaceNumbers:[3]});
 assert.deepEqual(out.venue.races[2],v.races[2]);assert.equal(out.stats.odds,0);
});
test("successful pre-race observation and valid result update remain disjoint",async()=>{
 const v=venue(); const prior=structuredClone(v);
 const fetchedAt=date+"T12:00:00+09:00";
 const weather={weather:"晴",windSpeed:"0",weatherKind:"race-beforeinfo",weatherDate:date,requestedRaceNo:3,referenceRaceNo:3,fetchedAt};
 const calls=[];
 const request={
  cards:async()=>[],
  before:async(_,n)=>{calls.push(["before",n]);return {raceNo:n,exhibitions:rows,startExhibition:starts,fetchedAt,source:"official:owpc-html+beforeinfo",sourceUrl:"https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=3&jcd=01&hd=20261213",weatherActual:weather};},
  odds:async(_,n)=>({raceNo:n,oddsPreview:{trifectaAll:[{combination:"1-2-3",odds:"3.0"}],updatedAt:fetchedAt}}),
  list:async()=>{calls.push(["list"]);return [];},
  result:async(_,n)=>({status:"confirmed",finishOrder:["1","2","3"],source:"official:owpc-html+raceresult",fetchedAt}),
 };
 const pre=await refreshDeadlineDeltaVenue(v,prior,{date,now:()=>at,request,phase:"pre",targetRaceNumbers:[1,3]});
 assert.equal(pre.stats.lists,0);assert.deepEqual(pre.venue.races[2].startExhibition,starts);
 assert.equal(pre.venue.races[2].weatherActual.windSpeed,"0");
 assert.equal(pre.venue.races[2].oddsPreview.fetchedAt,fetchedAt);
 assert.equal(pre.venue.races[2].result.status,"pending");assert.deepEqual(pre.venue.races[0],prior.races[0]);
 const after=await refreshDeadlineDeltaVenue(v,pre.venue,{date,now:()=>at,request,phase:"results",targetRaceNumbers:[1,3]});
 assert.equal(after.stats.before,0);assert.equal(after.stats.cards,0);assert.equal(after.venue.races[0].result.status,"confirmed");
 assert.deepEqual(after.venue.races[2],pre.venue.races[2]);assert.deepEqual(v,prior);
});

test("explicit delta orchestrator never invokes extras, EX or upcoming schedule",async()=>{
 const calls=[];
 await update({mode:"delta",targetDate:date,outputDir:"isolated"},async args=>calls.push(args));
 assert.equal(calls.length,1);assert.ok(calls[0].includes("delta"));assert.ok(calls[0].includes("isolated"));
 assert.equal(parseUpdateBoatDataOptions(["--mode","delta"],{}).mode,"delta");
 assert.equal(parseUpdateOptionsFromArgv(["--mode","delta"],{}).mode,"delta");
});
test("read-only actual committed daily JSON audit at its recorded capture time",()=>{
 const feed=JSON.parse(readFileSync(new URL("../public/data/boatrace/today-race-details.generated.json",import.meta.url),"utf8"));
 const now=new Date(feed.generatedAt);
 assert.ok(feed.venues.length>0);
 const totals={venues:feed.venues.length,races:0,cards:0,before:0,odds:0,results:0,completed:0,unknown:0,cancelled:0};
 for(const v of feed.venues){
   const p=planBoatDelta(v,{date:feed.date,now,isComplete:r=>shouldSkipRaceUpdate(r,"results")});
   totals.races+=v.races.length;
   for(const k of ["cards","before","odds","results","completed","unknown","cancelled"]) totals[k]+=p[k].length;
   for(const n of p.completed) for(const k of ["cards","before","odds","results"]) assert.ok(!p[k].includes(n));
   for(const n of p.before) assert.ok(!p.results.includes(n) && deadlineEpoch(feed.date,v.races.find(r=>r.raceNo===n).deadlineTime)>now.getTime());
   for(const n of p.results) assert.ok(deadlineEpoch(feed.date,v.races.find(r=>r.raceNo===n).deadlineTime)<=now.getTime());
 }
 console.log("[delta-real-snapshot]",feed.date,feed.generatedAt,JSON.stringify(totals));
});

test("Q1 odds provenance, missing source, cutoff and atomic fallback",()=>{
 const rows=[];
 for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)for(let c=1;c<=6;c++)if(new Set([a,b,c]).size===3)rows.push({combination:[a,b,c].join("-"),odds:String(rows.length+1),popularity:undefined});
 const evidence={source:"official:owpc-html+odds3t",sourceUrl:"https://www.boatrace.jp/owpc/pc/race/odds3t?rno=1&jcd=21&hd=20261214",updatedAt:"2026-12-14T10:00:00+09:00",fetchedAt:"2026-12-14T10:01:00+09:00",deadlineAt:"2026-12-14T10:10:00+09:00",updatedAtKind:"official-display",closing:false,timeKind:"pre-cutoff"};
 assert.equal(inspectTrifectaOdds(rows).status,"complete");
 assert.equal(inspectTrifectaOdds([...rows,rows[0]]).duplicate,1);
 assert.equal(inspectTrifectaOdds([{combination:"1-1-2",odds:"3.0"}]).invalidCombination,1);
 assert.equal(inspectTrifectaOdds([{combination:"1-2-3",odds:"0"}]).invalidValue,1);
 assert.equal(inspectTrifectaOdds([{combination:"1-2-3",odds:"欠場"}]).unavailable,1);
 assert.equal(classifyOddsEvidence(evidence),"pre-cutoff");
 assert.equal(classifyOddsEvidence({...evidence,fetchedAt:evidence.deadlineAt}),"unknown");
 assert.equal(classifyOddsEvidence({...evidence,closing:true}),"cutoff");
 const prior={trifectaAll:rows,trifectaEvidence:evidence,updatedAt:evidence.updatedAt};
 const mixed=mergeOddsIntoRace(prior,{exactaAll:[{combination:"1-2",odds:"7.0"}],quinellaAll:[{combination:"1-2",odds:"3.0"}],updatedAt:evidence.deadlineAt},evidence.deadlineAt);
 assert.equal(mixed.updatedAt,evidence.updatedAt);
 assert.deepEqual(mixed.trifectaEvidence,evidence);
 assert.deepEqual(mixed.trifectaAll,rows);
 const finalEvidence={...evidence,closing:true,timeKind:"cutoff",updatedAt:evidence.deadlineAt,fetchedAt:"2026-12-14T10:12:00+09:00"};
 const finalRows=rows.map(r=>({...r,odds:"999.9"}));
 const closed=mergeOddsIntoRace(prior,{trifectaAll:finalRows,trifectaEvidence:finalEvidence,updatedAt:finalEvidence.updatedAt},finalEvidence.fetchedAt);
 assert.deepEqual(closed.trifectaAll,finalRows);
 assert.deepEqual(closed.preCutoffTrifecta.rows,rows);
 assert.deepEqual(closed.preCutoffTrifecta.evidence,evidence);
 assert.equal(mergeOddsIntoRace({},null,evidence.fetchedAt).updatedAt,null);
});
test("Q1 synthetic official-style rowspan table maps all 120 combinations independently",()=>{
 const expected=new Map();
 const groups=Array.from({length:6},(_,i)=>i+1);
 let html='<div class="tab4_refreshText">10:00</div><div class="title7"><span class="title7_mainLabel">3連単オッズ</span></div><div class="table1"><table><thead><tr>'+groups.map(a=>'<th>'+a+'</th>').join("")+'</tr></thead><tbody>';
 for(let b=0;b<5;b++)for(let c=0;c<4;c++){
  html+="<tr>";
  for(const a of groups){
   const second=groups.filter(x=>x!==a)[b];
   const third=groups.filter(x=>x!==a&&x!==second)[c];
   const key=[a,second,third].join("-");
   const value=String(a*100+second*10+third)+".0";
   expected.set(key,value);
   html+=(c===0?'<td rowspan="4">'+second+'</td>':"")+'<td>'+third+'</td><td>'+value+'</td>';
  }
  html+="</tr>";
 }
 html+="</tbody></table></div>";
 const parsed=parseOddsPage(html,{date:"2026-12-14",deadlineTime:"10:10",betType:"3連単"});
 assert.equal(parsed.items.length,120);
 assert.deepEqual(new Map(parsed.items.map(x=>[x.combination,x.odds])),expected);
 assert.equal(parsed.updatedAtKind,"official-display");
 const cutoff=parseOddsPage(html.replace('<div class="tab4_refreshText">10:00</div>','<div class="tab4_time">締切時オッズ</div>'),{date:"2026-12-14",deadlineTime:"10:10",betType:"3連単"});
 assert.equal(cutoff.updatedAtKind,"deadline-derived");
 assert.equal(cutoff.closing,true);
});
