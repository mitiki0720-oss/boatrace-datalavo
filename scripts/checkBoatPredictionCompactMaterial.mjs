import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const load=(path,deps={})=>{
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 new Function("exports","module","require",code)(module.exports,module,id=>{if(id in deps)return deps[id];throw Error("Unexpected dependency "+id);});
 return module.exports;
};
const {buildBoatPredictionMaterial:build}=load("src/lib/boatPredictionMaterial.ts",{
 "./boatPredictionGptCopy":load("src/lib/boatPredictionGptCopy.ts"),
 "./boatExhibitionParticipation":load("src/lib/boatExhibitionParticipation.ts"),
 "./boatVenueFeatures":{buildBoatVenueFeatureFullMaterial:()=>"",buildBoatVenueUserInsightMaterial:()=>""},
});
const racers=Array.from({length:6},(_,i)=>({frameNo:i+1,name:"fixture-"+(i+1),registrationNo:String(4101+i),registrationPeriod:"99期",class:"A2",winRate:"6.15",secondRate:"41.25",localWinRate:"6.10",motorNo:String(10+i),motorSecondRate:"40.25",boatMotorNo:String(30+i),boatSecondRate:"34.15",averageStart:"0.16"}));
const combinations=[];
for(let i=1;i<=6;i++)for(let j=1;j<=6;j++)for(let k=1;k<=6;k++)if(new Set([i,j,k]).size===3)combinations.push({combination:[i,j,k].join("-"),odds:String(10+combinations.length)});
const race={raceNo:3,racers,exhibitions:racers.map(row=>({frameNo:row.frameNo,exhibitionTime:"6.70",course:String(row.frameNo),startTiming:".12",tilt:"-0.5",partsExchange:"KEEP_PART"})),oddsPreview:{trifectaAll:combinations,trifectaTop:combinations.slice(0,5),exactaAll:[{combination:"1-2",odds:"8888"}],quinellaAll:[{combination:"1-2",odds:"9999"}],updatedAt:"2026-12-13T10:50:00+09:00"}};
const venue={venueName:"fixture",date:"2026-12-13",races:[race]};
const raceExtra={officialBeforeInfo:{scoreQuickLook:racers.map(r=>({frameNo:r.frameNo,winRate:r.winRate,secondRate:r.secondRate,localWinRate:r.localWinRate,motorNo:r.motorNo,motorSecondRate:r.motorSecondRate}))},originalExhibition:[{frameNo:1,oneLapTime:"36.72",turnTime:"5.21",straightTime:"7.03"}],motorSummary:[{frameNo:1,motorNo:"10",motorSecondRate:"40.25",previousUser:"KEEP_PREVIOUS",comment:"KEEP_COMMENT"}],motorLotteryAndPrecheck:[{motorNo:"10",precheckTime:"6.60"}]};
const params={venue,race,raceExtra,includeVenueContext:false};
const full=build({...params,compact:false});
const compact=build(params);
for(const marker of ["[A. レース基本情報]","[A2. 最重要 / 欠場・展示不参加確認]","[C. 天気 / 風 / 波]","[D. 出走表 基本データ]","[F. 展示情報]","[G. 進入 / スタート展示]","[H. 04 Odds Board","[I. 予想時点チェック]","KEEP_PART","KEEP_PREVIOUS","KEEP_COMMENT","36.72","5.21","7.03","6.60","取得状況: 3連単 120/120件","時点証拠がないため出力対象外"]) assert.ok(compact.includes(marker),"missing "+marker);
for(const row of racers) assert.ok(compact.includes("- 登録番号: "+row.registrationNo));
for(const row of combinations) assert.equal(compact.split("- "+row.combination+" "+row.odds+"倍").length-1,1,row.combination);
for(const marker of ["■ 2連単","■ 2連複","[E. モーター / ボート評価]","[K. 公式直前情報]","[L. スタート展示]","[J. GPTへの予想依頼メモ]"])assert.ok(!compact.includes(marker),"duplicate "+marker);
assert.ok(compact.length < full.length*.8,"compact fixture should reduce text length at least 20%");
const partial=build({...params,race:{...race,oddsPreview:{trifectaTop:combinations.slice(0,5)}}});
assert.ok(partial.includes("3連単 5/120件（全オッズ由来 0件）"));
assert.ok(partial.includes("補足取得分"));
assert.deepEqual(race.oddsPreview.trifectaAll,combinations);
console.log(JSON.stringify({status:"PASS",fullChars:full.length,compactChars:compact.length,reductionPct:Math.round((1-compact.length/full.length)*100),trifecta:120}));
