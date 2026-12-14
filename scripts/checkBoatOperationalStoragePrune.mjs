import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const repoRoot = process.cwd();
const tempDir = path.join(repoRoot, "node_modules", ".cache", `boat-operational-prune-check-${process.pid}`);
const originalConsoleInfo = console.info;
const originalConsoleWarn = console.warn;

console.info = () => {};
console.warn = () => {};

function transpileTsModule(relativePath) {
	const sourcePath = path.join(repoRoot, relativePath);
	const outputPath = path.join(tempDir, path.basename(relativePath).replace(/\.ts$/, ".mjs"));
	const source = fs.readFileSync(sourcePath, "utf8");
	const transpiled = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.ESNext,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}).outputText.replace(/from "(\.\/[^"]+)"/g, 'from "$1.mjs"');

	fs.mkdirSync(path.dirname(outputPath), { recursive: true });
	fs.writeFileSync(outputPath, transpiled);
	return outputPath;
}

async function importTsModules(relativePaths, entryPath) {
	for (const relativePath of relativePaths) {
		transpileTsModule(relativePath);
	}
	return import(`file://${transpileTsModule(entryPath).replace(/\\/g, "/")}`);
}

const modules = [
	path.join("src", "lib", "assetPath.ts"),
	path.join("src", "lib", "boatBetParser.ts"),
	path.join("src", "lib", "boatPredictionParser.ts"),
	path.join("src", "lib", "boatReviewArchive.ts"),
	path.join("src", "lib", "boatOperationDate.ts"),

	path.join("src", "lib", "boatPredictionMonthlyReviewContext.ts"),
	path.join("src", "lib", "boatPredictionStorage.ts"),
	path.join("src", "lib", "boatPracticeResultStorage.ts"),
	path.join("src", "lib", "boatJohnsonPredictionStorage.ts"),
	path.join("src", "lib", "boatOperationalStoragePrune.ts"),
];
const operationDate = await importTsModules(modules, path.join("src", "lib", "boatOperationDate.ts"));
const pruneModule = await importTsModules(modules, path.join("src", "lib", "boatOperationalStoragePrune.ts"));
const predictionStorage = await importTsModules(modules, path.join("src", "lib", "boatPredictionStorage.ts"));
const practiceStorage = await importTsModules(modules, path.join("src", "lib", "boatPracticeResultStorage.ts"));
const johnsonStorage = await importTsModules(modules, path.join("src", "lib", "boatJohnsonPredictionStorage.ts"));

const {
	BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY,
	pruneBoatOperationalLocalStorage,
	pruneBoatOperationalStorageOnce,
	pruneBoatRecordMapByOperationalDate,
	shouldRunBoatOperationalPrune,
} = pruneModule;
const { getBoatOperationDate } = operationDate;
const { BOAT_PREDICTION_STORAGE_KEY } = predictionStorage;
const { BOAT_PRACTICE_RESULT_STORAGE_KEY } = practiceStorage;
const { BOAT_JOHNSON_PREDICTION_STORAGE_KEY } = johnsonStorage;

class MockLocalStorage {
	constructor() {
		this.map = new Map();
		this.failKeys = new Set();
	}

	get length() {
		return this.map.size;
	}

	key(index) {
		return Array.from(this.map.keys())[index] ?? null;
	}

	getItem(key) {
		return this.map.has(String(key)) ? this.map.get(String(key)) : null;
	}

	setItem(key, value) {
		if (this.failKeys.has(String(key))) {
			throw new DOMException("quota", "QuotaExceededError");
		}
		this.map.set(String(key), String(value));
	}

	removeItem(key) {
		this.map.delete(String(key));
	}

	clear() {
		this.map.clear();
	}
}

const storage = new MockLocalStorage();
globalThis.window = { localStorage: storage };

const setJson = (key, value) => storage.setItem(key, JSON.stringify(value));
const getJson = (key) => JSON.parse(storage.getItem(key) || "{}");

