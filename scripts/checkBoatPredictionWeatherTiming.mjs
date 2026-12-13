import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const read = (path) => fs.readFileSync(path,"utf8");
const load = (path, deps = {}) => {
 const module = {exports:{}};
 const code = ts.transpileModule(read(path), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 new Function("exports","module","require",code)(module.exports,module,id=>{if(id in deps)return deps[id];throw Error("Unexpected dependency "+id);});
 return module.exports;
};
const {resolveBoatPredictionWeatherReference:resolve,buildBoatPredictionMaterial:build} = load("src/lib/boatPredictionMaterial.ts",{
 "./boatPredictionGptCopy":load("src/lib/boatPredictionGptCopy.ts"),
 "./boatExhibitionParticipation":load("src/lib/boatExhibitionParticipation.ts"),
 "./boatVenueFeatures":{buildBoatVenueFeatureFullMaterial:()=>"",buildBoatVenueUserInsightMaterial:()=>""},
});
const date="2026-12-13";
const sample={weather:"晴",windSpeed:"0",waveHeight:"0",weatherKind:"race-beforeinfo",weatherDate:date,requestedRaceNo:3,referenceRaceNo:3,fetchedAt:date+"T10:59:59+09:00",weatherDisplayLabel:"3R時点",source:"official:owpc-html+beforeinfo"};
const input=(weatherActual,venueWeather,raceExtra)=>({race:{raceNo:3,deadlineTime:"11:00",weatherActual},venue:{date,venueName:"fixture",weatherActual:venueWeather,races:[]},raceExtra});
let w=resolve(input(sample));
assert.equal(w.status,"締切前取得・対象R時点");
assert.equal(w.windSpeed,"0m");
assert.equal(w.waveHeight,"0cm");
assert.equal(w.observedAt,"未取得");
assert.equal(w.fetchedAt,sample.fetchedAt);
assert.equal(resolve(input({...sample,fetchedAt:date+"T11:00:00+09:00"})).weather,"未取得");
assert.equal(resolve(input({...sample,fetchedAt:undefined,updatedAt:sample.fetchedAt})).weather,"未取得");
assert.equal(resolve(input({...sample,weatherKind:"result"})).status,"未取得");
assert.equal(resolve(input({...sample,sourceUrl:"https://example.test/raceresult"})).status,"未取得");
assert.equal(resolve(input({...sample,referenceRaceNo:4})).status,"未取得");
assert.equal(resolve(input({...sample,weatherDate:"2026-12-12"})).status,"未取得");
assert.equal(resolve(input({...sample,referenceRaceNo:2})).status,"締切前取得・別R参考");
assert.equal(resolve(input(sample,{...sample,weather:"雨",weatherKind:"venue-reference"})).weather,"晴");
assert.equal(resolve(input({...sample,fetchedAt:date+"T12:00:00+09:00"},undefined,{weatherCondition:sample})).weather,"晴");
const clock = {...sample,referenceRaceNo:undefined,weatherDisplayLabel:"水面気象情報 10:50現在",observedAt:date+"T10:50:00+09:00"};
assert.equal(resolve(input(clock)).status,"締切前取得・時刻表示参考");
assert.equal(resolve(input({...clock,observedAt:date+"T11:01:00+09:00"})).weather,"未取得");
const legacy=input({weather:"LEAK",windSpeed:"99",updatedAt:date+"T00:07:20+09:00"});
assert.equal(resolve(legacy).weather,"未取得");
const material=build({...legacy,includeVenueContext:false});
assert.ok(!material.includes("LEAK"));
assert.ok(material.includes("観測時刻（公式明示のみ）: 未取得"));
console.log("PASS: weather scope, acquisition time, no result/future/legacy leakage, zero preserved");
