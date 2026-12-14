import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { load as cheerioLoad } from "cheerio";
import { readPastCourseCell, preservePredictionHistory } from "./updateBoatVenueExtras.mjs";
const $=cheerioLoad('<table><tr><td><img alt="3コース"></td><td><img alt="2" title="4"></td><td><img src="mystery6.png"></td><td>１</td></tr></table>');
const cells=$("td").toArray();
assert.deepEqual(cells.map(c=>readPastCourseCell($,c)),["3","","","1"]);
const read=p=>fs.readFileSync(p,"utf8");
const load=(path,deps={})=>{
 const module={exports:{}};
 const js=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 new Function("exports","module","require",js)(module.exports,module,id=>{if(id in deps)return deps[id];throw Error(id);});
 return module.exports;
};
const {buildBoatPredictionMaterial:build}=load("src/lib/boatPredictionMaterial.ts",{
 "./boatPredictionGptCopy":load("src/lib/boatPredictionGptCopy.ts"),"./boatExhibitionParticipation":load("src/lib/boatExhibitionParticipation.ts"),
 "./boatVenueFeatures":{buildBoatVenueFeatureFullMaterial:()=>"",buildBoatVenueUserInsightMaterial:()=>""}
});
const date="2026-12-14",raceNo=3,deadlineTime="16:12";
const racers=Array.from({length:6},(_,i)=>({frameNo:i+1,name:"test-"+(i+1),registrationNo:String(4001+i),class:"A1"}));
const race={raceNo,deadlineTime,racers,exhibitions:[]};
const venue={id:"wakamatsu",venueCode:"20",venueName:"若松",date,races:[race]};
const ev=kind=>({date:"20261214",raceNo,fetchedAt:date+"T15:01:00+09:00",sourceUrl:"https://www.wmb.jp/modules/yosou/group-syussou.php?day=20261214&race=3&if=1&kind="+kind});
const base=r=>({frameNo:r.frameNo,registerNo:r.registrationNo,playerName:r.name,source:"wmb.jp"});
const frame=racers.map(r=>({...base(r),historyEvidence:ev(5),courseHistory:["1","","3"],finishHistory:["1","転","3"],startTimingHistory:[".13","F.02",""],frameWinRate:"7.00",frameAverageStart:".15",frameStartOrder:"2.3"}));
const recent=racers.map(r=>({...base(r),historyEvidence:ev(3),histories:[{venueName:"唐津",grade:"一般",dateRange:"26/11/26～26/11/30",results:"5336転"},{venueName:"若松",dateRange:"26/12/13～26/12/14",results:"66666666"},{venueName:"不明",dateRange:"11/01～11/03",results:"55555555"}]}));
const course=racers.map(r=>({...base(r),historyEvidence:ev(2),courseRows:Array.from({length:6},(_,i)=>({courseNo:i+1,entryCount:String(20+i),averageStart:".18",firstCount:"0",secondCount:"4",thirdCount:"3",unsafe:"LEAK_COURSE"}))}));
const raceExtra={raceNo,wakamatsuFramePast10:frame,wakamatsuNationalRecent3:recent,wakamatsuCourseStats:course,wakamatsuSeriesResults:[{comment:"LEAK_CURRENT_SERIES"}]};
const out=build({venue,race,raceExtra,includeVenueContext:false});
assert.equal(out.split("コース: 進入回数").length-1,36);
assert.equal(out.split("過去10走（公式掲載順）").length-1,6);
assert.equal(out.split("26/11/26～26/11/30 / 着順 5336転").length-1,6);
assert.ok(out.includes("ST F.02 / 着 転"));
assert.ok(out.includes("1着回数 0"));
for(const token of ["LEAK_","66666666","55555555"])assert.ok(!out.includes(token),token);
const later=frame.map(row=>({...row,historyEvidence:{...row.historyEvidence,fetchedAt:date+"T16:13:00+09:00"},finishHistory:["6","6","6","6","6","6","6","6","6","6"]}));
const common={date,venues:[venue]},old={date,venues:[{venueCode:"20",races:[raceExtra]}]},latest={date,venues:[{venueCode:"20",races:[{...raceExtra,wakamatsuFramePast10:later}]}]};
preservePredictionHistory(latest,old,common);
const restored=latest.venues[0].races[0];
assert.deepEqual(restored.predictionHistorySnapshots.wakamatsuFramePast10,frame);
assert.deepEqual(restored.wakamatsuFramePast10,later);
const replay=build({venue,race,raceExtra:restored,includeVenueContext:false});
assert.ok(replay.includes("ST F.02 / 着 転"));
const held=build({venue,race,raceExtra:{...raceExtra,wakamatsuFramePast10:later},includeVenueContext:false});
assert.ok(!held.includes("ST F.02 / 着 転"));
assert.ok(held.includes("締切前証跡未確認・予想利用保留"));
const wrong=frame.map(r=>({...r,registerNo:"9999"}));
const wrongOut=build({venue,race,raceExtra:{...raceExtra,wakamatsuFramePast10:wrong},includeVenueContext:false});
assert.ok(!wrongOut.includes("ST F.02 / 着 転"));
const fukuoka={...venue,venueCode:"22",venueName:"福岡"};
const unavailable=build({venue:fukuoka,race,raceExtra:{},includeVenueContext:false});
for(const label of ["福岡全国直近3節","福岡当地直近3節","福岡コース別成績"])assert.ok(unavailable.includes(label));
console.log("[Q1-D PASS] image-label safety, 36 course rows, 6x10 positions, dated histories, source identity, cutoff retention, missing Fukuoka routes");

