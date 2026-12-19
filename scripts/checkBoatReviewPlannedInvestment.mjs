import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// レビューページ数字表示の回帰チェック:
// - 結果待ちでも正式予想の予定投資額が集計される
// - 締切後参考（predictionScope: "reference"）は正式成績・予定投資に混ざらない
// - 同一レースで正式と参考が並ぶ場合は正式が優先される
// - 現在の公開JSON（johnson）と当日フィードで実データ集計が一致する

const root = process.cwd();

function loadTsModule(relativePath, dependencies = {}) {
const source = fs.readFileSync(path.join(root, relativePath), "utf8");
const compiled = ts.transpileModule(source, {
compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText;
const module = { exports: {}};
new Function("exports", "module", "require", compiled)(module.exports, module, (specifier) => {
if (specifier in dependencies) return dependencies[specifier];
throw new Error(`Unexpected checker dependency from ${relativePath}: ${specifier}`);
});
return module.exports;
}

const betParser = loadTsModule("src/lib/boatBetParser.ts");
const settlement = loadTsModule("src/lib/boatResultSettlement.ts", {
"./boatBetParser": betParser,
});
const performance = loadTsModule("src/lib/boatReviewPerformanceMetrics.ts", {
"./boatBetParser": betParser,
"./boatResultSettlement": settlement,
});
const summaryBuilder = loadTsModule("src/lib/boatReviewSummaryBuilder.ts", {
"./boatBetParser": betParser,
"./boatPracticeResultStorage": { isBoatPracticePayoutPending: () => false},
"./boatResultSettlement": settlement,
});

const { buildBoatReviewPagePerformance, buildBoatReviewVenuePerformance} = performance;
const { buildLiveBoatReviewVenueGroups, findBoatReviewPrediction} = summaryBuilder;

const BET_TEXT = `【買い目📝】
買い目（10点）

3連単（厚め2点）01/02
01 1-2-4
02 1-4-2

3連単（本線3点）03-05
03 2-1-4
04 4-1-2
05 1-2-5

3連単（中穴3点）06-08
06 2-4-1
07 4-2-1
08 5-1-2

3連単（大穴2点）09/10
09 5-1-4
10 6-1-2`;

const prediction = (raceNo, extra = {}) => ({
raceKey: `boat-prediction:2026-09-04:10:${raceNo}`,
date: "2026-09-04",
venueCode: "10",
venueName: "三国",
raceNo,
predictionText: BET_TEXT,
predictionScope: "formal",
totalStakeYen: 1000,
savedAt: "2026-09-04T08:00:00+09:00",
...extra,
});
const pendingRace = (raceNo) => ({ raceNo, status: "selling", result: { status: "pending", refunds: []}});
const group = (entries) => ({
key: "2026-09-04:mikuni",
date: "2026-09-04",
venueName: "三国",
venueSlug: "mikuni",
venueCode: "10",
races: entries,
});

// 結果待ち12R: 予想12R・予定投資12,000円、確定実績は0のまま分離される
const pendingMetrics = buildBoatReviewVenuePerformance(group(
Array.from({ length: 12}, (_, index) => ({
raceNo: index + 1,
race: pendingRace(index + 1),
prediction: prediction(index + 1),
})),
));
assert.equal(pendingMetrics.predictionRaceCount, 12);
assert.equal(pendingMetrics.pendingRaceCount, 12);
assert.equal(pendingMetrics.plannedRaceCount, 12);
assert.equal(pendingMetrics.plannedInvestment, 12000);
assert.equal(pendingMetrics.financialRaceCount, 0);
assert.equal(pendingMetrics.investment, 0);
assert.equal(pendingMetrics.roi, null);
assert.ok(pendingMetrics.races.every((race) => race.plannedInvestment === 1000));

// 参考は正式に混ざらない（投資0・tickets空の参考レコード想定）
const mixedMetrics = buildBoatReviewVenuePerformance(group([
{ raceNo: 1, race: pendingRace(1), prediction: prediction(1)},
{ raceNo: 2, race: pendingRace(2), prediction: prediction(2, { predictionScope: "reference", totalStakeYen: 0})},
]));
assert.equal(mixedMetrics.predictionRaceCount, 1);
assert.equal(mixedMetrics.referenceRaceCount, 1);
assert.equal(mixedMetrics.plannedInvestment, 1000);
assert.equal(mixedMetrics.races[1].status, "reference");
assert.equal(mixedMetrics.races[1].hasPrediction, false);

// scope未記録の既存ローカル予想は正式扱い
const legacyMetrics = buildBoatReviewVenuePerformance(group([
{ raceNo: 1, race: pendingRace(1), prediction: prediction(1, { predictionScope: undefined})},
]));
assert.equal(legacyMetrics.predictionRaceCount, 1);
assert.equal(legacyMetrics.plannedInvestment, 1000);

// 同一レースで参考が新しくても正式を優先する
const formal = prediction(1, { updatedAt: "2026-09-04T08:00:00+09:00"});
const reference = prediction(1, {
predictionScope: "reference",
totalStakeYen: 0,
updatedAt: "2026-09-04T12:00:00+09:00",
});
assert.equal(findBoatReviewPrediction({
predictions: [reference, formal],
date: "2026-09-04",
venueName: "三国",
venueCode: "10",
raceNo: 1,
})?.predictionScope, "formal");

// 実データ: 公開JSONと当日フィードの日付が一致する場合は集計が実測と一致する
const feed = JSON.parse(fs.readFileSync(
path.join(root, "public/data/boatrace/today-race-details.generated.json"), "utf8",
).replace(/^﻿/, ""));
const johnson = JSON.parse(fs.readFileSync(
path.join(root, "public/data/boatrace/johnson-predictions.generated.json"), "utf8",
).replace(/^﻿/, ""));
const records = Array.isArray(johnson.records)? johnson.records: [];
const sameDay = records.filter((record) => record.date === feed.date);
let production = { date: feed.date, status: "not-applicable-no-same-day-records"};
if (sameDay.length > 0) {
const formalRecords = sameDay.filter((record) => record.predictionScope!== "reference");
const referenceRecords = sameDay.filter((record) => record.predictionScope === "reference");
const groups = buildLiveBoatReviewVenueGroups({
date: feed.date,
feed,
predictions: records,
practiceResults: [],
});
const page = buildBoatReviewPagePerformance(groups);
assert.equal(page.predictionRaceCount, formalRecords.length, "formal prediction races must match public JSON");
assert.equal(page.referenceRaceCount, referenceRecords.length, "reference races must match public JSON");
assert.equal(
page.plannedInvestment,
formalRecords.reduce((sum, record) => sum + (Number(record.totalStakeYen) || 0), 0),
"planned investment must match declared formal stakes",
);
production = {
date: feed.date,
status: "checked",
venueCount: page.venueCount,
targetRaceCount: page.targetRaceCount,
predictionRaceCount: page.predictionRaceCount,
referenceRaceCount: page.referenceRaceCount,
plannedInvestment: page.plannedInvestment,
pendingRaceCount: page.pendingRaceCount,
officialResultCount: page.officialResultCount,
};
}

console.log(JSON.stringify({
ok: true,
pendingPlanned: { predictionRaceCount: pendingMetrics.predictionRaceCount, plannedInvestment: pendingMetrics.plannedInvestment},
referenceSeparated: true,
legacyFormal: true,
formalPreferredOverReference: true,
production,
}, null, 2));