const mikuni2Text = [
	"\u3010\u8cb7\u3044\u76ee\ud83d\udcdd\u3011",
	"\u8cb7\u3044\u76ee\uff0810\u70b9\uff09",
	"3\u9023\u5358\uff08\u539a\u30812\u70b9\uff09\uff1a1/02",
	"01\u30001-3-2",
	"02\u30001-3-6",
	"03\u30001-3-4",
	"04\u30001-2-3",
	"05\u30001-2-6",
	"06\u30001-6-3",
	"07\u30003-1-2",
	"08\u30003-1-6",
	"09\u30003-2-1",
	"10\u30003-6-1",
].join("\n");
const mikuni5Text = [
	"\u3010\u8cb7\u3044\u76ee\ud83d\udcdd\u3011",
	"\u8cb7\u3044\u76ee\uff0810\u70b9\uff09",
	"3\u9023\u5358",
	"01\u30002-1-5",
	"02\u30002-5-1",
	"03\u30002-5-4",
	"04\u30002-5-3",
	"05\u30002-4-5",
	"06\u30005-2-4",
	"07\u30005-2-3",
	"08\u30005-4-2",
	"09\u30004-5-2",
	"10\u30003-2-5",
].join("\n");

const predictionRecord = (key, date, text = mikuni2Text) => ({
	raceKey: key,
	raceId: key,
	venueName: "\u4e09\u56fd",
	date,
	raceNo: key.includes("05") ? 5 : 2,
	predictionText: text,
	rawPredictionText: text,
	tickets: [],
	parsedBets: [],
	savedAt: `${date || "2026-06-05"}T00:00:00.000Z`,
});
const practiceRecord = (key, date) => ({
	raceKey: key,
	venueName: "\u4e09\u56fd",
	date,
	raceNo: 2,
	actualFinishOrderText: "1-2-3",
	investmentAmount: 1000,
	payoutAmount: 0,
	profitLoss: -1000,
	roi: 0,
	practiceMemo: "",
	savedAt: `${date || "2026-06-05"}T00:00:00.000Z`,
});
const johnsonRecord = (key, date) => ({
	raceKey: key,
	venueName: "\u4e09\u56fd",
	date,
	raceNo: 2,
	predictionText: "johnson",
	savedAt: `${date || "2026-06-05"}T00:00:00.000Z`,
});

assert.equal(getBoatOperationDate(new Date("2026-06-04T14:59:00.000Z")), "2026-06-04", "23:59 JST should use current calendar date");
assert.equal(getBoatOperationDate(new Date("2026-06-04T15:00:00.000Z")), "2026-06-04", "00:00 JST keeps prior operational day");
assert.equal(getBoatOperationDate(new Date("2026-06-04T16:59:59.000Z")), "2026-06-04", "01:59 JST keeps prior operational day");
assert.equal(getBoatOperationDate(new Date("2026-06-04T17:00:00.000Z")), "2026-06-05", "02:00 JST switches active day");


const pureWarnings = [];
const pureRecords = { old: {date:"2026-06-03"}, previous: {date:"2026-06-04"}, current: {date:"2026-06-05"}, future: {date:"2026-06-06"}, invalid: {date:""} };
const purePruned = pruneBoatRecordMapByOperationalDate(pureRecords,{activeDate:"2026-06-05",previousDate:"2026-06-04",archiveVerifiedDates:["2026-06-03"],label:"fixture",warnings:pureWarnings});
assert.deepEqual(Object.keys(purePruned.records).sort(),["current","future","invalid"]);
assert.equal(purePruned.removedCount,2);
assert.ok(pureWarnings.some(w=>w.includes("HOLD")));
function seedOperationalStorage() {
	storage.clear();
	setJson(BOAT_PREDICTION_STORAGE_KEY, {
		old: predictionRecord("old", "2026-06-03"),
		previous2: predictionRecord("previous2", "2026-06-04", mikuni2Text),
		current5: predictionRecord("current5", "2026-06-05", mikuni5Text),
		future: predictionRecord("future", "2026-06-06"),
		invalid: predictionRecord("invalid", ""),
	});
	setJson(BOAT_PRACTICE_RESULT_STORAGE_KEY, {
		old: practiceRecord("old-practice", "2026-06-03"),
		previous: practiceRecord("previous-practice", "2026-06-04"),
		current: practiceRecord("current-practice", "2026-06-05"),
		future: practiceRecord("future-practice", "2026-06-06"),
		invalid: practiceRecord("invalid-practice", ""),
	});
	setJson(BOAT_JOHNSON_PREDICTION_STORAGE_KEY, {
		old: johnsonRecord("old-johnson", "2026-06-03"),
		previous: johnsonRecord("previous-johnson", "2026-06-04"),
		current: johnsonRecord("current-johnson", "2026-06-05"),
		future: johnsonRecord("future-johnson", "2026-06-06"),
		invalid: johnsonRecord("invalid-johnson", ""),
	});
	storage.setItem("kurari-boat-data-labo-hit-notifications", JSON.stringify({ unknown: true }));
	storage.setItem("kurari-boat-data-labo-hit-notified-keys", JSON.stringify(["2026-06-03:hit"]));
}


