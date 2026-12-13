import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const read = (path) => fs.readFileSync(path, "utf8");
const source = read("src/lib/boatPredictionMaterial.ts");
const compile = (text) => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const load = (text, dependencies = {}) => {
  const module = { exports: {} };
  new Function("exports", "module", "require", compile(text))(module.exports, module, (id) => {
    if (id in dependencies) return dependencies[id];
    throw new Error("Unexpected dependency " + id);
  });
  return module.exports;
};
const copy = load(read("src/lib/boatPredictionGptCopy.ts"));
const participation = load(read("src/lib/boatExhibitionParticipation.ts"));
const { buildBoatPredictionMaterial } = load(source, {
  "./boatPredictionGptCopy": copy,
  "./boatExhibitionParticipation": participation,
  "./boatVenueFeatures": { buildBoatVenueFeatureFullMaterial: () => "", buildBoatVenueUserInsightMaterial: () => "" },
});
const excluded = ["biwakoSeriesResults","biwakoScoreRateGuide","biwakoScoreRanking","biwakoCurrentSeriesCourseStats","biwakoCurrentSeriesWinningMethods","biwakoResultList","tsuSeriesResults","tsuScoreRateGuide","wakamatsuSeriesResults","wakamatsuScoreRateGuide","mikuniScoreRateGuide","fukuokaSeriesResults","fukuokaScoreRateGuide","kojimaSeriesResults","kojimaRecentResults","kojimaScoreRateGuide","tamagawaSeriesResults","tamagawaScoreRateGuide","narutoRacerPerformance","karatsuCurrentSeriesCourseStats","karatsuCurrentSeriesWinningMethods","karatsuScoreRanking","miyajimaScoreRateGuide","miyajimaSectionResults","scoreRanking","amagasakiScoreRateGuide","amagasakiSectionResults","amagasakiResultList","currentSeriesCourseStats","currentSeriesWinningMethods","resultList","demeRanking","highPayoutRanking","amagasakiDemeRanking"];
const racers = Array.from({ length: 6 }, (_, i) => ({frameNo: i + 1, name: "fixture-racer-" + (i+1), registrationNo: String(4001+i), averageStart:"0.15", motorNo:12, motorSecondRate:"40.0"}));
const race = { raceNo: 1, raceId: "fixture", deadlineTime:"10:00", racers, exhibitions: racers.map(r => ({frameNo:r.frameNo, exhibitionTime:"6.70",startTiming:".12",course:r.frameNo})), result:{finishOrder:"LEAK_TARGET",trifectaPayout:"LEAK_PAYOUT"} };
const venue = {venueName:"下関",date:"2026-12-13",races:[race]};
const contaminated = Object.fromEntries(excluded.map(key => [key,[{frameNo:1,comment:"LEAK_"+key,trifecta:"LEAK_TRIFECTA",trifectaPayout:"LEAK_PAYOUT"}]]));
const raceExtra = {...contaminated, sectionResults:[{frameNo:1,finishOrders:["LEAK_SECTION"]}],scoreRateGuide:[{frameNo:1,scoreRate:"LEAK_SCORE"}],motorSummary:[{frameNo:1,motorNo:"12",motorSecondRate:"40.0",recentResults:"LEAK_UNDATED_RECENT",comment:"KEEP_MOTOR_COMMENT"}],shimonosekiRacerCourseStats:[{frameNo:1,firstRate:"KEEP_COURSE",trifectaPayout:"LEAK_PAYOUT"},{unexpectedResult:"LEAK_FALLBACK"}]};
const venueExtra = {...contaminated,motorLotteryAndPrecheck:[{rank:1,precheckTime:"KEEP_PRECHECK"}]};
const material = buildBoatPredictionMaterial({venue,race,venueExtra,raceExtra,includeVenueContext:false});
assert.ok(!material.includes("LEAK_"), "Unsafe result/aggregate data escaped the prediction serializer");
for (const key of ["fixture-racer-6","6.70","KEEP_MOTOR_COMMENT","KEEP_COURSE","KEEP_PRECHECK","時点証拠がないため出力対象外"]) assert.ok(material.includes(key), "Missing retained material: "+key);
assert.ok(raceExtra.resultList[0].comment.includes("LEAK_"), "Original input was modified");
console.log("PASS: prediction result/aggregate isolation, original inputs and official materials retained");
