import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const repoRoot = process.cwd();
const tempDir = path.join(repoRoot, "node_modules", ".cache", `boat-midnight-cutover-check-${process.pid}`);

function writeModule(relativePath) {
	const outputPath = path.join(tempDir, path.basename(relativePath).replace(/\.ts$/, ".mjs"));
	fs.mkdirSync(path.dirname(outputPath), { recursive: true });

	if (relativePath.endsWith(path.join("src", "lib", "assetPath.ts"))) {
		fs.writeFileSync(outputPath, "export function withBasePath(path) { return '/' + String(path || '').replace(/^\\/+/, ''); }\n");
		return outputPath;
	}

	const source = fs.readFileSync(path.join(repoRoot, relativePath), "utf8");
	const transpiled = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.ESNext,
			target: ts.ScriptTarget.ES2022,
			jsx: ts.JsxEmit.ReactJSX,
		},
	}).outputText.replace(/from "(\.\/[^"]+)"/g, 'from "$1.mjs"');

	fs.writeFileSync(outputPath, transpiled);
	return outputPath;
}

async function importTsModules(relativePaths, entryPath) {
	for (const relativePath of relativePaths) {
		writeModule(relativePath);
	}
	return import(`file://${writeModule(entryPath).replace(/\\/g, "/")}`);
}

const operationDate = await importTsModules([
	path.join("src", "lib", "boatOperationDate.ts"),
], path.join("src", "lib", "boatOperationDate.ts"));

const boatDataFeed = await importTsModules([
	path.join("src", "lib", "assetPath.ts"),
	path.join("src", "lib", "boatOperationDate.ts"),
	path.join("src", "lib", "boatDataFeed.ts"),
], path.join("src", "lib", "boatDataFeed.ts"));

const venueExtrasFeed = await importTsModules([
	path.join("src", "lib", "assetPath.ts"),
	path.join("src", "lib", "boatOperationDate.ts"),
	path.join("src", "lib", "boatVenueExtrasFeed.ts"),
], path.join("src", "lib", "boatVenueExtrasFeed.ts"));

const pruneModule = await importTsModules([
	path.join("src", "lib", "boatBetParser.ts"),
	path.join("src", "lib", "boatPredictionParser.ts"),

	path.join("src", "lib", "boatPredictionMonthlyReviewContext.ts"),
	path.join("src", "lib", "boatReviewArchive.ts"),
	path.join("src", "lib", "boatOperationDate.ts"),
	path.join("src", "lib", "boatPredictionStorage.ts"),
	path.join("src", "lib", "boatPracticeResultStorage.ts"),
	path.join("src", "lib", "boatJohnsonPredictionStorage.ts"),
	path.join("src", "lib", "boatOperationalStoragePrune.ts"),
], path.join("src", "lib", "boatOperationalStoragePrune.ts"));

const { getBoatOperationDate, shiftBoatOperationDate } = operationDate;
const { BOAT_TODAY_WAITING_MESSAGE_LINES, createBoatTodayWaitingFeed, isBoatTodayFeedForActiveDate } = boatDataFeed;
const { isBoatVenueExtrasFeedForActiveDate } = venueExtrasFeed;
const { pruneBoatRecordMapByOperationalDate } = pruneModule;

assert.equal(getBoatOperationDate(new Date("2026-06-04T14:59:00.000Z")), "2026-06-04", "23:59 JST should keep same-day active races");
assert.equal(getBoatOperationDate(new Date("2026-06-04T15:00:00.000Z")), "2026-06-04", "00:00 JST keeps prior operational day");
assert.equal(getBoatOperationDate(new Date("2026-06-04T16:59:59.000Z")), "2026-06-04", "01:59 JST keeps prior operational day");
assert.equal(getBoatOperationDate(new Date("2026-06-04T17:00:00.000Z")), "2026-06-05", "02:00 JST switches active day");
assert.equal(getBoatOperationDate(new Date("2026-11-22T14:59:00.000Z")), "2026-11-22", "the November 22 Review remains current until JST midnight");
assert.equal(getBoatOperationDate(new Date("2026-11-22T15:00:00.000Z")), "2026-11-22", "Review retains prior date until 02:00 JST");
assert.equal(getBoatOperationDate(new Date("2026-11-22T17:00:00.000Z")), "2026-11-23", "Review switches at 02:00 JST");

const previousDayFeed = { date: "2026-06-04", generatedAt: "2026-06-04T23:58:00+09:00", venues: [{ id: "old", venueName: "old", date: "2026-06-04", races: [] }] };
const currentDayFeed = { date: "2026-06-05", generatedAt: "2026-06-05T00:06:00+09:00", venues: [{ id: "new", venueName: "new", date: "2026-06-05", races: [] }] };
assert.equal(isBoatTodayFeedForActiveDate(previousDayFeed, "2026-06-04"), true, "23:59 JST with same-day feed should be visible");
assert.equal(isBoatTodayFeedForActiveDate(previousDayFeed, "2026-06-05"), false, "00:00 JST with previous-day feed should be stale and hidden");
assert.equal(isBoatTodayFeedForActiveDate(currentDayFeed, "2026-06-05"), true, "00:00 JST with current-day feed should be visible");