seedOperationalStorage();
storage.setItem(BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY,"2026-06-04");

const keys = [BOAT_PREDICTION_STORAGE_KEY, BOAT_PRACTICE_RESULT_STORAGE_KEY, BOAT_JOHNSON_PREDICTION_STORAGE_KEY];
const before = Object.fromEntries(keys.map(k=>[k,getJson(k)]));
const result=await pruneBoatOperationalStorageOnce({activeDate:"2026-06-05",previousDate:"2026-06-04",archiveVerifiedDates:[],reason:"02:00 JST"});
assert.deepEqual(result.result.removed,{prediction:2,practice:2,johnson:2});
for(const key of keys) {
 const expected=Object.fromEntries(Object.entries(before[key]).filter(([,r])=>!["2026-06-03","2026-06-04"].includes(r.date)));
 assert.deepEqual(getJson(key),expected,"all surviving raw fields unchanged");
}
assert.equal(storage.getItem(BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY),"2026-06-05");
const after=[...storage.map.entries()];
for(const reason of ["mount","focus","visibilitychange","pageshow","reload"]) {
 const again=await pruneBoatOperationalStorageOnce({activeDate:"2026-06-05",reason});
 assert.equal(again.skipped,true);
 assert.deepEqual([...storage.map.entries()],after);
}
storage.setItem(BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY,"2026-06-04");
const bad=storage.getItem(BOAT_PREDICTION_STORAGE_KEY);
storage.setItem(BOAT_PREDICTION_STORAGE_KEY,"{invalid");
const corrupt=await pruneBoatOperationalStorageOnce({activeDate:"2026-06-05"});
assert.equal(corrupt.result.prediction.ok,false);
assert.ok(corrupt.result.warnings.length);
assert.equal(storage.getItem(BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY),"2026-06-04");
assert.equal(storage.getItem(BOAT_PREDICTION_STORAGE_KEY),"{invalid");
storage.setItem(BOAT_PREDICTION_STORAGE_KEY,bad);
for (const [key,mod,read,save] of [
 [BOAT_PREDICTION_STORAGE_KEY,predictionStorage,"loadBoatPredictionRecords","saveBoatPredictionRecords"],
 [BOAT_PRACTICE_RESULT_STORAGE_KEY,practiceStorage,"loadBoatPracticeResultRecords","saveBoatPracticeResultRecords"],
 [BOAT_JOHNSON_PREDICTION_STORAGE_KEY,johnsonStorage,"loadBoatJohnsonPredictionRecords","saveBoatJohnsonPredictionRecords"],
]) {
 const prior=storage.getItem(key);
 const result=mod[save]({});
 assert.equal(result.ok,false,"omitted originals blocked");
 assert.equal(storage.getItem(key),prior);
 const records=mod[read]();
 storage.setItem(key,JSON.stringify(records));
 const exact=storage.getItem(key);
 storage.failKeys.add(key);
 // Prediction edits use an explicit race key in production. Legacy rows can
 // legitimately reparse and generate new parsedAt values during bulk comparison.
 // Exercise quota failure on the supported explicit-save path, not the bulk HOLD.
 const failed=key===BOAT_PREDICTION_STORAGE_KEY
  ? mod[save](records,Object.keys(records)[0])
  : mod[save](records);
 assert.equal(failed.ok,false);
 assert.equal(failed.reason,"quota-exceeded");
 assert.equal(storage.getItem(key),exact);
 storage.failKeys.clear();
}
storage.clear();
const many=Object.fromEntries(Array.from({length:201},(_,i)=>["p"+i,practiceRecord("p"+i,"2026-06-05")]));
assert.equal(practiceStorage.saveBoatPracticeResultRecords(many).ok,true);
assert.equal(Object.keys(getJson(BOAT_PRACTICE_RESULT_STORAGE_KEY)).length,201,"no automatic 200/120 row trim");
console.log("[S7] prior days expired, surviving raw fields exact, invalid raw HOLD, quota preservation, 201 practice rows");
originalConsoleInfo("[check:boat-operational-storage-prune] passed");
console.info = originalConsoleInfo;
console.warn = originalConsoleWarn;