import {parseCommonRacerHistory,createCommonHistoryCollector,commonHistoryEvidenceValid} from "./boatCommonRacerHistory.mjs";
const profile='<dl><dt>登録番号</dt><dd>4001</dd></dl>';
const recentHtml=profile+'<table><thead><tr><th>開催期間</th><th>ボートレース場</th><th>グレード</th></tr></thead><tbody>'+
 '<tr><td>2026/11/29～2026/12/05</td><td><img alt="下関"></td><td class="is-ippan"></td><td></td><td>タイトル</td><td>２６１ ３４１ [１]</td></tr>'+
 '<tr><td>2026/12/13～2026/12/14</td><td><img alt="福岡"></td><td></td><td></td><td></td><td>666666</td></tr></tbody></table>';
const courseHtml=profile+["コース別進入率","コース別3連対率","コース別平均スタートタイミング","コース別スタート順"].map((name,j)=>'<table><thead><tr><th>'+name+'</th></tr></thead><tbody>'+Array.from({length:6},(_,i)=>'<tr><td>'+(i+1)+'</td><td>'+["12.5%","0%",".13","2.40"][j]+'</td></tr>').join("")+'</tbody></table>').join("");
assert.equal(parseCommonRacerHistory(recentHtml,"back3","4001",date).histories[0].results,"261 341 [1]");
assert.deepEqual(parseCommonRacerHistory(recentHtml,"back3","4001",date).histories[1],{});
assert.equal(parseCommonRacerHistory(recentHtml,"back3","4002",date),null);
assert.equal(parseCommonRacerHistory(courseHtml,"course","4001",date).courseRows[0].thirdPlaceRateTotal,"0%");
assert.equal(parseCommonRacerHistory(courseHtml.replace("コース別スタート順","未知"),"course","4001",date),null);
const at=Date.parse(date+"T15:00:00+09:00"), calls=[];
const collector=createCommonHistoryCollector({date,races:[race],now:()=>at,pause:async()=>{},maxRequests:2,fetchImpl:async url=>{calls.push(url);return {ok:true,url,text:async()=>url.includes("/back3?")?recentHtml:courseHtml};}});
const collected=await collector.collect(race);
assert.equal(calls.length,2);
assert.equal(collected.fukuokaNationalRecent3.length,1);
assert.equal(collected.fukuokaCourseStats.length,1);
assert.equal(commonHistoryEvidenceValid(collected.fukuokaCourseStats[0],"fukuokaCourseStats",date,raceNo,Date.parse(date+"T16:12:00+09:00")),true);
assert.equal(commonHistoryEvidenceValid({...collected.fukuokaCourseStats[0],historyEvidence:{...collected.fukuokaCourseStats[0].historyEvidence,registrationNo:"9999"}},"fukuokaCourseStats",date,raceNo,Date.parse(date+"T16:12:00+09:00")),false);
const commonOut=build({venue:fukuoka,race,raceExtra:collected,includeVenueContext:false});
assert.ok(commonOut.includes("3連対率 0%"));
assert.ok(commonOut.includes("平均S順 2.40"));
assert.ok(commonOut.includes("着順 261 341 [1]"));
assert.ok(!commonOut.includes("666666"));
assert.ok(!commonOut.includes("1着回数 0"));
assert.ok(commonOut.includes("当地専用取得経路未確認"));
const retry=createCommonHistoryCollector({date,races:[race],previousVenue:{races:[{raceNo,...collected}]},now:()=>at,pause:async()=>{},maxRequests:0,fetchImpl:async()=>{throw Error("must not fetch");}});
assert.deepEqual(await retry.collect(race),collected);
const expired=createCommonHistoryCollector({date,races:[race],now:()=>Date.parse(date+"T16:13:00+09:00"),pause:async()=>{},fetchImpl:async()=>{throw Error("must not fetch");}});
assert.deepEqual(await expired.collect(race),{fukuokaNationalRecent3:[],fukuokaCourseStats:[]});
assert.equal(expired.stats().requests,0);
console.log("[Q1-D COMMON PASS] identity, completed-series cutoff, national course metrics, request cap, prior-day scope, same-day cache reuse");