assert.equal(isBoatVenueExtrasFeedForActiveDate({ date: "2026-06-04", venues: [] }, "2026-06-05"), false, "venue extras should reject stale previous-day data");
assert.equal(isBoatVenueExtrasFeedForActiveDate({ date: "2026-06-05", venues: [] }, "2026-06-05"), true, "venue extras should allow current-day data");

const waitingFeed = createBoatTodayWaitingFeed("2026-06-05");
assert.deepEqual(waitingFeed.venues, [], "waiting feed should hide race and venue cards");
assert.deepEqual([...BOAT_TODAY_WAITING_MESSAGE_LINES], [
	"本日のレースデータを取得中です",
	"日付切替後の最新開催情報を反映しています。",
	"少し時間を置いて再読み込みしてください。",
], "waiting message should match the requested copy");

const previousDate = shiftBoatOperationDate("2026-06-05", -1);
const pruned = pruneBoatRecordMapByOperationalDate({
	old: { date: "2026-06-03" },
	previous: { date: previousDate },
	current: { date: "2026-06-05" },
}, {
	activeDate: "2026-06-05",
	previousDate,
	archiveVerifiedDates: ["2026-06-03"],
	label: "cutover",
});
assert.deepEqual(Object.keys(pruned.records).sort(), ["current"], "localStorage prune should keep only the current operational date");
assert.equal(pruned.removedCount, 2, "localStorage prune should remove all non-current records");

