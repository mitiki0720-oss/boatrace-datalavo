import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function load(file, dependencies = {}) {
	const compiled = ts.transpileModule(read(file), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText;
	const module = { exports: {} };
	new Function("exports", "module", "require", compiled)(module.exports, module, (name) => {
		if (name in dependencies) return dependencies[name];
		throw new Error("Unexpected test dependency: " + file + " -> " + name);
	});
	return module.exports;
}
const copy = load("src/lib/boatPredictionGptCopy.ts");
const participation = load("src/lib/boatExhibitionParticipation.ts");
const assets = { withBasePath: (value) => value };
const features = load("src/lib/boatVenueFeatures.ts", { "./assetPath": assets });
const material = load("src/lib/boatPredictionMaterial.ts", {
	"./boatPredictionGptCopy": copy,
	"./boatExhibitionParticipation": participation,
	"./boatVenueFeatures": features,
});
const support = load("src/lib/boatPreRacePredictionSupport.ts", { "./boatPredictionMaterial": material });
// Use the production normalizer in both the range builder and extracted page code.
const operationDate = load("src/lib/boatOperationDate.ts");
const dataFeed = load("src/lib/boatDataFeed.ts", {
	"./assetPath": assets,
	"./boatOperationDate": operationDate,
});
const range = load("src/lib/boatPredictionRangeMaterial.ts", {
	"./boatDataFeed": dataFeed,
});
const clipboard = load("src/lib/boatPredictionRangeClipboard.ts");
const parser = load("src/lib/boatBetParser.ts");
const fixture = JSON.parse(read("scripts/fixtures/boatPredictionCopyRangeV3Instruction.json"));
const pageSource = read("src/pages/PredictionPage.tsx");
const marker = "【競艇予想依頼｜COPY RANGE｜ルール v3.0】";
const ranges = [
	{ key: "1r6r", label: "1R〜6R", variable: "bulkGptMaterialSummary1R6RWithTimeLabels", numbers: [1, 2, 3, 4, 5, 6] },
	{ key: "7r12r", label: "7R〜12R", variable: "bulkGptMaterialSummary7R12RWithTimeLabels", numbers: [7, 8, 9, 10, 11, 12] },
];
const venues = ["桐生", "戸田", "江戸川", "平和島", "多摩川", "浜名湖", "蒲郡", "常滑", "津", "三国", "びわこ", "住之江", "尼崎", "鳴門", "丸亀", "児島", "宮島", "徳山", "下関", "若松", "芦屋", "福岡", "唐津", "大村"];
function expressionOf(source, name) {
	const ast = ts.createSourceFile("PredictionPage.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
	let result;
	function visit(node) {
		if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) result = node.initializer;
		ts.forEachChild(node, visit);
	}
	visit(ast);
	assert.ok(result, "Production declaration missing: " + name);
	return { ast, expression: result };
}
function executeExpression(source, name, scope, memo = false) {
	const { ast, expression } = expressionOf(source, name);
	const target = memo ? expression.arguments[0] : expression;
	const compiled = ts.transpileModule("const __value = " + target.getText(ast) + ";", {
		compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
	}).outputText;
	const value = new Function("scope", "with (scope) { " + compiled + "; return __value; }")(scope);
	return memo ? value() : value;
}
function fixtureVenue(name, code, date) {
	return {
		id: "fixture-" + code, venueCode: code, venueName: name, date,
		source: "official:owpc-html", title: "fixture 一般戦",
		races: Array.from({ length: 12 }, (_, i) => ({
			raceNo: i + 1, raceId: date + "-" + code + "-" + (i + 1), status: "scheduled",
			source: "fixture:official-shape", deadlineTime: "12:00",
			racers: Array.from({ length: 6 }, (_, j) => ({
				frameNo: j + 1, name: "fixture-" + code + "-" + (i + 1) + "-" + (j + 1),
				registrationNo: String(5000 + j), grade: "A1", averageSt: "0.17",
				motorNo: String(31 + j), motorSecondRate: "41.25",
				boatNo: String(51 + j), boatSecondRate: "32.15",
			})),
			exhibitions: Array.from({ length: 6 }, (_, j) => ({
				frameNo: j + 1, exhibitionTime: "6.71", startTiming: "0.12", tilt: "-0.5", course: j + 1,
			})),
			oddsPreview: { trifectaTop: [{ combination: "1-2-3", odds: "12.3" }], updatedAt: date + "T10:00:00+09:00" },
		})),
	};
}
export function renderRange({ venue, date, key, selectedRaceNo = 1, exContext = null, feed, venueExtra, monthlyMaterial }, source = pageSource) {
	const spec = ranges.find((r) => r.key === key);
	const scope = {
		...copy, ...range, ...material, ...support,
		normalizeBoatRaceNo: dataFeed.normalizeBoatRaceNo,
		selectedVenue: venue, selectedVenueRaces: venue?.races ?? [],
		selectedRace: venue?.races.find((r) => Number(r.raceNo) === selectedRaceNo),
		activePredictionDate: date, selectedVenueExtra: venueExtra,
		selectedVenueFeatureNote: null, venueFeatureInsights: [],
		todayFeed: feed ?? { date, generatedAt: date + "T10:00:00+09:00", venues: venue ? [venue] : [] },
		venueExtrasFeed: null, gptCopyExContext: exContext,
		monthlyReviewData: null, monthlyReviewLoadState: "unavailable",
		findSelectedRaceExtra: (_extra, race) => venueExtra?.races?.find((r) => Number(r.raceNo) === Number(race.raceNo)),
		buildExhibitionStatusLabel: ({ race }) => ({ level: race.exhibitions?.length ? "ready" : "waiting" }),
		buildPredictionMonthlyReviewMaterial: () => monthlyMaterial ?? "【Monthly 過去参考】\n対象期間: 未取得\n品質: 未参照",
	};
	const summary = executeExpression(source, spec.variable, scope, true);
	// Execute the actual production preset mapping, not a second copy builder.
	const presets = executeExpression(source, "bulkGptMaterialRangePresets", {
		selectedVenue: venue,
		bulkGptMaterialSummary1R6RWithTimeLabels: key === "1r6r" ? summary : { materialText: "unused" },
		bulkGptMaterialSummary7R12RWithTimeLabels: key === "7r12r" ? summary : { materialText: "unused" },
	});
	return { summary, preset: presets.find((p) => p.key === key), spec };
}
export async function captureRange(options, source) {
	const result = renderRange(options, source);
	let text;
	const numbers = await clipboard.copyBoatPredictionRangePreset(result.preset, async (value) => { text = value; });
	assert.equal(text, result.summary.materialText);
	return { ...result, text, numbers: [...numbers] };
}
const expectedInstruction = (date, name, numbers) => fixture.template
	.replaceAll("{date}", date).replaceAll("{venueName}", name)
	.replaceAll("{raceNumbers}", numbers.map((n) => n + "R").join("・"));

for (const [index, name] of venues.entries()) {
	for (const spec of ranges) {
		test(name + " " + spec.label + ": actual preset writes one dynamic v3 prefix and all 36 racers", async () => {
			const date = index % 2 ? "2032-02-29" : "2031-12-31";
			const venue = fixtureVenue(name, String(index + 1).padStart(2, "0"), date);
			const output = await captureRange({ venue, date, key: spec.key, selectedRaceNo: spec.key === "1r6r" ? 12 : 1 });
			assert.ok(output.text.startsWith(expectedInstruction(date, name, spec.numbers) + "\n\n"));
			assert.equal(output.text.split(marker).length - 1, 1);
			assert.equal(output.text.split("【予想出力フォーマット契約 / COPY RANGE】").length - 1, 1);
			assert.ok(!output.text.includes("【GPTへの賭け方指示】"));
			assert.ok(!output.text.includes("1Mal6FMjllTVkYDtkIpJWh78KMSLbr3W5YsFye7hUzIM"));
			assert.deepEqual(output.numbers, spec.numbers);
			assert.equal(output.summary.generatedRaceCount, 6);
			for (const n of spec.numbers) {
				for (const racer of venue.races[n - 1].racers) {
					assert.ok(output.text.includes(racer.name), "Missing racer " + racer.name);
					assert.ok(output.text.includes("- 登録番号: " + racer.registrationNo));
				}
			}
			const opposite = await captureRange({ venue, date, key: spec.key, selectedRaceNo: spec.key === "1r6r" ? 1 : 12 });
			assert.equal(output.text, opposite.text);
			assert.ok(output.text.includes("現行DBの代替にしない"));
			for (const label of ["【EX参照情報】", "【EX会場共有情報", "【KURARI BOAT EX", "Monthly 過去参考", "MY ANALYSIS LOG /", "Venue Selector全文"]) assert.ok(!output.text.includes(label), label);
			assert.ok(output.text.includes("未取得"));
		});
	}
}
for (const spec of ranges) {
	test(spec.label + ": missing-R display and explicit placeholder copy", async () => {
		const date = "2032-02-29", venue = fixtureVenue("三国", "10", date);
		const missing = spec.numbers[2];
		venue.races = venue.races.filter((r) => r.raceNo !== missing);
		const result = renderRange({ venue, date, key: spec.key });
		assert.ok(result.summary.materialText.startsWith(expectedInstruction(date, "三国", spec.numbers)));
		assert.equal(result.summary.generatedRaceCount, 5);
		assert.deepEqual(result.summary.missingRaceLabels, [missing + "R"]);
		assert.ok(result.summary.materialText.includes("ステータス: Rデータ取得待ち"));
		assert.ok(result.summary.materialText.includes("別Rへの置換やfake補完はしません"));
		let wrote = false;
		await clipboard.copyBoatPredictionRangePreset(result.preset, async () => { wrote = true; });
		assert.equal(wrote, true);
	});
}
test("real race material is retained byte-for-byte after the prefix", async () => {
	const date = "2032-02-29", venue = fixtureVenue("戸田", "02", date);
	// Keep the original value and validate every official-evidence-backed combination.
	for (const race of venue.races) {
		const trifectaAll = [];
		for (let a=1;a<=6;a++) for(let b=1;b<=6;b++) for(let c=1;c<=6;c++)
			if (new Set([a,b,c]).size === 3) trifectaAll.push({combination:[a,b,c].join("-"),odds:trifectaAll.length===0?"12.3":String(100+trifectaAll.length)});
		const updatedAt=date+"T10:00:00+09:00";
		race.oddsPreview={trifectaAll,trifectaTop:trifectaAll.slice(0,5),updatedAt,
			trifectaEvidence:{source:"official:owpc-html+odds3t",sourceUrl:"https://www.boatrace.jp/owpc/pc/race/odds3t?rno="+race.raceNo+"&jcd=02&hd="+date.replaceAll("-",""),updatedAt,
				updatedAtKind:"official-display",fetchedAt:date+"T10:01:00+09:00",deadlineAt:date+"T12:00:00+09:00",closing:false,timeKind:"pre-cutoff"}};
	}
	const out = await captureRange({ venue, date, key: "1r6r" });
	for (const race of venue.races.slice(0, 6)) {
		const original = copy.applyBoatPredictionGptCopyTimeLabel(material.buildBoatPredictionMaterial({
			venue, race, includeVenueContext: false,
		}), copy.getBoatPredictionRaceTimeLabel(copy.getBoatPredictionVenueTimeKind(venue, venue.races), race));
		assert.ok(out.text.includes(original));
		assert.ok(original.includes("予想利用可否: 利用可"));
		for (const row of race.oddsPreview.trifectaAll) assert.ok(original.includes("- "+row.combination+" "+row.odds+"倍"),row.combination);
	}
	for (const token of ["41.25", "32.15", "6.71", ".12", "-0.5", "12.3", "source"]) {
		assert.ok(out.text.includes(token), "Missing existing material " + token);
	}
});
test("Q1 Copy Range with unverified legacy odds holds the numbers without removing the raw feed", async () => {
	const date = "2032-02-29", venue = fixtureVenue("戸田", "02", date);
	const before = JSON.stringify(venue);
	for (const spec of ranges) {
		const out = await captureRange({venue,date,key:spec.key});
		assert.ok(out.text.includes("予想利用可否: 保留"));
		assert.ok(!out.text.includes("- 1-2-3 12.3倍"));
		assert.deepEqual(out.numbers,spec.numbers);
	}
	assert.equal(JSON.stringify(venue),before);
});
test("no venue does not invent a target or a prediction request", () => {
	for (const spec of ranges) {
		const out = renderRange({ venue: null, date: "2032-02-29", key: spec.key });
		assert.equal(out.preset, undefined);
		assert.ok(out.summary.materialText.includes("未選択"));
		assert.ok(!out.summary.materialText.includes(marker));
	}
});
test("held/cancelled/unknown output is rejected by existing canonical save validation", () => {
	for (const reason of ["中止", "品質不足", "取得待ち", "判定不能"]) {
		const text = ["【2032-02-29 戸田 1R】", "date: 2032-02-29", "venue: 戸田", "race: 1R",
			"purchasePoints: 保留", "investmentYen: 未確定",
			"【出走表】", reason, "【進入想定】", "未確認", "【展示】", "未取得", "【水面】", "未確認",
			"【展開】", "保留", "【買い目】", "保留（" + reason + "）", "【設計メモ】", "DATA_QUALITY_NOTE: " + reason].join("\n");
		assert.equal(parser.validateBoatPredictionCanonicalSelection(text, { date: "2032-02-29", venueName: "戸田", raceNo: 1 }).valid, false);
		assert.equal(parser.parseBoatPredictionCanonicalBlocks(text)[0].status, "invalid");
		assert.equal(parser.parseBoatBets(text).totalBets, 0);
	}
});
test("cancelled races keep their existing material and get no fabricated tickets", async () => {
	const date = "2032-02-29", venue = fixtureVenue("津", "09", date);
	venue.races[0].status = "cancelled";
	venue.races[0].result = { status: "cancelled", notes: "レース中止" };
	const out = await captureRange({ venue, date, key: "1r6r" });
	assert.ok(out.text.includes("欠落・中止・判定不能Rは保留"));
	assert.ok(out.text.includes("purchasePoints: 保留"));
	assert.ok(out.text.includes(material.buildBoatPredictionMaterial({ venue, race: venue.races[0], includeVenueContext: false })));
});
test("production single-race builder and canonical contract contain no v3 range prefix", () => {
	const date = "2032-02-29", venue = fixtureVenue("戸田", "02", date);
	assert.ok(!material.buildBoatPredictionMaterial({ venue, race: venue.races[0] }).includes(marker));
	assert.ok(!copy.buildBoatPredictionGptOutputFormatContract({ date, venueName: "戸田", raceNumbers: [1] }).includes(marker));
	assert.ok(copy.buildBoatPredictionGptBettingInstruction().includes("3連単10点"));
});

test("valid canonical 10-point output is still accepted by the existing save validator", () => {
	const combos = ["1-2-3","1-2-4","1-3-2","1-3-4","1-4-2","2-1-3","2-3-1","3-1-2","4-1-2","5-1-2"];
	const groups = ["厚め","厚め","本線","本線","本線","中穴","中穴","中穴","大穴","大穴"];
	const text = ["【2032-02-29 戸田 1R】","date: 2032-02-29","venue: 戸田","race: 1R","purchasePoints: 10","investmentYen: 1000",
		"【出走表】",...Array.from({length:6},(_,i)=>(i+1)+"号艇｜fixture｜"+(5000+i)+"｜埼玉｜30｜100期｜A2｜.15｜12・40.0"),
		"【進入想定】","想定進入：未確認","【展示】","事前予想（展示未取得）","【水面】","未取得","【展開】","fixture",
		"【買い目】",...combos.map((combo,i)=>String(i+1).padStart(2,"0")+" | 3連単 | "+combo+" | "+groups[i]),"【設計メモ】","DATA_QUALITY_NOTE: fixture"].join("\n");
	const result = parser.validateBoatPredictionCanonicalSelection(text,{date:"2032-02-29",venueName:"戸田",raceNo:1});
	assert.equal(result.valid,true,result.issues.join("; "));
	assert.equal(parser.parseBoatBets(text).totalBets,10);
	assert.equal(parser.validateBoatPredictionCanonicalSelection(text,{date:"2032-02-29",venueName:"戸田",raceNo:2}).valid,false);
});