for(const [venueCode,venueName,key,domain,url] of [
 ["02","戸田","todaFramePast10","boatrace-toda.jp","https://www.boatrace-toda.jp/xml/kaisai/20261214/race_table_10race_03.xml"],
 ["06","浜名湖","hamanakoFramePast10","boatrace-hamanako.jp","https://www.boatrace-hamanako.jp/modules/yosou/group-syussou.php?day=20261214&race=3&kind=4&if=1"],
 ["18","徳山","tokuyamaFramePast10","boatrace-tokuyama.jp","https://www.boatrace-tokuyama.jp/modules/yosou/waku10.php?day=20261214&race=3&if=1"]
]){
 const v={...venue,venueCode,venueName},rows=frame.map(r=>({...r,source:domain,historyEvidence:{...r.historyEvidence,sourceUrl:url}}));
 const e={raceNo,[key]:rows},o=build({venue:v,race,raceExtra:e,includeVenueContext:false});
 assert.ok(o.includes("ST F.02 / 着 転"),key);
 const after=rows.map(r=>({...r,historyEvidence:{...r.historyEvidence,fetchedAt:date+"T16:13:00+09:00"}}));
 const latest={date,venues:[{venueCode,races:[{raceNo,[key]:after}]}]};
 preservePredictionHistory(latest,{date,venues:[{venueCode,races:[e]}]},{date,venues:[v]});
 assert.deepEqual(latest.venues[0].races[0].predictionHistorySnapshots[key],rows);
 const wrong=rows.map(r=>({...r,historyEvidence:{...r.historyEvidence,sourceUrl:url.replace("race=3","race=4").replace("race_03.xml","race_04.xml")}}));
 assert.ok(!build({venue:v,race,raceExtra:{raceNo,[key]:wrong},includeVenueContext:false}).includes("ST F.02 / 着 転"));
}
console.log("[Q1-D PROVENANCE PASS] Hamanako and Tokuyama race-bound evidence and cutoff retention");
