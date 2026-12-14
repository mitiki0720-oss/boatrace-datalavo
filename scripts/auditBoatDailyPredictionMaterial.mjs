import fs from "node:fs";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import ts from "typescript";
const load=(p,deps={})=>{
 const module={exports:{}};
 new Function("exports","module","require",ts.transpileModule(fs.readFileSync(p,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(module.exports,module,id=>{if(id in deps)return deps[id];throw Error("Unexpected dependency "+id);});
 return module.exports;
};
const {buildBoatPredictionMaterial:build,resolvePredictionExhibitions:resolve,resolveBoatPredictionWeatherReference:weather,buildBoatRegistrationPeriodMap:periodMap,resolveBoatRegistrationPeriod:period}=load("src/lib/boatPredictionMaterial.ts",{
 "./boatPredictionGptCopy":load("src/lib/boatPredictionGptCopy.ts"),
 "./boatExhibitionParticipation":load("src/lib/boatExhibitionParticipation.ts"),
 "./boatVenueFeatures":{buildBoatVenueFeatureFullMaterial:()=>"",buildBoatVenueUserInsightMaterial:()=>""},
});
const read=name=>JSON.parse(fs.readFileSync("public/data/boatrace/"+name,"utf8"));
const feed=read("today-race-details.generated.json"), extra=read("venue-extras.generated.json");
const summary={date:feed.date,venues:0,races:0,rosterRows:0,periodRows:0,allSixTimes:0,allSixST:0,allSixCourses:0,all120Odds:0,reconciledSTOrCourseRows:0,unresolvedStartConflictRows:0,unsignedTodaRows:0,weatherBeforeCutoff:0,weatherUnavailable:0,compactChars:0,fullChars:0};
const venues=[];
const fields=["name","registrationNo","branch","age","class","fCount","lCount","averageStart","winRate","secondRate","thirdRate","localWinRate","localSecondRate","localThirdRate","motorNo","motorSecondRate","motorThirdRate","boatMotorNo","boatSecondRate","boatThirdRate","comment"];
const present=v=>v!==null&&v!==undefined&&!/^(?:|[-－—ー]+|未取得|未公開|確認中|未設定|不明|N\/A)$/iu.test(String(v).trim());
const coverage=Object.fromEntries(fields.map(k=>[k,0]));
const displayFields=["exhibitionTime","startTiming","course","tilt","oneLapTime","turnTime","straightTime"];
const exhibitionCoverage=Object.fromEntries(displayFields.map(k=>[k,0]));
const sizes=["today.generated.json","today-race-details.generated.json","venue-extras.generated.json"].map(name=>{
 const bytes=fs.readFileSync("public/data/boatrace/"+name),parsed=JSON.parse(bytes);
 const min=Buffer.from(JSON.stringify(parsed));
 assert.deepEqual(JSON.parse(min.toString("utf8")),parsed,"minification must preserve every JSON value");
 return {name,date:parsed.date,bytes:bytes.length,minifiedBytes:min.length,gzipBytes:gzipSync(bytes).length,minifiedGzipBytes:gzipSync(min).length,sha256:createHash("sha256").update(bytes).digest("hex")};
});
assert.ok(sizes.every(s=>s.date===feed.date),"mixed daily feeds");
for(const venue of feed.venues??[]){
 const vExtra=extra.date===feed.date?(extra.venues??[]).find(v=>String(v.venueCode)===String(venue.venueCode)):undefined;
 const v={venue:venue.venueName,races:0,stComplete:0,courseComplete:0,reconciledRows:0,unresolvedConflictRows:0,unsignedTodaRows:0,weatherUsable:0};
 summary.venues++;
 for(const race of venue.races??[]){
  const rExtra=vExtra?.races?.find(r=>Number(r.raceNo)===Number(race.raceNo));
  const args={venue,race,venueExtra:vExtra,raceExtra:rExtra,includeVenueContext:false};
  const material=build(args), full=build({...args,compact:false});
  assert.ok(!/【EX会場共有情報|【EX参照情報】|【KURARI BOAT EX|【EXレース分析】|【Monthly 過去参考】|\[B2\. MY ANALYSIS LOG|■ 2連単|■ 2連複/u.test(material),"Unexpected legacy or non-trifecta section");
  assert.ok(material.includes("レース番号: "+race.raceNo+"R"));
  const rows=resolve(race,rExtra), racers=race.racers??[], periods=periodMap(vExtra,rExtra);
  for(const row of rows){
   const note=row.startExhibitionNote??"";
   if(note.includes("公式共通実測を採用")){summary.reconciledSTOrCourseRows++;v.reconciledRows++;}
   if(note.includes("不一致")||note.includes("コース重複")){summary.unresolvedStartConflictRows++;v.unresolvedConflictRows++;}
   if(note.includes("符号未確認")){summary.unsignedTodaRows++;v.unsignedTodaRows++;}
  }
  const uniqueCourses=new Set(rows.map(r=>r.course).filter(Boolean));
  assert.equal(rows.filter(r=>r.course).length,uniqueCourses.size,"Duplicate course escaped");
  summary.races++;v.races++;summary.rosterRows+=racers.length;
  summary.periodRows+=racers.filter(r=>period(r,periods).period).length;
  for(const racer of racers)for(const field of fields)if(present(racer[field]))coverage[field]++;
  for(const row of rows)for(const field of displayFields)if(present(row[field]))exhibitionCoverage[field]++;
  if(rows.filter(r=>Number(r.exhibitionTime)>0).length===6)summary.allSixTimes++;
  if(rows.filter(r=>r.startTiming).length===6){summary.allSixST++;v.stComplete++;}
  if(uniqueCourses.size===6){summary.allSixCourses++;v.courseComplete++;}
  if(material.includes("取得状況: 3連単 120/120件"))summary.all120Odds++;
  const w=weather(args);
  if(w.status.startsWith("締切前取得")){summary.weatherBeforeCutoff++;v.weatherUsable++;}
  else{summary.weatherUnavailable++;assert.equal(w.weather,"未取得");}
  summary.compactChars+=material.length;summary.fullChars+=full.length;
 }
 venues.push(v);
}
console.log("[daily prediction audit] "+JSON.stringify({summary,venues,reductionPct:summary.fullChars?Math.round((1-summary.compactChars/summary.fullChars)*100):null}));
if(summary.allSixST<summary.allSixTimes||summary.weatherUnavailable>0||summary.periodRows<summary.rosterRows)console.warn("::warning::Daily prediction data coverage incomplete; unverified fields must remain unavailable, not fabricated.");

console.log("[prediction basic coverage] "+JSON.stringify({date:feed.date,rosterDenominator:summary.rosterRows,commonRacerFields:coverage,exhibitionDenominator:summary.races*6,resolvedExhibitionFields:exhibitionCoverage,scope:"presence not cutoff proof; common fields only; zero values retained"}));
console.log("[daily JSON capacity audit] "+JSON.stringify({date:feed.date,files:sizes,totalBytes:sizes.reduce((a,s)=>a+s.bytes,0),minifiedBytes:sizes.reduce((a,s)=>a+s.minifiedBytes,0),duplicateTodayFiles:sizes[0].sha256===sizes[1].sha256,scope:"gzip simulation; no files rewritten"}));