const browserWarnings = [];
const browserPruned = pruneBoatRecordMapByOperationalDate({
	current: { date: "2026-06-06" },
	previous: { date: "2026-06-05" },
	archivedOld: { date: "2026-06-04" },
	unarchivedOld: { date: "2026-06-03" },
}, {
	activeDate: "2026-06-06",
	previousDate: "2026-06-05",
	archiveVerifiedDates: ["2026-06-04"],
	label: "browser",
	warnings: browserWarnings,
});
assert.deepEqual(Object.keys(browserPruned.records).sort(), ["current"], "browser prune should remove previous, old, future, and invalid records");
assert.equal(browserPruned.removedCount, 3, "browser prune should remove every non-current record");
assert.equal(browserWarnings.length, 0, "today-only browser prune should not retain archive exceptions");
const rolloverHookSource = fs.readFileSync(path.join(repoRoot, "src", "hooks", "useBoatOperationalStorageRollover.ts"), "utf8");
const appSource = fs.readFileSync(path.join(repoRoot, "src", "App.tsx"), "utf8");
assert.match(appSource, /useBoatOperationalStorageRollover\(\)/, "the app must run the local-storage rollover hook");
assert.match(rolloverHookSource, /runPrune\("mount"\)/, "local records must be pruned when the app opens");
assert.match(rolloverHookSource, /addEventListener\("focus"/, "local records must be checked again when the app regains focus");
assert.match(rolloverHookSource, /addEventListener\("visibilitychange"/, "local records must be checked again when the app becomes visible");

const rolloverSource = fs.readFileSync(path.join(repoRoot, "scripts", "runBoatDailyRollover.mjs"), "utf8");
assert.match(rolloverSource, /archive verification failed/);
assert.match(rolloverSource, /preserve review records/);
assert.match(rolloverSource, /skip old record prune/);
assert.match(rolloverSource, /continue active feed refresh/);
assert.match(rolloverSource, /preserve review index/);
assert.ok(!rolloverSource.includes("throw new Error(`archive verification failed before pruning"), "archive verification failure should not stop active feed refresh");
assert.ok(rolloverSource.indexOf("continue active feed refresh") < rolloverSource.indexOf("await refreshActiveFeeds"), "archive failure should continue into active feed refresh");
assert.ok(rolloverSource.includes("filterJohnsonRecordsForVerifiedArchive"), "Johnson generated records should use archive-verified prune logic");

const reviewSource = fs.readFileSync(path.join(repoRoot, "src", "pages", "ReviewPage.tsx"), "utf8");
assert.match(reviewSource, /useState\(\(\) => getBoatOperationDate\(\)\)/, "Review must initially select the current JST operational date");
assert.match(reviewSource, /buildLiveBoatReviewVenueGroups/, "today's Review must retain live result display");
assert.match(reviewSource, /todayFeed\?\.date === operationalToday \? todayFeed : null/, "previous-day official feed must not become today's result");
assert.match(reviewSource, /getBoatReviewArchiveItemsByDate\(archiveIndex, operationalToday\)/, "only today's stored review files may be loaded");
assert.ok(reviewSource.includes('file.startsWith(`${operationalToday}/`)'), "today's archive index must not point the copy/TXT path at an older date");
assert.match(reviewSource, /filter\(\(group\) => group\.date === operationalToday\)/, "displayed groups must be restricted to today");
assert.match(reviewSource, /pruneBoatOperationalStorageOnce\(/, "Review must prune old browser records on the JST date change");
assert.ok(reviewSource.includes("getNextBoatOperationCutover()"), "a long-open tab must schedule a check at 02:00 JST");
assert.equal(operationDate.getNextBoatOperationCutover(new Date("2026-12-31T16:59:59Z")), Date.parse("2026-12-31T17:00:00Z"));
assert.match(appSource, /<CurrentPage key=\{operationDate\}/);
for (const eventName of ["pageshow", "focus", "visibilitychange"]) {
	assert.ok(reviewSource.includes(`addEventListener("${eventName}"`), `Review must recheck the date on ${eventName}`);
}
assert.equal((reviewSource.match(/selectedGroup\?\.date !== operationalToday/g) ?? []).length, 2, "copy and TXT download must reject stale-day content");
assert.match(reviewSource, /本日のレースデータを取得中です/, "a missing new-day feed must show a waiting state");
const pastReviewPaths = [
	["archive dates in the selector", /\.\.\.archiveDates/],
	["past-date archive mode", /selectedDate < operationalToday \? "archive"/],
	["past-date selection state", /selectedDate|setSelectedDate|selectableDates/],
	["yesterday button", /onClick=\{\(\) => selectDate\(operationalYesterday\)\}/],
	["date selection dropdown", /<select value=\{selectedDate\}/],
].filter(([, pattern]) => pattern.test(reviewSource)).map(([label]) => label);
assert.deepEqual(pastReviewPaths, [], "Review must not offer or render previous-day records; server archive files remain separate");

const racesSource = fs.readFileSync(path.join(repoRoot, "src", "pages", "RacesPage.tsx"), "utf8");
const predictionSource = fs.readFileSync(path.join(repoRoot, "src", "pages", "PredictionPage.tsx"), "utf8");
const dashboardSource = fs.readFileSync(path.join(repoRoot, "src", "pages", "DashboardPage.tsx"), "utf8");
for (const source of [racesSource, predictionSource, dashboardSource]) {
	assert.match(source, /createBoatTodayWaitingFeed/);
	assert.match(source, /BOAT_TODAY_WAITING_MESSAGE_LINES/);
}

// Concurrent canonical reads, waiting/stale rejection and legacy failure fallback.
const originalFetch = globalThis.fetch;
try {
	const calls = [];
	let payload = currentDayFeed;
	let failPrimary = false;
	globalThis.fetch = async url => {
		calls.push(String(url));
		if (failPrimary && String(url).includes("today-race-details.generated.json")) return {ok:false};
		return {ok:true,json:async()=>payload};
	};
	const options = {activeDate:"2026-06-05"};
	await Promise.all([boatDataFeed.loadBoatTodayFeed(options),boatDataFeed.loadBoatTodayRaceDetailsFeed(options)]);
	assert.equal(calls.length,1,"simultaneous callers share canonical request");
	assert.match(calls[0],/today-race-details\.generated\.json/);
	payload=waitingFeed;calls.length=0;
	assert.equal((await boatDataFeed.loadBoatTodayFeed(options)).source,"waiting-for-active-date-feed");
	assert.equal(calls.length,1,"valid empty waiting feed must not download its twin");
	payload=previousDayFeed;calls.length=0;
	assert.equal(await boatDataFeed.loadBoatTodayFeed(options),null);
	assert.equal(calls.length,1,"stale day must not trigger a twin request");
	payload=currentDayFeed;failPrimary=true;calls.length=0;
	assert.equal((await boatDataFeed.loadBoatTodayFeed(options)).date,options.activeDate);
	assert.equal(calls.length,2);assert.match(calls[1],/today\.generated\.json/);
} finally {globalThis.fetch=originalFetch;}
const originalExtraFetch=globalThis.fetch;
try {
 const urls=[];
 globalThis.fetch=async url=>{urls.push(String(url));return {ok:true,json:async()=>({date:"2026-06-05",venues:[]})};};
 const [current,stale]=await Promise.all([venueExtrasFeed.loadBoatVenueExtrasFeed({activeDate:"2026-06-05"}),venueExtrasFeed.loadBoatVenueExtrasFeed({activeDate:"2026-06-04"})]);
 assert.equal(urls.length,1,"concurrent extras reads share request");
 assert.equal(current.date,"2026-06-05");assert.equal(stale,null);
}finally{globalThis.fetch=originalExtraFetch;}
console.log("[check:boat-midnight-cutover] passed");
