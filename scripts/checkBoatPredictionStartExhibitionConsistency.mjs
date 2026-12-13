import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const load = (path,deps={}) => {
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 new Function("exports","module","require",code)(module.exports,module,id=>{if(id in deps)return deps[id];throw Error("Unexpected dependency "+id);});
 return module.exports;
};
const {resolvePredictionExhibitions:resolve,buildBoatPredictionMaterial:build,getBoatPredictionExhibitionAvailability:availability,normalizeBoatExhibitionST:st}=load("src/lib/boatPredictionMaterial.ts",{
 "./boatPredictionGptCopy":load("src/lib/boatPredictionGptCopy.ts"),
 "./boatExhibitionParticipation":load("src/lib/boatExhibitionParticipation.ts"),
 "./boatVenueFeatures":{buildBoatVenueFeatureFullMaterial:()=>"",buildBoatVenueUserInsightMaterial:()=>""},
});
assert.equal(st("Ｆ．０１"),"F.01");
assert.equal(st("0.00"),".00");
assert.equal(st("L.02"),"L.02");
assert.equal(st("未取得"),"");
assert.equal(st("F1"),"");
const racers=Array.from({length:6},(_,i)=>({frameNo:i+1,name:"fixture-"+(i+1),registrationNo:String(4101+i),averageStart:"0.16"}));
const race={raceNo:3,racers,exhibitions:racers.map((row,i)=>({frameNo:row.frameNo,exhibitionTime:"6.70",course:String([1,2,4,3,5,6][i]),startTiming:i===0?"F.01":i===1?".00":".12"})),result:{startInfo:[{frameNo:1,startTiming:".99",course:6}]}};
const venue={venueName:"住之江",date:"2026-12-13",races:[race]};
const forecast={officialForecast:{entryCourse:"123456"},startExhibition:racers.map(row=>({frameNo:row.frameNo,course:row.frameNo,startTiming:"",source:"suminoe-official"})),officialBeforeInfo:{startExhibition:[{frameNo:1,course:1,startTiming:"未取得",source:"suminoe-official"}]}};
let rows=resolve(race,forecast);
assert.equal(rows[0].startTiming,"F.01");
assert.equal(rows[1].startTiming,".00");
assert.equal(rows[2].course,"4");
assert.equal(rows[3].course,"3");
assert.equal(availability({race,raceExtra:forecast}).exhibitionTimeFrameCount,6);
const material=build({venue,race,raceExtra:forecast,includeVenueContext:false});
assert.ok(material.includes("展示進入並び: 1-2-4-3-5-6"));
assert.ok(material.includes("展示ST取得: 6/6艇"));
assert.ok(material.includes("展示進入取得: 6/6艇"));
assert.ok(!material.includes("ST .99"));
assert.equal((material.match(/展示進入並び: 1-2-4-3-5-6/g)||[]).length,1);
const partial={raceNo:3,exhibitions:[{frameNo:1,exhibitionTime:"6.70",startTiming:"未取得",course:""}]};
rows=resolve(partial,{officialBeforeInfo:{startExhibition:[{frameNo:1,startTiming:".09",course:2},{frameNo:2,startTiming:"F.02",course:1}]}});
assert.equal(rows[0].startTiming,".09");
assert.equal(rows[0].course,"2");
assert.equal(rows[1].startTiming,"F.02");
assert.equal(availability({race:partial}).status,"partial");
rows=resolve(race,{startExhibition:[{frameNo:1,startTiming:".05",course:2}]});
assert.equal(rows[0].startTiming,"");
assert.equal(rows[0].course,"");
assert.match(rows[0].startExhibitionNote,/不一致/);
rows=resolve({exhibitions:[{frameNo:1,course:"1",startTiming:".10"},{frameNo:2,course:"1",startTiming:".15"},{frameNo:7,course:3,startTiming:".12"}]});
assert.equal(rows.length,2);
assert.ok(rows.every(row=>!row.course));
assert.ok(rows.every(row=>row.startTiming));
assert.ok(build({venue,race:partial,includeVenueContext:false}).includes("展示進入並び: 未確定"));
assert.equal(resolve({raceNo:3},forecast).length,0);
const suminoePartial=resolve({raceNo:3},{...forecast,beforeInfo:[{frameNo:1,exhibitionTime:"6.72",previousStartTiming:".21",previousCourse:2,source:"suminoe-official"}]});
assert.equal(suminoePartial.length,1);
assert.equal(suminoePartial[0].exhibitionTime,"6.72");
assert.equal(suminoePartial[0].startTiming,"");
assert.equal(suminoePartial[0].course,"");
console.log("PASS: measured ST, frame/course separation, forecast exclusion, partial completion, conflict and duplicate detection, consistent material");
