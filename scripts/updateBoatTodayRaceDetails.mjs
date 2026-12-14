import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";
import { hasOfficialResultIdentity, preserveTodayRaceDetailsFeed } from "./boatExhibitionSnapshotPreservation.mjs";
import { getJstTimestampParts, normalizeTargetDate, resolveJstTargetDate } from "./boatRaceDate.mjs";
import { resolveOfficialVenueEventStatus } from "./boatVenueEventStatus.mjs";
import { enrichBoatRacerRegistrationPeriods } from "./boatRacerRegistrationPeriod.mjs";
import { planBoatDelta, deadlineEpoch, mergeDeltaRacers, canReplaceDeltaBefore, canReplaceDeltaOdds, isDeltaBeforeCutoff, canReplaceDeltaWeather } from "./boatDeadlineDelta.mjs";
import { createDeltaHttp } from "./boatDeltaHttp.mjs";
import { validatePublicFeeds, PUBLIC_FEEDS } from "./boatTodayPublicationGuard.mjs";

export { resolveOfficialVenueEventStatus } from "./boatVenueEventStatus.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
let outputDirectory = path.join(projectRoot, "public", "data", "boatrace");
let todayOutputPath = path.join(outputDirectory, "today.generated.json");
let outputPath = path.join(outputDirectory, "today-race-details.generated.json");

const OFFICIAL_ORIGIN = "https://www.boatrace.jp";
const ENABLE_REMOTE_FETCH = process.env.BOAT_RACE_ENABLE_REMOTE_FETCH !== "0";
const MAX_DETAILED_RESULTS_PER_VENUE = Number.parseInt(process.env.BOAT_RACE_MAX_DETAILED_RESULTS_PER_VENUE ?? "12", 10);

const OFFICIAL_ENDPOINTS = {
	todayRaceIndex: (dateKey) => `${OFFICIAL_ORIGIN}/owpc/pc/race/index?hd=${dateKey}`,
	venueRaceCard: (venueCode, dateKey, raceNo = 1) => `${OFFICIAL_ORIGIN}/owpc/pc/race/racelist?rno=${raceNo}&jcd=${venueCode}&hd=${dateKey}`,
	venueBeforeInfo: (venueCode, dateKey, raceNo = 1) => `${OFFICIAL_ORIGIN}/owpc/pc/race/beforeinfo?rno=${raceNo}&jcd=${venueCode}&hd=${dateKey}`,
	venueOdds: (venueCode, dateKey, raceNo = 1) => `${OFFICIAL_ORIGIN}/owpc/pc/race/odds3t?rno=${raceNo}&jcd=${venueCode}&hd=${dateKey}`,
	venueOdds2tf: (venueCode, dateKey, raceNo = 1) => `${OFFICIAL_ORIGIN}/owpc/pc/race/odds2tf?rno=${raceNo}&jcd=${venueCode}&hd=${dateKey}`,
	venueResultList: (venueCode, dateKey) => `${OFFICIAL_ORIGIN}/owpc/pc/race/resultlist?jcd=${venueCode}&hd=${dateKey}`,
	venueResult: (venueCode, dateKey, raceNo = 1) => `${OFFICIAL_ORIGIN}/owpc/pc/race/raceresult?rno=${raceNo}&jcd=${venueCode}&hd=${dateKey}`,
};

const WIND_DIRECTION_LABELS = {
	1: "北",
	2: "北北東",
	3: "北東",
	4: "東北東",
	5: "東",
	6: "東南東",
	7: "南東",
	8: "南南東",
	9: "南",
	10: "南南西",
	11: "南西",
	12: "西南西",
	13: "西",
	14: "西北西",
	15: "北西",
	16: "北北西",
	17: "無風",
};

const RACE_NUMBERS = Array.from({ length: 12 }, (_, index) => index + 1);
const UPDATE_MODES = new Set(["initial", "active", "results", "final", "delta"]);
const TARGET_SESSIONS = new Set(["auto", "morning", "summer", "day", "night", "midnight"]);
const FETCH_SECTION_KEYS = ["raceTitles", "resultList", "detailedResults", "odds", "beforeInfo", "venueWeather"];

function createDefaultFetchSections() {
	return {
		raceTitles: true,
		resultList: true,
		detailedResults: true,
		odds: true,
		beforeInfo: true,
		venueWeather: true,
	};
}

function parseCliArgs(argv = process.argv.slice(2)) {
	const parsed = {};

	for (let index = 0; index < argv.length; index += 1) {
		const token = argv[index];
		if (!token.startsWith("--")) {
			continue;
		}

		const trimmed = token.slice(2);
		const separatorIndex = trimmed.indexOf("=");
		const key = separatorIndex >= 0 ? trimmed.slice(0, separatorIndex) : trimmed;
		const value = separatorIndex >= 0 ? trimmed.slice(separatorIndex + 1) : argv[index + 1];

		switch (key) {
			case "mode":
			case "target-session":
			case "targetSession":
			case "target-date":
			case "targetDate":
			case "target-venues":
			case "target-races":
			case "fetch-sections":
			case "skip-sections":
			case "output-dir":
			case "outputDir":
				parsed[key] = value;
				if (separatorIndex < 0) {
					index += 1;
				}
				break;
			default:
				break;
		}
	}

	return parsed;
}

function parseCsvList(value) {
	return String(value ?? "")
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
}

function normalizeMode(value) {
	return UPDATE_MODES.has(value) ? value : "initial";
}

export function normalizeTargetSession(value) {
	return TARGET_SESSIONS.has(value) ? value : "auto";
}

function normalizeTargetRaceNumbers(values) {
	return Array.from(
		new Set(
			values
				.map((value) => Number.parseInt(String(value), 10))
				.filter((value) => Number.isInteger(value) && value >= 1 && value <= 12),
		),
	).sort((left, right) => left - right);
}

function normalizeFetchSections(value) {
	const sections = createDefaultFetchSections();
	if (!value || typeof value !== "object") {
		return sections;
	}

	for (const key of FETCH_SECTION_KEYS) {
		if (typeof value[key] === "boolean") {
			sections[key] = value[key];
		}
	}

	return sections;
}

function parseFetchSectionOptions(includeText, skipText) {
	const includeList = parseCsvList(includeText).filter((key) => FETCH_SECTION_KEYS.includes(key));
	const skipList = parseCsvList(skipText).filter((key) => FETCH_SECTION_KEYS.includes(key));

	if (!includeList.length && !skipList.length) {
		return null;
	}

	const sections = includeList.length
		? Object.fromEntries(FETCH_SECTION_KEYS.map((key) => [key, false]))
		: createDefaultFetchSections();

	for (const key of includeList) {
		sections[key] = true;
	}

	for (const key of skipList) {
		sections[key] = false;
	}

	return sections;
}

function normalizeUpdateOptions(rawOptions = {}) {
	const fetchSections = normalizeFetchSections(rawOptions.fetchSections);
	return {
		mode: normalizeMode(rawOptions.mode),
		targetSession: normalizeTargetSession(rawOptions.targetSession),
		effectiveTargetSession: normalizeTargetSession(rawOptions.effectiveTargetSession ?? rawOptions.targetSession),
		targetDate: resolveJstTargetDate(rawOptions.targetDate),
		targetVenues: Array.from(new Set(parseCsvList(rawOptions.targetVenues).map((item) => item.toLowerCase()))),
		targetRaceNumbers: normalizeTargetRaceNumbers(Array.isArray(rawOptions.targetRaceNumbers) ? rawOptions.targetRaceNumbers : parseCsvList(rawOptions.targetRaceNumbers)),
		fetchSections,
		outputDir: rawOptions.outputDir ? path.resolve(projectRoot, rawOptions.outputDir) : outputDirectory,
	};
}

export function parseUpdateOptionsFromArgv(argv = process.argv.slice(2), env = process.env) {
	const cliArgs = parseCliArgs(argv);
	return normalizeUpdateOptions({
		mode: cliArgs.mode ?? env.BOAT_RACE_MODE,
		targetSession: cliArgs["target-session"] ?? env.BOAT_RACE_TARGET_SESSION,
		targetDate: cliArgs["target-date"] ?? env.BOAT_RACE_TARGET_DATE,
		targetVenues: cliArgs["target-venues"] ?? env.BOAT_RACE_TARGET_VENUES,
		targetRaceNumbers: cliArgs["target-races"] ?? env.BOAT_RACE_TARGET_RACES,
		fetchSections: parseFetchSectionOptions(cliArgs["fetch-sections"] ?? env.BOAT_RACE_FETCH_SECTIONS, cliArgs["skip-sections"] ?? env.BOAT_RACE_SKIP_SECTIONS),
		outputDir: cliArgs["output-dir"] ?? env.BOAT_RACE_OUTPUT_DIR,
	});
}

function setOutputDirectory(nextOutputDirectory) {
	outputDirectory = path.resolve(projectRoot, nextOutputDirectory || outputDirectory);
	todayOutputPath = path.join(outputDirectory, "today.generated.json");
	outputPath = path.join(outputDirectory, "today-race-details.generated.json");
}

function createEmbeddedFallbackFeed({ date, generatedAt }) {
	return {
		version: 1,
		generatedAt,
		date,
		source: "manual-sample",
		venues: [
			{
				id: "kiryu",
				venueCode: "01",
				venueName: "桐生",
				title: "サンプル開催",
				date,
				session: "night",
				status: "scheduled",
				weatherActual: {
					weather: "確認中",
					windDirection: "確認中",
					windSpeed: "確認中",
					waveHeight: "確認中",
					temperature: "確認中",
					waterTemperature: "確認中",
					source: "manual-sample",
					updatedAt: generatedAt,
				},
				races: [],
			},
		],
	};
}

async function readExistingFeed(timestamps) {
	const date = timestamps?.date ?? getJstTimestampParts().date;
	const generatedAt = timestamps?.generatedAt ?? getJstTimestampParts().generatedAt;

	try {
		const raw = await readFile(outputPath, "utf8");
		return JSON.parse(raw);
	} catch {
		return createEmbeddedFallbackFeed({ date, generatedAt });
	}
}

function compactText(value) {
	return String(value ?? "")
		.replace(/&nbsp;/g, " ")
		.replace(/\u00a0/g, " ")
		.replace(/[\t\n\r]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function compactInlineValue(value) {
	return compactText(value).replace(/\s+/g, "");
}

function normalizeMoney(value) {
	const text = compactText(value);

	if (!text || text === "-" || text === "--") {
		return null;
	}

	const normalized = text.replace(/[¥￥]/g, "").replace(/円/g, "").replace(/\s+/g, "");
	return normalized ? `${normalized}円` : null;
}

function parseRaceNo(value) {
	const match = compactText(value).match(/(\d{1,2})\s*R/i);
	return match ? Number.parseInt(match[1], 10) : null;
}

function parseTime(value) {
	const match = compactText(value).match(/(\d{1,2}):(\d{2})/);
	if (!match) {
		return null;
	}

	return `${match[1].padStart(2, "0")}:${match[2]}`;
}

function buildJstTimestamp(date, time) {
	const normalizedTime = parseTime(time);
	return normalizedTime ? `${date}T${normalizedTime}:00+09:00` : null;
}

function timeToMinutes(time) {
	const normalized = parseTime(time);
	if (!normalized) {
		return null;
	}

	const [hours, minutes] = normalized.split(":").map((value) => Number.parseInt(value, 10));
	return hours * 60 + minutes;
}

function isRaceDeadlinePassed(deadlineTime, timestamps) {
const acquiredDate = String(timestamps.generatedAt ?? "").slice(0, 10);
if (/^\d{4}-\d{2}-\d{2}$/.test(acquiredDate) && acquiredDate !== timestamps.date) {
return timestamps.date < acquiredDate;
}
const deadlineMinutes = timeToMinutes(deadlineTime);

if (!Number.isInteger(deadlineMinutes)) {
return false;
}

const nowMinutes = timestamps.hour * 60 + timestamps.minute;
return deadlineMinutes <= nowMinutes;
}

function createPendingRaceResult(notes = "結果未取得") {
return {
status: "pending",
finishOrder: [],
finishers: [],
startInfo: [],
startInfos: [],
kimarite: null,
winningMethod: null,
winningMove: null,
payout3tan: null,
payout2tan: null,
payout3fuku: null,
payout2fuku: null,
payoutWide: null,
payoutWin: null,
payoutPlace: null,
payouts: [],
payoutsFull: [],
refunds: [],
refundText: undefined,
remarks: undefined,
notes,
weatherActual: undefined,
finalizedAt: undefined,
finalOdds: null,
};
}

export function sanitizeRaceResultByTimeline(result, deadlineTime, timestamps) {
if (!result || typeof result !== "object") {
return result ?? null;
}

if (["cancelled", "canceled", "no-race", "invalid"].includes(String(result.status)) &&
	String(result.source ?? "").startsWith("official:owpc-html+") &&
	/中止|不成立|全額返還/.test(String(result.notes ?? result.remarks ?? ""))) {
return result;
}

if (isRaceDeadlinePassed(deadlineTime, timestamps)) {
return result;
}

return createPendingRaceResult("締切前のため結果未確定");
}

function sanitizeResultListRacesForTimeline({ races, raceTitles, fallbackVenue, timestamps }) {
const titleMap = new Map((raceTitles ?? []).map((race) => [race.raceNo, race]));
const fallbackRaceMap = new Map((fallbackVenue?.races ?? []).map((race) => [race.raceNo, race]));

return (races ?? []).map((race) => {
const deadlineTime =
titleMap.get(race.raceNo)?.deadlineTime ??
fallbackRaceMap.get(race.raceNo)?.deadlineTime ??
"";

return {
...race,
result: sanitizeRaceResultByTimeline(race.result, deadlineTime, timestamps),
};
});
}

function venueMatchesTarget(venue, fallbackVenue, targetVenues) {
	if (!targetVenues.length) {
		return true;
	}

	const candidates = [venue?.venueCode, venue?.venueName, fallbackVenue?.venueCode, fallbackVenue?.venueName]
		.filter(Boolean)
		.map((value) => String(value).toLowerCase());

	return targetVenues.some((target) => candidates.includes(target));
}

function resolveActiveTargetSession(targetSession, raceIndex, existingFeed, timestamps) {
	if (targetSession !== "auto") {
		return targetSession;
	}

	const activeVenue = (raceIndex?.venues ?? []).find((venue) => venue?.status === "selling" || venue?.status === "in-progress");
	if (activeVenue?.session && activeVenue.session !== "unknown") {
		return activeVenue.session;
	}

	const sessionSet = new Set(
		[...(raceIndex?.venues ?? []), ...(existingFeed?.venues ?? [])]
			.map((venue) => venue?.session)
			.filter((session) => TARGET_SESSIONS.has(session) && session !== "auto"),
	);

	if (timestamps.hour < 12 && sessionSet.has("morning")) {
		return "morning";
	}

	if (timestamps.hour < 18 && sessionSet.has("day")) {
		return "day";
	}

	if (sessionSet.has("night")) {
		return "night";
	}

	if (sessionSet.has("day")) {
		return "day";
	}

	if (sessionSet.has("morning")) {
		return "morning";
	}

	return "auto";
}

function selectActiveRaceNumbers({ raceTitles, fallbackVenue, timestamps }) {
	const nowMinutes = timestamps.hour * 60 + timestamps.minute;
	const candidateRaces = dedupeByRaceNo([...(raceTitles ?? []), ...((fallbackVenue?.races ?? []).map((race) => ({ raceNo: race.raceNo, deadlineTime: race.deadlineTime })))]);
	const nearRaceNumbers = candidateRaces
		.map((race) => ({ raceNo: race.raceNo, deadlineMinutes: timeToMinutes(race.deadlineTime) }))
		.filter((race) => Number.isInteger(race.deadlineMinutes))
		.filter((race) => race.deadlineMinutes >= nowMinutes - 20 && race.deadlineMinutes <= nowMinutes + 25)
		.map((race) => race.raceNo);

	const nextRace = candidateRaces
		.map((race) => ({ raceNo: race.raceNo, deadlineMinutes: timeToMinutes(race.deadlineTime) }))
		.filter((race) => Number.isInteger(race.deadlineMinutes) && race.deadlineMinutes > nowMinutes)
		.sort((left, right) => left.deadlineMinutes - right.deadlineMinutes)[0]?.raceNo;

	const selected = Array.from(new Set([...nearRaceNumbers, ...(nextRace ? [nextRace] : [])]));
	return selected.length ? selected.sort((left, right) => left - right) : [];
}

function isFinalizedResultStatus(status) {
	return status === "confirmed" || status === "finished";
}

function getResultStartInfos(result) {
	if (Array.isArray(result?.startInfos)) {
		return result.startInfos;
	}

	if (Array.isArray(result?.startInfo)) {
		return result.startInfo;
	}

	return [];
}

function hasResultFinishers(result) {
	return Array.isArray(result?.finishers) && result.finishers.length > 0;
}

function hasResultPayouts(result) {
	return Boolean(
		(Array.isArray(result?.payoutsFull) && result.payoutsFull.length > 0) ||
		(Array.isArray(result?.payouts) && result.payouts.length > 0) ||
		result?.payout3tan ||
		result?.payout2tan ||
		result?.payout3fuku ||
		result?.payout2fuku ||
		(Array.isArray(result?.payoutWide) && result.payoutWide.length > 0) ||
		result?.payoutWin ||
		(Array.isArray(result?.payoutPlace) && result.payoutPlace.length > 0),
	);
}

function hasResultFinalOdds(result) {
	if (!result?.finalOdds || typeof result.finalOdds !== "object") {
		return false;
	}

	return ["trifectaTop", "exactaTop", "quinellaTop", "trifectaAll", "exactaAll", "quinellaAll"].some((key) => {
		const value = result.finalOdds[key];
		return Array.isArray(value) && value.length > 0;
	});
}

function hasResultWeather(result) {
	return hasResolvedWeatherActual(result?.weatherActual);
}

function resultNeedsCompletion(result) {
	if (!result || typeof result !== "object") {
		return true;
	}

	const status = String(result.status ?? "");
	if (!status || status === "pending" || status === "unavailable" || status === "empty") {
		return true;
	}

	if (!isFinalizedResultStatus(status)) {
		return false;
	}

	return !hasResultFinishers(result) || !getResultStartInfos(result).length || !hasResultPayouts(result) || !hasResultWeather(result) || !hasResultFinalOdds(result);
}

function normalizeRaceNo(value) {
	if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12) {
		return value;
	}

	const match = compactText(value).match(/^0*([1-9]|1[0-2])\s*(?:R)?$/iu);
	return match ? Number(match[1]) : null;
}

export function normalizeVenueCode(value) {
	const text = compactText(value);
	if (!text) return "";
	if (/^\d{1,2}$/.test(text)) return text.padStart(2, "0");
	return text;
}

function getDetailResult(detail) {
	if (!detail || typeof detail !== "object") {
		return null;
	}

	return detail.result && typeof detail.result === "object" ? detail.result : detail;
}

function hasResultTop3(result) {
	if (Array.isArray(result?.finishOrder) && result.finishOrder.filter(Boolean).length >= 3) {
		return true;
	}

	if (Array.isArray(result?.resultTop3) && result.resultTop3.filter(Boolean).length >= 3) {
		return true;
	}

	if (typeof result?.resultTop3 === "string" && result.resultTop3.trim()) {
		return true;
	}

	if (Array.isArray(result?.top3) && result.top3.filter(Boolean).length >= 3) {
		return true;
	}

	if (typeof result?.top3 === "string" && result.top3.trim()) {
		return true;
	}

	if (!Array.isArray(result?.finishers)) {
		return false;
	}

	const topRanks = new Set(
		result.finishers
			.map((item) => String(item?.rank ?? item?.arrival ?? item?.order ?? "").trim())
			.filter((rank) => rank === "1" || rank === "2" || rank === "3"),
	);
	return topRanks.size >= 3;
}

function payoutItemIsComplete(item, knownBetType = "") {
	if (!item || typeof item !== "object") {
		return false;
	}

	const betType = String(item.betType ?? item.type ?? knownBetType ?? "");
	const combination = compactInlineValue(item.combination ?? item.numbers ?? item.result ?? item.ticket);
	const payout = compactInlineValue(item.payout ?? item.payoff ?? item.odds ?? item.amount);
	const hasPopularityField = Object.hasOwn(item, "popularity") || Object.hasOwn(item, "popular") || Object.hasOwn(item, "rank");
	const popularityValue = item.popularity ?? item.popular ?? item.rank;
	const hasRequiredPopularity = !hasPopularityField || (popularityValue !== null && popularityValue !== undefined && String(popularityValue).trim() !== "");

	return Boolean(betType && combination && payout && hasRequiredPopularity);
}

function resultPayoutItems(result) {
	const items = [];
	if (Array.isArray(result?.payoutsFull)) {
		items.push(...result.payoutsFull);
	}
	if (Array.isArray(result?.payouts)) {
		items.push(...result.payouts);
	}
	return items;
}

function hasPayoutType(result, labels, fallbackValue = null, fallbackBetType = "") {
	if (payoutItemIsComplete(fallbackValue, fallbackBetType)) {
		return true;
	}

	return resultPayoutItems(result).some((item) => {
		const betType = String(item?.betType ?? item?.type ?? "");
		return labels.some((label) => betType.includes(label)) && payoutItemIsComplete(item);
	});
}

function hasSpecialResultCase(result) {
	const refundItems = Array.isArray(result?.refunds) ? result.refunds : [];
	if (refundItems.length || compactInlineValue(result?.refundText)) {
		return true;
	}

	const joinedText = [
		result?.remarks,
		result?.notes,
		...refundItems,
	]
		.map((item) => compactInlineValue(item))
		.filter(Boolean)
		.join(" ");
	const specialTokens = [
		"\u8fd4\u9084",
		"\u6b20\u5834",
		"\u4e0d\u6210\u7acb",
		"\u4e2d\u6b62",
		"\u5931\u683c",
		"\u59a8\u5bb3",
		"\u30d5\u30e9\u30a4\u30f3\u30b0",
	];

	return specialTokens.some((token) => joinedText.includes(token));
}

export function isRaceResultComplete(detail) {
	const result = getDetailResult(detail);
	if (!result || typeof result !== "object") {
		return false;
	}

	if (hasSpecialResultCase(result)) {
		return false;
	}

	const status = String(result.status ?? "");
	const hasFinalStatus = isFinalizedResultStatus(status);
	const hasTop3 = hasResultTop3(result);
	const hasDecision = Boolean(result.kimarite ?? result.winningMethod ?? result.winningMove ?? result.decidingMove);
	const hasTrifecta = hasPayoutType(result, ["3\u9023\u5358"], result.payout3tan, "3\u9023\u5358");
	const hasExacta = hasPayoutType(result, ["2\u9023\u5358"], result.payout2tan, "2\u9023\u5358");
	const hasQuinella = hasPayoutType(result, ["2\u9023\u8907"], result.payout2fuku, "2\u9023\u8907");
	const hasTrio = hasPayoutType(result, ["3\u9023\u8907"], result.payout3fuku, "3\u9023\u8907");
	const hasWide = hasPayoutType(result, ["\u62e1\u9023\u8907", "\u30ef\u30a4\u30c9"], Array.isArray(result.payoutWide) ? result.payoutWide.find(Boolean) : result.payoutWide, "\u62e1\u9023\u8907");

	return (hasFinalStatus || hasTop3) && hasTop3 && hasDecision && hasTrifecta && hasExacta && hasQuinella && hasTrio && hasWide;
}

export function buildCompletedRaceKey(venueName, raceNo) {
	return `${compactInlineValue(venueName) || "unknown"}#${normalizeRaceNo(raceNo) ?? "?"}`;
}

function hasVerifiedSixBoatStartInfo(result) {
	const starts = getResultStartInfos(result);
	if (starts.length !== 6 || result?.startInfo?.length && result?.startInfos?.length &&
		!isDeepStrictEqual(result.startInfo, result.startInfos)) return false;
	const boats = new Set();
	const courses = new Set();
	for (const [index, item] of starts.entries()) {
		const boat = Number(item.frameNo);
		const course = Number(item.course);
		if (item.courseEvidence !== "OFFICIAL_DOM_VERIFIED_6_BOATS" ||
			!Number.isInteger(boat) || boat < 1 || boat > 6 || boats.has(boat) ||
			!Number.isInteger(course) || course !== index + 1 || courses.has(course) ||
			!normalizeStartTiming(item.startTiming ?? item.stDisplay ?? item.st)) return false;
		boats.add(boat);
		courses.add(course);
	}
	return (result?.finishers ?? []).every((finisher) => {
		const start = starts.find((item) => Number(item.frameNo) === Number(finisher.frameNo));
		return start && finisher.st === start.st && Number(finisher.course) === Number(start.course);
	});
}

export function shouldSkipRaceUpdate(existingRaceDetail, mode) {
	return (mode === "active" || mode === "results" || mode === "final") &&
		getDetailResult(existingRaceDetail)?.notes !== "締切前のため結果未確定" &&
		isRaceResultComplete(existingRaceDetail) && hasVerifiedSixBoatStartInfo(getDetailResult(existingRaceDetail));
}

function selectResultsRaceNumbers({ raceTitles, resultListRaces, fallbackVenue, timestamps, mode, venueCode }) {
	if (mode === "final") {
		return [...RACE_NUMBERS];
	}

	const nowMinutes = timestamps.hour * 60 + timestamps.minute;
	const fallbackRaceMap = new Map((fallbackVenue?.races ?? []).map((race) => [race.raceNo, race]));
	const resultListRaceMap = new Map((resultListRaces ?? []).map((race) => [race.raceNo, race]));
	const titleMap = new Map((raceTitles ?? []).map((race) => [race.raceNo, race]));
	const candidateRaceNos = new Set([...RACE_NUMBERS, ...Array.from(fallbackRaceMap.keys()), ...Array.from(resultListRaceMap.keys()), ...Array.from(titleMap.keys())]);
	const candidates = [];

	for (const raceNo of candidateRaceNos) {
		const fallbackRace = fallbackRaceMap.get(raceNo) ?? null;
		const resultListRace = resultListRaceMap.get(raceNo) ?? null;
		const deadlineTime = titleMap.get(raceNo)?.deadlineTime ?? fallbackRace?.deadlineTime ?? resultListRace?.deadlineTime ?? "";
		const deadlineMinutes = timeToMinutes(deadlineTime);
		const mergedResult = mergeRaceResult(fallbackRace?.result, resultListRace?.result, { expectedDate: timestamps.date, expectedVenueCode: venueCode, expectedRaceNo: raceNo });
		const needsCompletion = mergedResult?.notes === "締切前のため結果未確定" || resultNeedsCompletion(mergedResult) ||
			(isFinalizedResultStatus(mergedResult?.status) && !hasVerifiedSixBoatStartInfo(mergedResult));
		const finalized = isFinalizedResultStatus(resultListRace?.result?.status ?? mergedResult?.status);
		const recentClosed = Number.isInteger(deadlineMinutes) && deadlineMinutes <= nowMinutes && deadlineMinutes >= nowMinutes - 60;
		const pastDue = Number.isInteger(deadlineMinutes) && deadlineMinutes <= nowMinutes;

		if (recentClosed && (needsCompletion || finalized)) {
			candidates.push({ raceNo, priority: 0, deadlineMinutes: deadlineMinutes ?? -1 });
			continue;
		}

		if (finalized && needsCompletion) {
			candidates.push({ raceNo, priority: 1, deadlineMinutes: deadlineMinutes ?? -1 });
			continue;
		}

		if (pastDue && needsCompletion) {
			candidates.push({ raceNo, priority: 2, deadlineMinutes: deadlineMinutes ?? -1 });
		}
	}

	if (!candidates.length) {
		return chooseDetailedRaceTargets(resultListRaces);
	}

	return candidates
		.sort((left, right) => left.priority - right.priority || right.deadlineMinutes - left.deadlineMinutes || right.raceNo - left.raceNo)
		.slice(0, Number.isFinite(MAX_DETAILED_RESULTS_PER_VENUE) ? MAX_DETAILED_RESULTS_PER_VENUE : 12)
		.map((item) => item.raceNo);
}

function getBeforeInfoTargetRaceNumbers(targetRaceNumbers, options) {
	if (options.mode === "final") {
		return [...RACE_NUMBERS];
	}

	return targetRaceNumbers;
}

function shouldFetchVenueForOptions(venue, fallbackVenue, options) {
	const matchesTargetVenue = venueMatchesTarget(venue, fallbackVenue, options.targetVenues);
	if (!matchesTargetVenue) {
		return false;
	}

	if (options.mode === "initial") {
		return true;
	}

	if (!fallbackVenue) {
		return true;
	}

	const targetSession = options.effectiveTargetSession;
	if (targetSession === "auto") {
		return true;
	}

	const session = venue?.session ?? fallbackVenue?.session ?? "unknown";
	if (options.mode === "active" || options.mode === "results" || options.mode === "final") {
		return session === targetSession;
	}

	return session === targetSession;
}

function buildFilteredFallbackVenue(venue, fallbackVenue, timestamps, source) {
	if (!fallbackVenue) {
		return {
			id: venue.id ?? `venue-${venue.venueCode}`,
			venueCode: venue.venueCode,
			venueName: venue.venueName,
			title: venue.title ?? "",
			date: timestamps.date,
			session: venue.session ?? "unknown",
			series: venue.series ?? null,
			status: venue.status ?? "scheduled",
			eventStatus: resolveOfficialVenueEventStatus({
				statusText: venue.eventStatusText ?? venue.statusText,
				explicitStatus: venue.eventStatus,
			}),
			eventStatusText: venue.eventStatusText ?? venue.statusText ?? "",
			dayText: venue.dayText ?? "",
			statusText: venue.statusText ?? "",
			currentRaceNo: venue.currentRaceNo ?? null,
			source,
			weatherActual: undefined,
			races: [],
		};
	}

	return {
		...fallbackVenue,
		id: venue.id ?? fallbackVenue.id,
		venueCode: venue.venueCode ?? fallbackVenue.venueCode,
		venueName: venue.venueName ?? fallbackVenue.venueName,
		title: venue.title ?? fallbackVenue.title,
		date: timestamps.date,
		session: venue.session ?? fallbackVenue.session,
		series: venue.series ?? fallbackVenue.series ?? null,
		status: venue.status ?? fallbackVenue.status,
		eventStatus: resolveOfficialVenueEventStatus({
			statusText: venue.eventStatusText ?? venue.statusText ?? fallbackVenue.eventStatusText ?? fallbackVenue.statusText,
			explicitStatus: venue.eventStatus ?? fallbackVenue.eventStatus,
		}),
		eventStatusText: venue.eventStatusText ?? venue.statusText ?? fallbackVenue.eventStatusText ?? fallbackVenue.statusText ?? "",
		dayText: venue.dayText ?? fallbackVenue.dayText,
		statusText: venue.statusText ?? fallbackVenue.statusText,
		currentRaceNo: venue.currentRaceNo ?? fallbackVenue.currentRaceNo,
		source: fallbackVenue.source ?? source,
	};
}

function extractQueryParam(url, key) {
	try {
		const parsed = new URL(url, OFFICIAL_ORIGIN);
		return parsed.searchParams.get(key);
	} catch {
		return null;
	}
}

function toAbsoluteUrl(url) {
	if (!url) {
		return null;
	}

	try {
		return new URL(url, OFFICIAL_ORIGIN).toString();
	} catch {
		return null;
	}
}

function venueIdFrom(venueCode, fallbackVenue, venueName) {
	if (fallbackVenue?.id) {
		return fallbackVenue.id;
	}

	if (venueCode) {
		return `venue-${venueCode}`;
	}

	const normalizedName = compactInlineValue(venueName).toLowerCase();
	return normalizedName ? `venue-${normalizedName}` : "venue-unknown";
}

function classifyVenueStatus(statusText) {
	const text = compactText(statusText);

	if (/終了|全レース終了/.test(text)) {
		return "finished";
	}

	if (/発売中|投票|オッズ|直前/.test(text)) {
		return "selling";
	}

	return "scheduled";
}

function classifySession(className) {
	const classes = compactText(className);
	if (classes.includes("is-midnight")) {
		return "midnight";
	}

	if (classes.includes("is-summer")) {
		return "summer";
	}

	if (classes.includes("is-nighter")) {
		return "night";
	}

	if (classes.includes("is-morning")) {
		return "morning";
	}

	return "day";
}

function readOfficialEventSession(value) {
	const text = compactText(value).normalize("NFKC").toLowerCase();
	if (!text) return null;
	if (text.includes("midnight") || text.includes("ミッドナイト")) return "midnight";
	if (text.includes("summer") || text.includes("サマータイム")) return "summer";
	if (text.includes("morning") || text.includes("モーニング")) return "morning";
	if (text.includes("nighter") || text.includes("night") || text.includes("ナイター")) return "night";
	return null;
}

function readOfficialEventSeries(value) {
	const text = compactText(value).normalize("NFKC").replace(/[\s_-]+/g, "").toLowerCase();
	if (!text) return null;
	if (text.includes("ルーキーシリーズ") || text.includes("rookieseries")) return "rookie";
	if (text.includes("オールレディース") || text.includes("allladies")) return "all-ladies";
	if (text.includes("ヴィーナスシリーズ") || text.includes("venusseries")) return "venus";
	return null;
}

export function resolveOfficialVenueSeries({ title, className, explicitSeries } = {}) {
	const classes = compactText(className).normalize("NFKC").toLowerCase();
	if (classes.includes("is-rookie")) return "rookie";
	if (classes.includes("is-lady")) return "all-ladies";
	if (classes.includes("is-venus")) return "venus";
	return readOfficialEventSeries(explicitSeries) ?? readOfficialEventSeries(title);
}

export function resolveOfficialVenueSession({ title, className, explicitSession } = {}) {
	const indexSession = className !== undefined ? classifySession(className) : null;
	return readOfficialEventSession(title)
		?? (indexSession !== "day" ? indexSession : null)
		?? readOfficialEventSession(explicitSession)
		?? indexSession
		?? (compactText(explicitSession).toLowerCase() || "unknown");
}

function classifyGrade(className) {
	const classes = compactText(className);

	if (classes.includes("is-sg")) {
		return "SG";
	}

	if (classes.includes("is-g1")) {
		return "G1";
	}

	if (classes.includes("is-g2")) {
		return "G2";
	}

	if (classes.includes("is-g3")) {
		return "G3";
	}

	if (classes.includes("is-vs")) {
		return "ヴィーナスシリーズ";
	}

	if (classes.includes("is-ippan")) {
		return "一般";
	}

	return null;
}

function cleanRaceTitle(text) {
	const normalized = compactText(text).replace(/1800m/gi, "").trim();
	return normalized || null;
}

function readNumberSetCombination($scope) {
	const numberSetText = compactText($scope.find(".numberSet1_row").first().text());
	return numberSetText ? numberSetText.replace(/\s+/g, "") : compactInlineValue($scope.text());
}

function parsePopularity(value) {
	const match = compactText(value).match(/\d+/);
	return match ? Number.parseInt(match[0], 10) : undefined;
}

function parseOddsNumber(value) {
	const text = compactText(value).replace(/,/g, "");
	if (!text || text === "-" || text === "--") {
		return null;
	}

	const number = Number.parseFloat(text);
	return Number.isFinite(number) ? number : null;
}

function parseMeasurement(value) {
	const text = compactText(value);
	return text || null;
}

function parseRaceNoFromTitle(value) {
	const match = compactText(value).match(/(\d{1,2})R時点/);
	return match ? Number.parseInt(match[1], 10) : null;
}

function parseWindDirectionFromIconClass(value) {
	const match = compactText(value).match(/(?:is-wind|icon_wind1_)(\d+)/);
	if (!match) {
		return null;
	}

	return WIND_DIRECTION_LABELS[Number.parseInt(match[1], 10)] ?? null;
}

function createPayoutItem(betType, combination, payout, popularity) {
	if (!combination || !payout) {
		return null;
	}

	const item = {
		betType,
		combination,
		payout,
	};

	if (typeof popularity === "number" && Number.isFinite(popularity)) {
		item.popularity = popularity;
	}

	return item;
}

function dedupeByRaceNo(races) {
	const raceMap = new Map();

	for (const race of races ?? []) {
		if (!race || typeof race.raceNo !== "number") {
			continue;
		}

		raceMap.set(race.raceNo, race);
	}

	return Array.from(raceMap.values()).sort((left, right) => left.raceNo - right.raceNo);
}

function hasMergeValue(value) {
	return value !== undefined && value !== null && value !== "";
}

function mergeStrictValue(current, candidate, location) {
	if (!hasMergeValue(current)) return candidate;
	if (!hasMergeValue(candidate)) return current;
	if (isDeepStrictEqual(current, candidate)) return current;
	throw new Error(`[boat details] conflicting duplicate source value at ${location}: ${JSON.stringify(current)} !== ${JSON.stringify(candidate)}`);
}

function mergeStrictObject(current, candidate, location) {
	const merged = { ...(current ?? {}) };
	for (const [key, value] of Object.entries(candidate ?? {})) {
		merged[key] = mergeStrictValue(merged[key], value, `${location}.${key}`);
	}
	return merged;
}

function dedupeRacesStrict(races, venueCode) {
	const raceMap = new Map();

	for (const sourceRace of races ?? []) {
		const raceNo = normalizeRaceNo(sourceRace?.raceNo);
		if (!raceNo) continue;
		const race = { ...sourceRace, raceNo };
		const existing = raceMap.get(raceNo);
		if (!existing) {
			raceMap.set(raceNo, race);
			continue;
		}
		if (!isDeepStrictEqual(existing, race)) {
			throw new Error(`[boat details] conflicting duplicate race ${normalizeVenueCode(venueCode)}:${raceNo}`);
		}
	}

	return [...raceMap.values()].sort((left, right) => left.raceNo - right.raceNo);
}

export function dedupeOfficialVenueRows(venues, expectedDate) {
	const venueMap = new Map();
	const mergeFields = [
		"id",
		"title",
		"session",
		"series",
		"status",
		"eventStatus",
		"eventStatusText",
		"source",
		"grade",
		"dayText",
		"statusText",
		"currentRaceNo",
	];

	for (const sourceVenue of venues ?? []) {
		const venueCode = normalizeVenueCode(sourceVenue?.venueCode);
		const venueName = compactText(sourceVenue?.venueName);
		const date = normalizeTargetDate(sourceVenue?.date);
		if (!venueCode || !venueName || !date) {
			throw new Error(`[boat details] venue identity is incomplete: ${JSON.stringify({ date, venueCode, venueName })}`);
		}
		if (expectedDate && date !== expectedDate) {
			throw new Error(`[boat details] venue date mismatch for ${venueCode}: ${date} !== ${expectedDate}`);
		}

		const venue = { ...sourceVenue, venueCode, venueName, date };
		const existing = venueMap.get(venueCode);
		if (!existing) {
			venueMap.set(venueCode, venue);
			continue;
		}
		if (existing.date !== venue.date || existing.venueName !== venue.venueName) {
			throw new Error(`[boat details] conflicting duplicate venue identity for ${venueCode}: ${existing.date}/${existing.venueName} !== ${venue.date}/${venue.venueName}`);
		}

		const merged = { ...existing };
		for (const field of mergeFields) {
			merged[field] = mergeStrictValue(existing[field], venue[field], `venue ${venueCode}.${field}`);
		}
		merged.links = mergeStrictObject(existing.links, venue.links, `venue ${venueCode}.links`);
		venueMap.set(venueCode, merged);
	}

	return [...venueMap.values()];
}

function assertUniqueVenueRaceFeed(venues, expectedDate) {
	const venueCodes = new Set();
	const raceKeys = new Set();

	for (const venue of venues ?? []) {
		const venueCode = normalizeVenueCode(venue?.venueCode);
		const date = normalizeTargetDate(venue?.date);
		if (!venueCode) throw new Error("[boat details] output venueCode is required");
		if (expectedDate && date !== expectedDate) {
			throw new Error(`[boat details] output venue date mismatch for ${venueCode}: ${date} !== ${expectedDate}`);
		}
		if (venueCodes.has(venueCode)) throw new Error(`[boat details] duplicate output venueCode: ${venueCode}`);
		venueCodes.add(venueCode);

		for (const race of venue.races ?? []) {
			const raceNo = normalizeRaceNo(race?.raceNo);
			if (!raceNo) throw new Error(`[boat details] invalid raceNo for venue ${venueCode}: ${JSON.stringify(race?.raceNo)}`);
			const raceKey = `${venueCode}:${raceNo}`;
			if (raceKeys.has(raceKey)) throw new Error(`[boat details] duplicate output race key: ${raceKey}`);
			raceKeys.add(raceKey);
		}
	}
}

function normalizeWeatherActual(weatherActual, generatedAt, source) {
	if (!weatherActual || typeof weatherActual !== "object") {
		return {
			weather: "確認中",
			windDirection: "確認中",
			windSpeed: "確認中",
			waveHeight: "確認中",
			temperature: "確認中",
			waterTemperature: "確認中",
			source,
			weatherKind: "unknown",
		};
	}

	return {
		weather: weatherActual.weather ?? "確認中",
		windDirection: weatherActual.windDirection ?? "確認中",
		windSpeed: weatherActual.windSpeed ?? "確認中",
		waveHeight: weatherActual.waveHeight ?? "確認中",
		temperature: weatherActual.temperature ?? "確認中",
		waterTemperature: weatherActual.waterTemperature ?? "確認中",
		source: weatherActual.source ?? source,
		// Never manufacture an observation or fetch time from the feed publication time.
		observedAt: weatherActual.observedAt,
		updatedAt: weatherActual.updatedAt,
		fetchedAt: weatherActual.fetchedAt,
		sourceUrl: weatherActual.sourceUrl,
		sourceLabel: weatherActual.sourceLabel,
		weatherKind: weatherActual.weatherKind ?? "unknown",
		weatherDate: weatherActual.weatherDate,
		requestedRaceNo: weatherActual.requestedRaceNo,
		referenceRaceNo: weatherActual.referenceRaceNo,
		weatherDisplayLabel: weatherActual.weatherDisplayLabel,
	};
}

function hasResolvedWeatherActual(weatherActual) {
	if (!weatherActual || typeof weatherActual !== "object") {
		return false;
	}

	return [
		weatherActual.weather,
		weatherActual.windDirection,
		weatherActual.windSpeed,
		weatherActual.waveHeight,
		weatherActual.temperature,
		weatherActual.waterTemperature,
	].some((value) => value && value !== "確認中");
}

function normalizeOddsItems(items) {
	if (!Array.isArray(items)) {
		return [];
	}

	return items
		.filter((item) => item && typeof item.combination === "string" && typeof item.odds === "string")
		.map((item) => ({
			combination: item.combination,
			odds: item.odds,
			popularity: item.popularity,
		}));
}

// A 120-row table is not necessarily a usable 120-combination snapshot.
export function inspectTrifectaOdds(rows) {
	const expected = new Set();
	for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++)
		if (new Set([a,b,c]).size === 3) expected.add([a,b,c].join("-"));
	const seen = new Set();
	let duplicate = 0, invalidCombination = 0, numeric = 0, unavailable = 0, invalidValue = 0;
	for (const row of rows ?? []) {
		const key = String(row?.combination ?? "");
		if (!expected.has(key)) { invalidCombination++; continue; }
		if (seen.has(key)) { duplicate++; continue; }
		seen.add(key);
		const raw = String(row?.odds ?? "").trim().replace(/,/g, "");
		if (/^\d+(?:\.\d+)?$/.test(raw) && Number.isFinite(Number(raw)) && Number(raw) >= 1) numeric++;
		else if (/^(?:欠場|返還|発売なし|発売前|未発売|[-－―]+)$/.test(raw)) unavailable++;
		else invalidValue++;
	}
	const status = duplicate || invalidCombination || invalidValue ? "invalid" : numeric === 120 ? "complete" : "partial";
	return { status, rows: (rows ?? []).length, unique: seen.size, numeric, unavailable, duplicate, invalidCombination, invalidValue, missing: 120 - seen.size };
}

export function classifyOddsEvidence({ updatedAt, fetchedAt, deadlineAt, closing, updatedAtKind }) {
	const update = Date.parse(updatedAt ?? ""), fetched = Date.parse(fetchedAt ?? ""), deadline = Date.parse(deadlineAt ?? "");
	if (closing) return "cutoff";
	if (Number.isFinite(update) && Number.isFinite(deadline) && update >= deadline) return "cutoff-or-later";
	if (updatedAtKind === "official-display" && [update,fetched,deadline].every(Number.isFinite) && update <= fetched && fetched < deadline) return "pre-cutoff";
	return "unknown";
}

function verifiedPreTrifecta(rows, evidence) {
	return evidence?.timeKind === "pre-cutoff" &&
		classifyOddsEvidence(evidence) === "pre-cutoff" &&
		inspectTrifectaOdds(rows).status === "complete";
}

function choosePreTrifecta(snapshot) {
	if (verifiedPreTrifecta(snapshot?.trifectaAll, snapshot?.trifectaEvidence))
		return { rows: snapshot.trifectaAll, evidence: snapshot.trifectaEvidence };
	const saved = snapshot?.preCutoffTrifecta;
	return verifiedPreTrifecta(saved?.rows, saved?.evidence) ? saved : undefined;
}

function normalizeOddsPreview(oddsPreview, generatedAt) {
	if (Array.isArray(oddsPreview)) {
		const trifectaAll = normalizeOddsItems(
			oddsPreview
				.filter((item) => item?.betType === "3連単")
				.map((item) => ({
					combination: item.combination ?? "",
					odds: item.odds ?? "",
					popularity: item.popularity,
				})),
		);

		const exactaAll = normalizeOddsItems(
			oddsPreview
				.filter((item) => item?.betType === "2連単")
				.map((item) => ({
					combination: item.combination ?? "",
					odds: item.odds ?? "",
					popularity: item.popularity,
				})),
		);

		const quinellaAll = normalizeOddsItems(
			oddsPreview
				.filter((item) => item?.betType === "2連複")
				.map((item) => ({
					combination: item.combination ?? "",
					odds: item.odds ?? "",
					popularity: item.popularity,
				})),
		);

		return {
			trifectaTop: collectTopOdds(trifectaAll, 5),
			exactaTop: collectTopOdds(exactaAll, 3),
			quinellaTop: collectTopOdds(quinellaAll, 3),
			trifectaAll,
			exactaAll,
			quinellaAll,
			updatedAt: null,
		};
	}

	if (!oddsPreview || typeof oddsPreview !== "object") {
		return {
			trifectaTop: [],
			exactaTop: [],
			quinellaTop: [],
			trifectaAll: [],
			exactaAll: [],
			quinellaAll: [],
			updatedAt: null,
		};
	}

	const trifectaAll = normalizeOddsItems(oddsPreview.trifectaAll);
	const exactaAll = normalizeOddsItems(oddsPreview.exactaAll);
	const quinellaAll = normalizeOddsItems(oddsPreview.quinellaAll);

	const trifectaTop = normalizeOddsItems(oddsPreview.trifectaTop);
	const exactaTop = normalizeOddsItems(oddsPreview.exactaTop);
	const quinellaTop = normalizeOddsItems(oddsPreview.quinellaTop);

	return {
		trifectaTop: trifectaTop.length ? trifectaTop : collectTopOdds(trifectaAll, 5),
		exactaTop: exactaTop.length ? exactaTop : collectTopOdds(exactaAll, 3),
		quinellaTop: quinellaTop.length ? quinellaTop : collectTopOdds(quinellaAll, 3),
		trifectaAll,
		exactaAll,
		quinellaAll,
		updatedAt: oddsPreview.updatedAt ?? null,
		trifectaEvidence: oddsPreview.trifectaEvidence,
		twoTicketEvidence: oddsPreview.twoTicketEvidence,
		preCutoffTrifecta: oddsPreview.preCutoffTrifecta,
		sourceObservations: oddsPreview.sourceObservations,
	};
}

function normalizeResult(result, generatedAt) {
	if (!result || typeof result !== "object") {
		return {
			status: "pending",
			notes: "結果未取得",
		};
	}

	const individualPayouts = [result.payout3tan, result.payout2tan, result.payout3fuku,
		result.payout2fuku, result.payoutWide, result.payoutWin, result.payoutPlace].flat().filter(Boolean);
	const payoutsFull = Array.isArray(result.payoutsFull) && result.payoutsFull.length
		? result.payoutsFull
		: Array.isArray(result.payouts) && result.payouts.length
			? result.payouts
			: individualPayouts;
	const startInfos = Array.isArray(result.startInfos) && result.startInfos.length
		? result.startInfos
		: Array.isArray(result.startInfo)
			? result.startInfo
			: [];
	const status = result.status ?? (Array.isArray(result.finishOrder) && result.finishOrder.length >= 3 ? "confirmed" : "pending");

	return {
		status,
		finishOrder: Array.isArray(result.finishOrder) ? result.finishOrder : [],
		finishers: Array.isArray(result.finishers) ? result.finishers : [],
		startInfo: startInfos,
		startInfos,
		kimarite: result.kimarite ?? result.winningMethod,
		winningMethod: result.winningMethod ?? result.kimarite,
		winningMove: result.winningMove ?? result.winningMethod ?? result.kimarite,
		payout3tan: result.payout3tan ?? null,
		payout2tan: result.payout2tan ?? null,
		payout3fuku: result.payout3fuku ?? null,
		payout2fuku: result.payout2fuku ?? null,
		payoutWide: Array.isArray(result.payoutWide) ? result.payoutWide : result.payoutWide ? [result.payoutWide] : null,
		payoutWin: result.payoutWin ?? null,
		payoutPlace: Array.isArray(result.payoutPlace) ? result.payoutPlace : result.payoutPlace ? [result.payoutPlace] : null,
		payouts: Array.isArray(result.payouts) && result.payouts.length ? result.payouts : payoutsFull,
		payoutsFull,
		refunds: Array.isArray(result.refunds) ? result.refunds : [],
		refundText: result.refundText,
		remarks: result.remarks,
		notes: result.notes ?? result.remarks,
		weatherActual: result.weatherActual,
		finalizedAt: result.finalizedAt ?? (isFinalizedResultStatus(status) ? generatedAt : undefined),
		source: result.source,
		sourceUrl: result.sourceUrl,
		fetchedAt: result.fetchedAt,
		finalOdds: result.finalOdds ?? null,
	};
}

function normalizeRaceData(rawRace, venue, generatedAt, source) {
	return {
		raceNo: rawRace?.raceNo ?? 0,
		raceId: rawRace?.raceId ?? `${venue.id}-${String(rawRace?.raceNo ?? 0).padStart(2, "0")}`,
		title: rawRace?.title ?? `${rawRace?.raceNo ?? 0}R`,
		deadlineTime: rawRace?.deadlineTime ?? "",
		startTime: rawRace?.startTime ?? "",
		status: rawRace?.status ?? "scheduled",
		racers: Array.isArray(rawRace?.racers) ? rawRace.racers : [],
		exhibitions: Array.isArray(rawRace?.exhibitions) ? rawRace.exhibitions : [],
		startExhibition: Array.isArray(rawRace?.startExhibition) ? rawRace.startExhibition : [],
		exhibitionCoverage: rawRace?.exhibitionCoverage,
		oddsPreview: normalizeOddsPreview(rawRace?.oddsPreview, generatedAt),
		result: normalizeResult(rawRace?.result, generatedAt),
		weatherActual: rawRace?.weatherActual ? normalizeWeatherActual(rawRace.weatherActual, generatedAt, source) : undefined,
	};
}

function normalizeVenueData(rawVenue, generatedAt, source) {
	const venueCode = normalizeVenueCode(rawVenue?.venueCode);
	const venueId = rawVenue?.id ?? `venue-${venueCode || "unknown"}`;
	const venueDate = normalizeTargetDate(rawVenue?.date);

	return {
	id: venueId,
	venueCode,
	venueName: rawVenue?.venueName ?? rawVenue?.name ?? "不明会場",
	title: rawVenue?.title ?? "",
	date: venueDate,
	session: resolveOfficialVenueSession({ title: rawVenue?.title, explicitSession: rawVenue?.session }),
	series: resolveOfficialVenueSeries({ title: rawVenue?.title, explicitSeries: rawVenue?.series }),
	status: rawVenue?.status ?? "scheduled",
	eventStatus: resolveOfficialVenueEventStatus({
		statusText: rawVenue?.eventStatusText ?? rawVenue?.statusText,
		explicitStatus: rawVenue?.eventStatus,
	}),
	eventStatusText: rawVenue?.eventStatusText ?? rawVenue?.statusText ?? "",
	dayText: rawVenue?.dayText ?? "",
	statusText: rawVenue?.statusText ?? "",
	currentRaceNo: rawVenue?.currentRaceNo ?? null,
	source: rawVenue?.source ?? source,
	generatedAt,
	weatherActual: normalizeWeatherActual(rawVenue?.weatherActual, generatedAt, source),
	races: dedupeRacesStrict(rawVenue?.races, venueCode).map((race) => normalizeRaceData(race, { id: venueId }, generatedAt, source)),
};
}

async function fetchOfficialHtml(url) {
	if (!ENABLE_REMOTE_FETCH || !url) {
		return null;
	}

	try {
		const response = await fetch(url, {
			headers: {
				"user-agent": "boatrace-datalavo/0.1 update-script",
				accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
				"accept-language": "ja,en-US;q=0.9,en;q=0.8",
			},
			signal: AbortSignal.timeout(10000),
		});

		if (!response.ok) {
			return null;
		}

		return response.text();
	} catch {
		return null;
	}
}

export function parseIndexVenueRows(html, { date, dateKey, fallbackVenueByCode = new Map() }) {
	const $ = load(html);
	const venues = [];

	$("tr").each((_, element) => {
		const row = $(element);
		const titleLink = row.find('a[href*="/owpc/pc/race/raceindex?jcd="]').first();

		if (!titleLink.length) {
			return;
		}

		const rowDateKey = extractQueryParam(titleLink.attr("href"), "hd");
		if (rowDateKey && rowDateKey !== dateKey) {
			return;
		}

		const titleCell = titleLink.closest("td");
		const venueImage = row.find("img[alt]").first();
		const venueCell = venueImage.closest("td");
		const venueName = compactText(venueImage.attr("alt"));
		const venueCode = normalizeVenueCode(extractQueryParam(titleLink.attr("href"), "jcd"));
		const fallbackVenue = fallbackVenueByCode.get(venueCode) ?? null;
		const sessionCell = titleCell.prev("td");
		const gradeCell = sessionCell.prev("td");
		const statusCell = venueCell.next("td");
		const currentRaceCell = statusCell;
		const dayCell = titleCell.next("td");
		const linksCell = dayCell.next("td");
		const readLink = (label) => {
			const anchor = linksCell.find("a").filter((__, link) => compactText($(link).text()) === label).first();
			return toAbsoluteUrl(anchor.attr("href"));
		};

		const currentRaceNo = parseRaceNo(currentRaceCell.text()) ?? 1;
		const title = compactText(titleLink.text());
		const statusText = compactText(statusCell.text());
		const eventStatus = resolveOfficialVenueEventStatus({ statusText });

		venues.push({
			id: venueIdFrom(venueCode, fallbackVenue, venueName),
			venueCode,
			venueName: venueName || fallbackVenue?.venueName || "不明会場",
			title: title || fallbackVenue?.title || "",
			date,
			session: resolveOfficialVenueSession({ title, className: sessionCell.attr("class") ?? "" }),
			series: resolveOfficialVenueSeries({ title, className: gradeCell.attr("class") }),
			status: classifyVenueStatus(statusText),
			eventStatus,
			eventStatusText: eventStatus === "normal" ? "" : statusText,
			source: "official:owpc-html",
			grade: classifyGrade(gradeCell.attr("class")),
			dayText: compactText(dayCell.text()),
			statusText,
			currentRaceNo,
			links: {
				raceIndexUrl: toAbsoluteUrl(titleLink.attr("href")),
				raceListUrl: readLink("出走表") ?? OFFICIAL_ENDPOINTS.venueRaceCard(venueCode, dateKey, currentRaceNo),
				oddsUrl: readLink("オッズ") ?? OFFICIAL_ENDPOINTS.venueOdds(venueCode, dateKey, currentRaceNo),
				resultListUrl: readLink("結果一覧") ?? OFFICIAL_ENDPOINTS.venueResultList(venueCode, dateKey),
			},
		});
	});

	return dedupeOfficialVenueRows(venues, date);
}

function readNumericTokens(value) {
	return compactText(value).match(/\d+(?:\.\d+)?/g) ?? [];
}

function readSpaceSeparatedTokens(value) {
	return compactText(value).split(/\s+/).filter(Boolean);
}

function normalizeOfficialAverageStart(value) {
	const text = compactText(value);

	if (!text || text === "-" || text === "--") {
		return "-";
	}

	if (/^\.\d{2}$/.test(text)) {
		return `0${text}`;
	}

	return text;
}

function findFrameNumber(row, fallbackIndex) {
	const firstCellText = compactInlineValue(row.children("td,th").first().text());
	const firstCellMatch = firstCellText.match(/^[1-6]$/);
	if (firstCellMatch) {
		return Number.parseInt(firstCellMatch[0], 10);
	}

	return fallbackIndex + 1;
}

function parseBranchOrigin(value) {
	const match = compactText(value).match(/([^\s/]+)\/([^\s/]+)/);
	return {
		branch: match?.[1] ?? "",
		hometown: match?.[2] ?? "",
	};
}

function normalizeZenkakuDigits(value) {
	return String(value ?? "").replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));
}

function readCleanLines($scope) {
	return String($scope.text() ?? "")
		.split(/[\r\n]+/)
		.map((line) => compactText(line))
		.filter(Boolean);
}

function parseFrameLine(value) {
	const normalized = normalizeZenkakuDigits(compactInlineValue(value));
	return /^[1-6]$/.test(normalized) ? Number.parseInt(normalized, 10) : null;
}

function firstNumericToken(value) {
	return readNumericTokens(value)[0] ?? "";
}

function parseRacerRowsFromTextLines(lines) {
	const rows = [];
	const joinedText = normalizeZenkakuDigits(compactText((lines ?? []).join(" ")));
	const endCut = joinedText.search(/今節成績|モーター・ボート変更時/);
	const scopedText = endCut >= 0 ? joinedText.slice(0, endCut) : joinedText;
	const registrationPattern = /(\d{4})\s*\/\s*([AB]\d)/g;
	const matches = Array.from(scopedText.matchAll(registrationPattern));

	for (let matchIndex = 0; matchIndex < matches.length; matchIndex += 1) {
		if (rows.length >= 6) {
			break;
		}

		const match = matches[matchIndex];
		const nextMatch = matches[matchIndex + 1];
		const registrationNo = match[1];
		const grade = match[2];
		const blockStart = (match.index ?? 0) + match[0].length;
		const blockEnd = nextMatch?.index ?? scopedText.length;
		const block = compactText(scopedText.slice(blockStart, blockEnd));

		const statsMatch = block.match(/\s+(\d+)歳\/([\d.]+kg)\s+F(\d+)\s+L(\d+)\s+(.+)$/);
		if (!statsMatch) {
			continue;
		}

		const headerText = compactText(block.slice(0, statsMatch.index ?? 0));
		const branchOriginMatch = headerText.match(/([^\s/]+\s*\/\s*[^\s/]+)$/);
		if (!branchOriginMatch) {
			continue;
		}

		const frame = rows.length + 1;
		const branchOriginText = compactText(branchOriginMatch[1]);
		const name = compactText(headerText.slice(0, Math.max(0, headerText.length - branchOriginText.length))) || `枠${frame}`;
		const branchOrigin = parseBranchOrigin(branchOriginText);
		const branch = compactText(branchOrigin.branch);
		const hometown = compactText(branchOrigin.hometown);
		const age = statsMatch[1];
		const weight = statsMatch[2];
		const fCount = Number.parseInt(statsMatch[3], 10) || 0;
		const lCount = Number.parseInt(statsMatch[4], 10) || 0;
		const statTokens = readSpaceSeparatedTokens(statsMatch[5]);

		const averageStart = normalizeOfficialAverageStart(statTokens[0] ?? "");
		const winRate = statTokens[1] ?? "";
		const nationalSecondRate = statTokens[2] ?? "";
		const nationalThirdRate = statTokens[3] ?? "";
		const localWinRate = statTokens[4] ?? "";
		const localSecondRate = statTokens[5] ?? "";
		const localThirdRate = statTokens[6] ?? "";
		const motorNo = statTokens[7] ?? "";
		const motorSecondRate = statTokens[8] ?? "";
		const motorThirdRate = statTokens[9] ?? "";
		const boatNo = statTokens[10] ?? "";
		const boatSecondRate = statTokens[11] ?? "";
		const boatThirdRate = statTokens[12] ?? "";

		rows.push({
			frame,
			frameNo: frame,
			lane: frame,
			boatNumber: frame,
			registrationNo,
			racerId: registrationNo,
			name,
			playerName: name,
			boatRacerName: name,
			branch,
			hometown,
			age,
			weight,
			grade,
			class: grade,
			rank: grade,
			fCount,
			lCount,
			st: averageStart,
			avgSt: averageStart,
			averageSt: averageStart,
			averageStart,
			winRate,
			winningRate: winRate,
			twoRate: nationalSecondRate,
			secondRate: nationalSecondRate,
			quinellaRate: nationalSecondRate,
			thirdRate: nationalThirdRate,
			nationalThirdRate,
			localWinRate,
			localSecondRate,
			localThirdRate,
			motorNo,
			motorNumber: motorNo,
			motorTwoRate: motorSecondRate,
			motorSecondRate,
			motorQuinellaRate: motorSecondRate,
			motorThirdRate,
			boatNo,
			boatMotorNo: boatNo,
			boatEquipmentNo: boatNo,
			boatTwoRate: boatSecondRate,
			boatSecondRate,
			boatQuinellaRate: boatSecondRate,
			boatThirdRate,
		});
	}

	return rows;
}

function parseRacerRowsFromRaceList($) {
	const racerTable = $("table").toArray().find((table) => {
		const text = compactText($(table).text());
		return text.includes("ボートレーサー") && text.includes("全国") && text.includes("モーター") && text.includes("ボート");
	});

	const tableLines = racerTable ? readCleanLines($(racerTable)) : [];
	const textParsedRows = parseRacerRowsFromTextLines(tableLines);
	if (textParsedRows.length) {
		return textParsedRows;
	}

	const pageLines = readCleanLines($("body"));
	return parseRacerRowsFromTextLines(pageLines);
}

function parseRaceListPage(html, currentRaceNo) {
	const $ = load(html);
	const deadlineHeader = $("td,th").filter((_, element) => /締切予定\s*時刻/.test(compactText($(element).text()))).first();
	const deadlines = [];

	if (deadlineHeader.length) {
		deadlineHeader.closest("tr").children("td,th").slice(1).each((index, cell) => {
			const deadlineTime = parseTime($(cell).text());
			if (!deadlineTime) {
				return;
			}

			deadlines.push({ raceNo: index + 1, deadlineTime });
		});
	}

	const selectedRaceTitle = cleanRaceTitle($(".title16_titleDetail__add2020").first().text());
	const racers = parseRacerRowsFromRaceList($);

	return {
		deadlines,
		selectedRaceTitle,
		currentRaceNo,
		racers,
	};
}

export function parseResultListPage(html, { sourceUrl = "", fetchedAt = "" } = {}) {
	const $ = load(html);
	const raceMap = new Map();

	const resultTable = $("table").toArray().find((table) => {
		const text = compactText($(table).text());
		return text.includes("決まり手") && text.includes("着順");
	});

	if (resultTable) {
		$(resultTable).find("tbody").each((_, body) => {
			const rows = $(body).find("tr");
			const firstRow = rows.first();
			const secondRow = rows.eq(1);
			const raceNo = parseRaceNo(firstRow.find("a").first().text());

			if (!raceNo) {
				return;
			}

			const firstRowCells = firstRow.children("td,th");
			const finishOrder = secondRow.find(".numberSet3_number").toArray().map((element) => compactText($(element).text())).filter(Boolean).slice(0, 3);
			const kimarite = compactText(firstRowCells.eq(firstRowCells.length - 2).text()) || null;
			const notes = compactText(firstRowCells.eq(firstRowCells.length - 1).text()) || undefined;
			const cancelled = finishOrder.length < 3 && /中止|不成立|全額返還/.test(notes ?? "");

			raceMap.set(raceNo, {
				raceNo,
				title: compactText(firstRowCells.eq(1).text()) || null,
				resultUrl: toAbsoluteUrl(firstRow.find("a").first().attr("href")),
				result: {
					status: finishOrder.length >= 3 ? "confirmed" : cancelled ? "cancelled" : "pending",
					finishOrder,
					source: "official:owpc-html+resultlist",
					sourceUrl,
					fetchedAt,
					kimarite,
					winningMethod: kimarite,
					notes,
				},
			});
		});
	}

	const payoutTable = $("table").toArray().find((table) => {
		const text = compactText($(table).text());
		return text.includes("3連勝単式") && text.includes("2連勝単式");
	});

	if (payoutTable) {
		$(payoutTable).find("tbody tr").each((_, rowElement) => {
			const row = $(rowElement);
			const cells = row.children("td");
			const raceNo = parseRaceNo(cells.eq(0).text());

			if (!raceNo) {
				return;
			}

			const existing = raceMap.get(raceNo) ?? { raceNo, result: { status: "pending" } };
			const payout3tan = createPayoutItem("3連単", readNumberSetCombination(cells.eq(1)), normalizeMoney(cells.eq(2).text()));
			const payout2tan = createPayoutItem("2連単", readNumberSetCombination(cells.eq(3)), normalizeMoney(cells.eq(4).text()));

			raceMap.set(raceNo, {
				...existing,
				result: {
					...existing.result,
					payout3tan: payout3tan ?? existing.result?.payout3tan ?? null,
					payout2tan: payout2tan ?? existing.result?.payout2tan ?? null,
					notes: compactText(cells.eq(5).text()) || existing.result?.notes,
				},
			});
		});
	}

	return Array.from(raceMap.values()).sort((left, right) => left.raceNo - right.raceNo);
}

function parseResultRankText(value) {
	const normalized = normalizeZenkakuDigits(compactInlineValue(value));

	if (/^[1-6]$/.test(normalized)) {
		return normalized;
	}

	if (/^[ＦＦLＦＬFLS転妨失欠]$/.test(normalized)) {
		return normalized.replace("Ｆ", "F").replace("Ｌ", "L");
	}

	if (/^F$|^L$|^転$|^妨$|^失$|^欠$/.test(normalized)) {
		return normalized;
	}

	return "";
}

function parseRacerNameFromResultText(value) {
	const text = compactText(value);
	const registrationMatch = text.match(/\d{4}/);
	const registrationNo = registrationMatch?.[0] ?? "";
	const name = registrationNo ? compactText(text.replace(registrationNo, "")) : text;

	return {
		registrationNo,
		name,
	};
}

function parseFinishersFromDetailedResult($) {
	const finishers = [];

	const finisherTable = $("table").toArray().find((table) => {
		const text = compactText($(table).text());
		return text.includes("ボートレーサー") && text.includes("レースタイム");
	});

	if (!finisherTable) {
		return finishers;
	}

	$(finisherTable).find("tbody tr, tr").each((_, rowElement) => {
		const row = $(rowElement);
		const cells = row.children("td,th").toArray();

		if (cells.length < 3) {
			return;
		}

		const rank = parseResultRankText($(cells[0]).text());
		const frameNo = parseFrameLine($(cells[1]).text());
		const racerText = compactText($(cells[2]).text());
		const raceTime = compactText($(cells[3]).text());

		if (!rank || !frameNo || !racerText || racerText.includes("ボートレーサー")) {
			return;
		}

		const parsedRacer = parseRacerNameFromResultText(racerText);
		const decision = /^[1-6]$/.test(String(rank)) ? "" : String(rank);

		finishers.push({
			rank,
			frameNo,
			frame: frameNo,
			lane: frameNo,
			boatNumber: frameNo,
			registrationNo: parsedRacer.registrationNo,
			racerId: parsedRacer.registrationNo,
			name: parsedRacer.name,
			playerName: parsedRacer.name,
			boatRacerName: parsedRacer.name,
			raceTime,
			decision,
			isFlying: decision === "F",
			isLate: decision === "L",
		});
	});

	return finishers;
}

function parseStartInfoFromDetailedResult($) {
	const startTable = $("table").toArray().find((table) =>
		compactText($(table).text()).includes("スタート情報") && $(table).find(".table1_boatImage1").length > 0);
	if (!startTable) return [];

	const rows = $(startTable).find(".table1_boatImage1").toArray();
	if (rows.length !== 6) return [];
	const seen = new Set();
	const startInfo = [];
	for (const [index, row] of rows.entries()) {
		const boatElement = $(row).find(".table1_boatImage1Number").first();
		const frameNo = Number(compactText(boatElement.text()));
		const colorNo = Number(boatElement.attr("class")?.match(/(?:^|\s)is-type([1-6])(?:\s|$)/)?.[1]);
		const imageNo = Number($(row).find("img").first().attr("src")?.match(/img_boat2_([1-6])\.png(?:\?|$)/)?.[1]);
		const timingText = compactText($(row).find(".table1_boatImage1TimeInner").first().text());
		const timingMatch = timingText.match(/^([FL]?\.\d{2})(?:\s+(.+))?$/);
		if (!Number.isInteger(frameNo) || frameNo < 1 || frameNo > 6 ||
			seen.has(frameNo) || colorNo !== frameNo || imageNo !== frameNo || !timingMatch) return [];
		seen.add(frameNo);
		const startTiming = normalizeStartTiming(timingMatch[1]);
		if (!startTiming) return [];
		const flag = startTiming.startsWith("F") ? "F" : startTiming.startsWith("L") ? "L" : "";
		const course = String(index + 1);
		startInfo.push({
			frameNo, frame: frameNo, lane: frameNo, boatNumber: frameNo,
			course, entryCourse: course, approachCourse: course,
			courseEvidence: "OFFICIAL_DOM_VERIFIED_6_BOATS",
			st: startTiming.replace(/^[FL]/, ""), flag,
			stDisplay: startTiming, startTiming, note: timingMatch[2] ?? "",
		});
	}
	return startInfo;
}

function parseResultWeatherFromDetailedResult($) {
	const weatherRoot = $(".weather1").first();

	if (weatherRoot.length) {
		const temperature = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-direction .weather1_bodyUnitLabelData").first().text());
		const weather = compactText(weatherRoot.find(".weather1_bodyUnit.is-weather .weather1_bodyUnitLabelTitle").first().text()) || null;
		const windSpeed = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-wind .weather1_bodyUnitLabelData").first().text());
		const windDirection = parseWindDirectionFromIconClass(weatherRoot.find(".weather1_bodyUnit.is-windDirection .weather1_bodyUnitImage").attr("class"));
		const waterTemperature = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-waterTemperature .weather1_bodyUnitLabelData").first().text());
		const waveHeight = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-wave .weather1_bodyUnitLabelData").first().text());

		if (weather || windDirection || windSpeed || waveHeight || temperature || waterTemperature) {
			return {
				weather,
				windDirection,
				windSpeed,
				waveHeight,
				temperature,
				waterTemperature,
				source: "official:owpc-html+raceresult",
			weatherKind: "result",
			};
		}
	}

	const lines = readCleanLines($("body"));
	const startIndex = lines.findIndex((line) => compactText(line).includes("水面気象情報"));

	if (startIndex < 0) {
		return null;
	}

	const scopedLines = lines.slice(startIndex, startIndex + 20).map((line) => compactText(line));
	const joined = scopedLines.join(" ");

	const temperature = joined.match(/気温\s*([\d.]+℃)/)?.[1] ?? null;
	const waterTemperature = joined.match(/水温\s*([\d.]+℃)/)?.[1] ?? null;
	const windSpeed = joined.match(/風速\s*([\d.]+m)/)?.[1] ?? null;
	const waveHeight = joined.match(/波高\s*([\d.]+cm)/)?.[1] ?? null;
	const weather = scopedLines.find((line) => /晴|曇|雨|雪/.test(line)) ?? null;

	if (!temperature && !waterTemperature && !windSpeed && !waveHeight && !weather) {
		return null;
	}

	return {
		weather,
		windDirection: null,
		windSpeed,
		waveHeight,
		temperature,
		waterTemperature,
		source: "official:owpc-html+raceresult",
			weatherKind: "result",
	};
}

function parseSimpleResultValue($, label) {
	const table = $("table").toArray().find((candidate) => {
		const text = compactText($(candidate).text());
		return text.startsWith(label) || text.includes(label);
	});

	if (!table) {
		return "";
	}

	const cells = $(table).find("td,th").toArray().map((cell) => compactText($(cell).text())).filter(Boolean);
	const labelIndex = cells.findIndex((text) => text === label || text.includes(label));

	if (labelIndex >= 0) {
		return cells.slice(labelIndex + 1).find((text) => text && text !== label) ?? "";
	}

	return cells.at(-1) ?? "";
}

function normalizeResultCombinationText($scope) {
	const combination = readNumberSetCombination($scope);
	return combination ? combination.replace(/\s+/g, "") : "";
}

export function parseDetailedResultPage(html) {
	const $ = load(html);
	const detailedResult = {};
	const finishers = parseFinishersFromDetailedResult($);
	const startInfo = parseStartInfoFromDetailedResult($);
	const resultWeatherActual = parseResultWeatherFromDetailedResult($);
	const refundsText = parseSimpleResultValue($, "返還");
	const remarksText = parseSimpleResultValue($, "備考");
	const winningMethodFromTable = parseSimpleResultValue($, "決まり手");

	const startInfoMap = new Map(startInfo.map((item) => [item.frameNo, item]));

	if (finishers.length) {
		detailedResult.finishers = finishers.map((item) => {
			const relatedStartInfo = startInfoMap.get(item.frameNo) ?? null;
			const decision = item.decision ?? (/^[1-6]$/.test(String(item.rank)) ? "" : String(item.rank));
			return {
				...item,
				...(relatedStartInfo?.course ? { course: Number(relatedStartInfo.course), courseEvidence: relatedStartInfo.courseEvidence } : {}),
				st: relatedStartInfo?.st ?? item.st ?? "",
				startTiming: relatedStartInfo?.startTiming ?? item.startTiming ?? "",
				decision,
				isFlying: decision === "F",
				isLate: decision === "L",
			};
		});
		detailedResult.finishOrder = finishers
			.filter((item) => /^[1-3]$/.test(String(item.rank)))
			.sort((left, right) => Number(left.rank) - Number(right.rank))
			.map((item) => String(item.frameNo))
			.slice(0, 3);
	}

	if (startInfo.length) {
		detailedResult.startInfo = startInfo;
		detailedResult.startInfos = startInfo;
	}

	if (resultWeatherActual) {
		detailedResult.weatherActual = resultWeatherActual;
	}

	if (winningMethodFromTable) {
		detailedResult.kimarite = winningMethodFromTable;
		detailedResult.winningMethod = winningMethodFromTable;
		detailedResult.winningMove = winningMethodFromTable;
	}

	if (refundsText) {
		detailedResult.refunds = refundsText
			.split(/[、,\s]+/)
			.map((item) => compactInlineValue(item))
			.filter(Boolean);
		detailedResult.refundText = refundsText;
	}

	if (remarksText) {
		detailedResult.remarks = remarksText;
		detailedResult.notes = remarksText;
	}

	const payoutTable = $("table").toArray().find((table) => {
		const text = compactText($(table).text());
		return text.includes("勝式") && text.includes("払戻金") && text.includes("人気");
	});

	if (!payoutTable) {
		return detailedResult;
	}

	const payoutsFull = [];

	$(payoutTable).find("tbody").each((_, body) => {
		const rows = $(body).find("tr");
		const firstRow = rows.first();
		const betType = compactText(firstRow.children("td").first().text());

		if (!betType) {
			return;
		}

		const items = [];

		rows.each((rowIndex, rowElement) => {
			const cells = $(rowElement).children("td");
			const combinationCell = rowIndex === 0 ? cells.eq(1) : cells.eq(0);
			const payoutCell = rowIndex === 0 ? cells.eq(2) : cells.eq(1);
			const popularityCell = rowIndex === 0 ? cells.eq(3) : cells.eq(2);
			const combination = normalizeResultCombinationText(combinationCell);
			const payout = normalizeMoney(payoutCell.text());

			if (!combination || !payout) {
				return;
			}

			const item = createPayoutItem(betType, combination, payout, parsePopularity(popularityCell.text()));
			if (item) {
				items.push(item);
				payoutsFull.push(item);
			}
		});

		const filteredItems = items.filter(Boolean);
		if (!filteredItems.length) {
			return;
		}

		switch (betType) {
			case "3連単":
			case "3連勝単式":
				detailedResult.payout3tan = filteredItems[0];
				break;
			case "3連複":
			case "3連勝複式":
				detailedResult.payout3fuku = filteredItems[0];
				break;
			case "2連単":
			case "2連勝単式":
				detailedResult.payout2tan = filteredItems[0];
				break;
			case "2連複":
			case "2連勝複式":
				detailedResult.payout2fuku = filteredItems[0];
				break;
			case "拡連複":
				detailedResult.payoutWide = filteredItems;
				break;
			case "単勝":
				detailedResult.payoutWin = filteredItems[0];
				break;
			case "複勝":
				detailedResult.payoutPlace = filteredItems;
				break;
			default:
				break;
		}
	});

	if (payoutsFull.length) {
		detailedResult.payouts = payoutsFull;
		detailedResult.payoutsFull = payoutsFull;
	}

	return detailedResult;
}

function createFinalOddsSnapshot(oddsPreview) {
	if (!oddsPreview) return null;
	const normalized = normalizeOddsPreview(oddsPreview, oddsPreview?.updatedAt ?? "");
	const closing = evidence => evidence?.closing === true &&
		evidence.timeKind === "cutoff" &&
		Number.isFinite(Date.parse(evidence.fetchedAt ?? "")) &&
		Number.isFinite(Date.parse(evidence.deadlineAt ?? "")) &&
		Date.parse(evidence.fetchedAt) >= Date.parse(evidence.deadlineAt);
	const three = closing(normalized.trifectaEvidence) && normalized.trifectaAll.length > 0 &&
		inspectTrifectaOdds(normalized.trifectaAll).status !== "invalid";
	const two = closing(normalized.twoTicketEvidence);
	if (!three && !two) return null;
	return {
		trifectaTop: three ? normalized.trifectaTop : [],
		exactaTop: two ? normalized.exactaTop : [],
		quinellaTop: two ? normalized.quinellaTop : [],
		trifectaAll: three ? normalized.trifectaAll : [],
		exactaAll: two ? normalized.exactaAll : [],
		quinellaAll: two ? normalized.quinellaAll : [],
		updatedAt: three ? normalized.trifectaEvidence.updatedAt : normalized.twoTicketEvidence.updatedAt,
		trifectaEvidence: three ? normalized.trifectaEvidence : undefined,
		twoTicketEvidence: two ? normalized.twoTicketEvidence : undefined,
	};
}

function attachFinalOddsToResult(result, oddsPreview) {
	if (!result || !isFinalizedResultStatus(result.status) || hasResultFinalOdds(result)) {
		return result;
	}

	const finalOdds = createFinalOddsSnapshot(oddsPreview);
	return finalOdds ? { ...result, finalOdds } : result;
}

function parseOddsPreviewPage(html, date) {
	const $ = load(html);
	const refreshText = compactText($(".tab4_refreshText").first().text());
	const updatedTime = parseTime(refreshText);
	return { updatedAt: buildJstTimestamp(date, updatedTime) };
}

function findOddsTableByLabel($, label) {
	const title = $(".title7_mainLabel")
		.filter((_, element) => compactText($(element).text()).includes(label))
		.first();

	if (!title.length) {
		return null;
	}

	const table = title.closest(".title7").nextAll(".table1").first().find("table").first();
	return table.length ? table : null;
}

function extractOddsHeaders($table, $) {
	const headers = [];
	$table.find("thead th").each((_, element) => {
		const text = compactText($(element).text());
		if (/^[1-6]$/.test(text)) {
			headers.push(text);
		}
	});

	return headers;
}

function collectTopOdds(items, limit) {
	return items
		.filter((item) => item && typeof item.combination === "string" && typeof item.odds === "string")
		.sort((left, right) => {
			const leftValue = parseOddsNumber(left.odds) ?? Number.POSITIVE_INFINITY;
			const rightValue = parseOddsNumber(right.odds) ?? Number.POSITIVE_INFINITY;
			return leftValue - rightValue;
		})
		.slice(0, limit)
		.map((item, index) => ({
			combination: item.combination,
			odds: item.odds,
			popularity: index + 1,
		}));
}

function createOddsItem(combination, odds) {
	if (!combination || !odds) {
		return null;
	}

	return {
		combination,
		odds,
	};
}

function parseOddsUpdatedAt($, date, deadlineTime) {
	const refreshText = compactText($(".tab4_refreshText").first().text());
	const refreshTime = parseTime(refreshText);
	if (refreshTime) {
		return buildJstTimestamp(date, refreshTime);
	}

	const tabTimeText = compactText($(".tab4_time").first().text());
	if (tabTimeText.includes("締切時オッズ") && deadlineTime) {
		return buildJstTimestamp(date, deadlineTime);
	}

	return null;
}

function parseTrifectaOddsTable($table, $) {
	const headers = extractOddsHeaders($table, $);
	if (!headers.length) {
		return [];
	}

	const items = [];

	$table.find("tbody").each((_, bodyElement) => {
		const activeSecond = Array.from({ length: headers.length }, () => null);

		$(bodyElement).find("tr").each((__, rowElement) => {
			const cells = $(rowElement).children("td").toArray();
			let cellIndex = 0;

			for (let groupIndex = 0; groupIndex < headers.length; groupIndex += 1) {
				let secondBoat = activeSecond[groupIndex]?.value ?? null;

				if (!secondBoat) {
					const secondCell = cells[cellIndex];
					if (!secondCell) {
						break;
					}

					secondBoat = compactText($(secondCell).text());
					const rowspan = Number.parseInt($(secondCell).attr("rowspan") ?? "1", 10);
					activeSecond[groupIndex] = {
						value: secondBoat,
						remaining: Number.isFinite(rowspan) ? rowspan : 1,
					};
					cellIndex += 1;
				}

				const thirdCell = cells[cellIndex];
				const oddsCell = cells[cellIndex + 1];
				cellIndex += 2;

				if (!thirdCell || !oddsCell) {
					break;
				}

				const firstBoat = headers[groupIndex];
				const thirdBoat = compactText($(thirdCell).text());
				const odds = compactText($(oddsCell).text());
				if (firstBoat && secondBoat && thirdBoat && odds) {
					items.push(createOddsItem(`${firstBoat}-${secondBoat}-${thirdBoat}`, odds));
				}

				if (activeSecond[groupIndex]) {
					activeSecond[groupIndex].remaining -= 1;
					if (activeSecond[groupIndex].remaining <= 0) {
						activeSecond[groupIndex] = null;
					}
				}
			}
		});
	});

	return items.filter(Boolean);
}

function parseExactaLikeOddsTable($table, $, betType) {
	const headers = extractOddsHeaders($table, $);
	if (!headers.length) {
		return [];
	}

	const items = [];
	$table.find("tbody tr").each((_, rowElement) => {
		const cells = $(rowElement).children("td").toArray();
		for (let pairIndex = 0; pairIndex < headers.length; pairIndex += 1) {
			const boatCell = cells[pairIndex * 2];
			const oddsCell = cells[pairIndex * 2 + 1];
			if (!boatCell || !oddsCell) {
				continue;
			}

			const firstBoat = headers[pairIndex];
			const secondBoat = compactText($(boatCell).text());
			const odds = compactText($(oddsCell).text());
			if (!firstBoat || !secondBoat || !odds) {
				continue;
			}

			const combination =
				betType === "2連複"
					? [firstBoat, secondBoat].sort((left, right) => Number(left) - Number(right)).join("=")
					: `${firstBoat}-${secondBoat}`;
			items.push(createOddsItem(combination, odds));
		}
	});

	const deduped = new Map();
	for (const item of items.filter(Boolean)) {
		if (!deduped.has(item.combination)) {
			deduped.set(item.combination, item);
		}
	}

	return Array.from(deduped.values());
}

export function parseOddsPage(html, { date, deadlineTime, betType }) {
	const $ = load(html);
	const updatedAt = parseOddsUpdatedAt($, date, deadlineTime);
	const displayLabel = compactText($(".tab4_time").first().text());
	const closing = displayLabel.includes("締切時オッズ");
	const officialTime = parseTime(compactText($(".tab4_refreshText").first().text()));
	const updatedAtKind = officialTime ? "official-display" : closing && updatedAt ? "deadline-derived" : "unknown";

	if (betType === "3連単") {
		const table = findOddsTableByLabel($, "3連単オッズ");
		return {
			items: table ? parseTrifectaOddsTable(table, $) : [],
			updatedAt, displayLabel, closing, updatedAtKind,
		};
	}

	return {
		items: {
			exacta: (() => {
				const table = findOddsTableByLabel($, "2連単オッズ");
				return table ? parseExactaLikeOddsTable(table, $, "2連単") : [];
			})(),
			quinella: (() => {
				const table = findOddsTableByLabel($, "2連複オッズ");
				return table ? parseExactaLikeOddsTable(table, $, "2連複") : [];
			})(),
		},
		updatedAt, displayLabel, closing, updatedAtKind,
	};
}

function mergeUpdatedAt(...values) {
	for (const value of values) {
		if (value) {
			return value;
		}
	}

	return null;
}

function mergeVenueWeather(baseWeatherActual, officialWeatherActual, generatedAt, source) {
	// Weather values and their provenance are indivisible. Never combine old and new snapshots.
	const chosen = hasResolvedWeatherActual(officialWeatherActual) ? officialWeatherActual : baseWeatherActual;
	return normalizeWeatherActual(chosen, generatedAt, source);
}

export function selectRaceWeather(previous, current, date, raceNo, deadlineTime) {
	const deadline = Date.parse(buildJstTimestamp(date, deadlineTime) ?? "");
	const quality = (weather) => {
		if (weather?.weatherKind !== "race-beforeinfo" || weather.weatherDate !== date || Number(weather.requestedRaceNo) !== Number(raceNo)) return 0;
		const fetched = Date.parse(weather.fetchedAt ?? "");
		if (!Number.isFinite(deadline) || !Number.isFinite(fetched) || fetched >= deadline || String(weather.fetchedAt).slice(0,10) !== date) return 0;
		const ref = Number(weather.referenceRaceNo);
		const observed = Date.parse(weather.observedAt ?? "");
		if (Number.isFinite(observed) && (observed > fetched || observed >= deadline)) return 0;
		if (ref === Number(raceNo)) return 3;
		if (ref >= 1 && ref < Number(raceNo)) return 2;
		if (!ref && Number.isFinite(observed)) return 1;
		return 0;
	};
	// Preserve pre-cutoff race/earlier-race/current-clock evidence through archived refreshes.
	if (quality(previous) > quality(current)) return previous;
	if (quality(previous) > 0 && quality(previous) === quality(current) && Date.parse(previous.fetchedAt) > Date.parse(current.fetchedAt)) return previous;
	return hasResolvedWeatherActual(current) ? current : previous;
}

export function mergeOddsIntoRace(baseOddsPreview, officialOddsPreview, generatedAt) {
	const base = normalizeOddsPreview(baseOddsPreview, generatedAt);
	if (!officialOddsPreview) return base;
	const official = normalizeOddsPreview(officialOddsPreview, generatedAt);
	// The rows, timestamp and provenance for a ticket are selected as a unit.
	const newQuality = inspectTrifectaOdds(official.trifectaAll);
	const oldQuality = inspectTrifectaOdds(base.trifectaAll);
	const oldAt = Date.parse(base.trifectaEvidence?.updatedAt ?? "");
	const newAt = Date.parse(official.trifectaEvidence?.updatedAt ?? "");
	const older = Number.isFinite(oldAt) && Number.isFinite(newAt) && newAt < oldAt;
	const takeThree = official.trifectaAll.length > 0 && !older &&
		(!base.trifectaAll.length || (newQuality.status !== "invalid" &&
			(newQuality.unique >= oldQuality.unique || oldQuality.status === "invalid")));
	const three = takeThree ? official : base;
	const takeTwo = official.exactaAll.length > 0 && official.quinellaAll.length > 0;
	const two = takeTwo ? official : base;
	const previousPre = choosePreTrifecta(base);
	const nextPre = choosePreTrifecta(three);
	const retained = nextPre ?? previousPre;
	return {
		trifectaAll: three.trifectaAll,
		trifectaTop: three.trifectaTop,
		exactaAll: two.exactaAll, exactaTop: two.exactaTop,
		quinellaAll: two.quinellaAll, quinellaTop: two.quinellaTop,
		updatedAt: three.trifectaEvidence?.updatedAt ?? three.updatedAt ?? null,
		trifectaEvidence: three.trifectaEvidence,
		twoTicketEvidence: two.twoTicketEvidence,
		sourceObservations: [
			...(three.sourceObservations ?? []).filter(item => item?.url === three.trifectaEvidence?.sourceUrl),
			...(two.sourceObservations ?? []).filter(item => item?.url === two.twoTicketEvidence?.sourceUrl),
		],
		preCutoffTrifecta: verifiedPreTrifecta(three.trifectaAll, three.trifectaEvidence) ? undefined : retained,
	};
}


function enrichRaceTitles(races, titleMap) {
	return races.map((race) => {
		const officialTitle = titleMap.get(race.raceNo);
		return {
			...race,
			title: officialTitle?.title ?? race.title ?? `${race.raceNo}R`,
			deadlineTime: officialTitle?.deadlineTime ?? race.deadlineTime,
		};
	});
}

async function fetchRaceTitles(venue, timestamps, raceNumbers = RACE_NUMBERS, fetchHtml = fetchOfficialHtml) {
	const results = await Promise.all(
		raceNumbers.map(async (raceNo) => {
			const html = await fetchHtml(OFFICIAL_ENDPOINTS.venueRaceCard(venue.venueCode, timestamps.dateKey, raceNo));
			if (!html) {
				return null;
			}

			const raceListInfo = parseRaceListPage(html, raceNo);
			const deadline = raceListInfo.deadlines.find((item) => item.raceNo === raceNo)?.deadlineTime ?? null;
			return {
				raceNo,
				title: raceListInfo.selectedRaceTitle,
				deadlineTime: deadline,
				racers: raceListInfo.racers,
			};
		}),
	);

	return results.filter(Boolean);
}

export async function fetchRaceOdds(venue, raceNo, { timestamps, deadlineTime, fetchHtml = fetchOfficialHtml, observation }) {
	const oddsUrls = [OFFICIAL_ENDPOINTS.venueOdds(venue.venueCode, timestamps.dateKey, raceNo), OFFICIAL_ENDPOINTS.venueOdds2tf(venue.venueCode, timestamps.dateKey, raceNo)];
	const responses = await Promise.all(oddsUrls.map(async url => {
		const html = await fetchHtml(url);
		const observed = observation?.(url);
		return { html, fetchedAt: html ? (observation ? observed?.fetchedAt : getJstTimestampParts(timestamps.date).generatedAt) : undefined };
	}));
	const [trifectaHtml, twoTicketHtml] = responses.map(row => row.html);
	// The fast path never combines an old/missing ticket page with fresh timestamps.
	if (observation && (!trifectaHtml || !twoTicketHtml)) return null;

	if (!trifectaHtml && !twoTicketHtml) {
		return null;
	}

	const trifecta = trifectaHtml
		? parseOddsPage(trifectaHtml, { date: timestamps.date, deadlineTime, betType: "3連単" })
		: { items: [], updatedAt: null };
	const twoTicket = twoTicketHtml
		? parseOddsPage(twoTicketHtml, { date: timestamps.date, deadlineTime, betType: "2連単・2連複" })
		: { items: { exacta: [], quinella: [] }, updatedAt: null };

	const trifectaAll = normalizeOddsItems(trifecta.items);
    const exactaAll = normalizeOddsItems(twoTicket.items.exacta);
    const quinellaAll = normalizeOddsItems(twoTicket.items.quinella);
    const updatedAt = trifecta.updatedAt;
	const deadlineAt = buildJstTimestamp(timestamps.date, deadlineTime);
	const evidence = (parsed, index, rows) => {
		if (!responses[index].html || !rows.length) return undefined;
		const value = {
			source: index === 0 ? "official:owpc-html+odds3t" : "official:owpc-html+odds2tf",
			sourceUrl: oddsUrls[index], fetchedAt: responses[index].fetchedAt,
			updatedAt: parsed.updatedAt, updatedAtKind: parsed.updatedAtKind ?? "unknown",
			displayLabel: parsed.displayLabel ?? "", closing: Boolean(parsed.closing), deadlineAt,
			...(index === 0 ? { quality: inspectTrifectaOdds(rows) } : {}),
		};
		return { ...value, timeKind: classifyOddsEvidence(value) };
	};
	const trifectaEvidence = evidence(trifecta, 0, trifectaAll);
	const twoTicketEvidence = evidence(twoTicket, 1, [...exactaAll, ...quinellaAll]);
	const sourceObservations = observation ? oddsUrls.map(url=>observation(url)) : undefined;
	if (observation && (!sourceObservations.every(Boolean) ||
		![trifecta.updatedAt,twoTicket.updatedAt].every((stamp,i)=>Number.isFinite(Date.parse(stamp??"")) &&
			Date.parse(stamp)<=Date.parse(sourceObservations[i].fetchedAt) &&
			Date.parse(stamp)<deadlineEpoch(timestamps.date,deadlineTime)))) return null;
	if (sourceObservations) sourceObservations.forEach((item,i)=>{
		sourceObservations[i]={...item,updatedAt:i===0?trifecta.updatedAt:twoTicket.updatedAt};
	});

return {
	raceNo,
	oddsPreview: {
		trifectaTop: collectTopOdds(trifectaAll, 5),
		exactaTop: collectTopOdds(exactaAll, 3),
		quinellaTop: collectTopOdds(quinellaAll, 3),
		trifectaAll,
		exactaAll,
		quinellaAll,
		updatedAt,
		trifectaEvidence, twoTicketEvidence,
		...(sourceObservations ? { sourceObservations } : {}),
	},
};
}

function normalizeStartTiming(value) {
	const normalized = String(value ?? "").normalize("NFKC").replace(/\s+/gu,"").toUpperCase();
	const match = normalized.match(/^([FL]?)(?:0)?\.(\d{2})$/u);
	return match ? match[1] + "." + match[2] : "";
}

function readBoatFrameNumberFromElement($, element, fallbackFrame) {
	if (!element) {
		return fallbackFrame;
	}

	const scope = $(element);
	const attrText = scope
		.find("*")
		.addBack()
		.toArray()
		.map((node) =>
			[
				$(node).attr("class"),
				$(node).attr("alt"),
				$(node).attr("title"),
				$(node).attr("src"),
			]
				.filter(Boolean)
				.join(" "),
		)
		.join(" ");

	const attrMatch = attrText.match(/(?:boat|Boat|BOAT|boatrace|number|Number|num|Num|waku|frame|is-boat|boatColor)[^0-9]*([1-6])(?:\D|$)/);
	if (attrMatch) {
		return Number.parseInt(attrMatch[1], 10);
	}

	const text = compactInlineValue(scope.text());
	const textMatch = text.match(/^[1-6]$/);
	if (textMatch) {
		return Number.parseInt(textMatch[0], 10);
	}

	return fallbackFrame;
}

function dedupeStartExhibitionRows(rows) {
	const rowMap = new Map();

	for (const row of rows) {
		const frameNo = Number(row?.frameNo ?? row?.frame);
		if (!Number.isFinite(frameNo) || frameNo < 1 || frameNo > 6) {
			continue;
		}

		if (!rowMap.has(frameNo)) {
			rowMap.set(frameNo, {
				...row,
				frame: frameNo,
				frameNo,
				lane: frameNo,
				boatNumber: frameNo,
			});
		}
	}

	return Array.from(rowMap.values()).sort((left, right) => left.frameNo - right.frameNo);
}

export function parseStartExhibitionRowsFromBeforeInfo($) {
	const rows = [];
	// The official start-exhibition graphic identifies the boat inside each lane.
	// In a complete six-lane graphic, lane position (not boat number) is the course.
	// Limit the selector to the start-exhibition table; never read result graphics.
	const graphicTables = $("table").toArray().filter(table => {
		const content = compactText($(table).text());
		return content.includes("コース") && content.includes("並び") && content.includes("ST") && !content.includes("展示タイム")
			&& $(table).find(".table1_boatImage1Number").length > 0;
	});
	for (const table of graphicTables) {
		const graphics = $(table).find(".table1_boatImage1").toArray();
		const parsed = graphics.map((graphic,index) => {
			const frame = parseFrameLine($(graphic).find(".table1_boatImage1Number").first().text());
			const startTiming = normalizeStartTiming($(graphic).find(".table1_boatImage1Time").first().text());
			const parentRow = $(graphic).closest("tr");
			const explicitCourse = parentRow.children("td,th").toArray().filter(cell => !$(cell).find(".table1_boatImage1").length)
				.map(cell => parseFrameLine($(cell).text())).find(Boolean);
			return { frame, startTiming, explicitCourse, index };
		});
		const complete = parsed.length === 6 && parsed.every(row => row.frame) && new Set(parsed.map(row=>row.frame)).size === 6;
		const seen = new Set();
		const extracted = [];
		for (const row of parsed) {
			if (!row.frame || seen.has(row.frame)) continue;
			seen.add(row.frame);
			const course = row.explicitCourse ?? (complete ? row.index + 1 : null);
			if (!course && !row.startTiming) continue;
			extracted.push({frame:row.frame,frameNo:row.frame,lane:row.frame,boatNumber:row.frame,course:course?String(course):"",entryCourse:course?String(course):"",approachCourse:course?String(course):"",startTiming:row.startTiming,stDisplay:row.startTiming,source:"official:owpc-html+beforeinfo"});
		}
		if (extracted.length) return dedupeStartExhibitionRows(extracted);
	}


	const startTable = $("table").toArray().find((table) => {
		const text = compactText($(table).text());
		return text.includes("コース") && text.includes("並び") && text.includes("ST") && !text.includes("展示タイム");
	});

	if (startTable) {
		$(startTable).find("tbody tr, tr").each((index, rowElement) => {
			const row = $(rowElement);
			const cells = row.children("td,th").toArray();

			const course = cells
				.map((cell) => normalizeZenkakuDigits(compactInlineValue($(cell).text())))
				.find((text) => /^[1-6]$/.test(text));

			const startTiming =
				cells.map((cell) => normalizeStartTiming($(cell).text())).find(Boolean) ??
				normalizeStartTiming(row.text());

			if (!course) return;

			const boatCell =
				cells.find((cell) => {
					const attrText = $(cell)
						.find("*")
						.addBack()
						.toArray()
						.map((node) =>
							[
								$(node).attr("class"),
								$(node).attr("alt"),
								$(node).attr("title"),
								$(node).attr("src"),
							]
								.filter(Boolean)
								.join(" "),
						)
						.join(" ");

					return /boat|Boat|BOAT|number|Number|num|Num|waku|frame|is-boat|boatColor/.test(attrText);
				}) ?? null;

			const frame = readBoatFrameNumberFromElement($, boatCell, null);
			if (!frame) return;

			rows.push({
				frame,
				frameNo: frame,
				lane: frame,
				boatNumber: frame,
				course,
				entryCourse: course,
				approachCourse: course,
				stDisplay: startTiming,
				startTiming,
			});
		});
	}

	if (rows.length) {
		return dedupeStartExhibitionRows(rows);
	}

	// Text-only fallback has no boat identity in the graphic. Do not infer frame from row order.
	return [];
}

function parseExhibitionRowsFromBeforeInfo($) {
	const rows = [];
	const startExhibitionMap = new Map(
		parseStartExhibitionRowsFromBeforeInfo($).map((item) => [item.frameNo, item]),
	);

	const beforeInfoTable = $("table").toArray().find((table) => {
		const text = compactText($(table).text());
		return text.includes("ボートレーサー") && text.includes("展示") && text.includes("チルト");
	});

	if (!beforeInfoTable) {
		return rows;
	}

	$(beforeInfoTable).find("tbody tr").each((index, rowElement) => {
		const row = $(rowElement);
		const cells = row.children("td,th").toArray();
		const racerCellIndex = cells.findIndex((cell) => $(cell).find('a[href*="racersearch"], a[href*="profile"]').length > 0);

		if (racerCellIndex < 0) {
			return;
		}

		const frame = parseFrameLine($(cells[0]).text());
		if (!frame) return;
		const name = compactText($(cells[racerCellIndex]).find('a[href*="racersearch"], a[href*="profile"]').first().text()) || `枠${frame}`;
		const afterRacerCells = cells.slice(racerCellIndex + 1).map((cell) => compactText($(cell).text()));
		const exhibitionTime = afterRacerCells.find((text) => /^\d\.\d{2}$/.test(text)) ?? "";
		const weight = afterRacerCells.find((text) => /^\d{2}\.\d(?:kg)?$/.test(text)) ?? "";
		const tilt = afterRacerCells.find((text) => {
			const normalized = text.replace(/^\+/, "");
			if (!/^-?\d+\.\d$/.test(normalized)) {
				return false;
			}

			const value = Number(normalized);
			return Number.isFinite(value) && value >= -0.5 && value <= 3;
		}) ?? "";
		const partsExchange = row.find("li").toArray().map((element) => compactText($(element).text())).filter(Boolean).join("、");
		const startInfo = startExhibitionMap.get(frame) ?? null;
		const course = startInfo?.course ?? "";
		const startTiming = startInfo?.startTiming ?? startInfo?.stDisplay ?? "";

		rows.push({
			frame,
			frameNo: frame,
			lane: frame,
			boatNumber: frame,
			name,
			playerName: name,
			boatRacerName: name,
			exhibitionTime,
			displayTime: exhibitionTime,
			time: exhibitionTime,
			weight,
			tilt,
			stDisplay: startTiming,
			startTiming,
			course,
			entryCourse: course,
			approachCourse: course,
			source: "official:owpc-html+beforeinfo",
			evaluation: "unknown",
			memo: partsExchange ? `部品交換: ${partsExchange}` : "",
			partsExchange,
		});
	});

	return rows.filter((row) =>
		Boolean(
			row.exhibitionTime ||
			row.tilt ||
			row.startTiming ||
			row.course ||
			row.partsExchange
		),
	);
}

function parseBeforeInfoPage(html, { date, raceNo, deadlineTime, fallbackUpdatedAt, source, sourceUrl, fetchedAt }) {
	const $ = load(html);
	// The deadline is not a weather observation time.

	return {
		raceNo,
		exhibitions: parseExhibitionRowsFromBeforeInfo($),
		startExhibition: parseStartExhibitionRowsFromBeforeInfo($).map(row => ({...row,source,sourceUrl,fetchedAt})),
		source,
		sourceUrl,
		fetchedAt,
		weatherActual: parseVenueWeatherPage(html, {
			date,
			requestedRaceNo: raceNo,
			weatherKind: "race-beforeinfo",
			source,
			sourceUrl,
			fetchedAt,
		}),
	};
}

export function parseVenueWeatherPage(html, { date, requestedRaceNo, weatherKind, source, sourceUrl, fetchedAt }) {
	const $ = load(html);
	const weatherRoot = $(".weather1").first();
	if (!weatherRoot.length) {
		return null;
	}

	const title = compactText(weatherRoot.find(".weather1_title").first().text());
	const atRaceNo = parseRaceNoFromTitle(title);
	const clock = title.normalize("NFKC").match(/(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)\s*現在/u);
	const observedAt = clock && String(fetchedAt).slice(0,10) === date ? buildJstTimestamp(date, clock[1].padStart(2,"0") + ":" + clock[2]) : undefined;
	const safeObservedAt = observedAt && Date.parse(observedAt) <= Date.parse(fetchedAt) ? observedAt : undefined;
	const temperature = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-direction .weather1_bodyUnitLabelData").first().text());
	const weather = compactText(weatherRoot.find(".weather1_bodyUnit.is-weather .weather1_bodyUnitLabelTitle").first().text()) || null;
	const windSpeed = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-wind .weather1_bodyUnitLabelData").first().text());
	const windDirection = parseWindDirectionFromIconClass(weatherRoot.find(".weather1_bodyUnit.is-windDirection .weather1_bodyUnitImage").attr("class"));
	const waterTemperature = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-waterTemperature .weather1_bodyUnitLabelData").first().text());
	const waveHeight = parseMeasurement(weatherRoot.find(".weather1_bodyUnit.is-wave .weather1_bodyUnitLabelData").first().text());

	if (!weather && !windDirection && !windSpeed && !waveHeight && !temperature && !waterTemperature) {
		return null;
	}

	return {
		weather,
		windDirection,
		windSpeed,
		waveHeight,
		temperature,
		waterTemperature,
		source,
		sourceUrl,
		fetchedAt,
		weatherKind,
		weatherDate: date,
		observedAt: safeObservedAt,
		requestedRaceNo,
		referenceRaceNo: atRaceNo ?? undefined,
		weatherDisplayLabel: title || undefined,
	};
}

async function fetchRaceBeforeInfo(venue, raceNo, { timestamps, deadlineTime, fallbackUpdatedAt, fetchHtml = fetchOfficialHtml }) {
	const sourceUrl = OFFICIAL_ENDPOINTS.venueBeforeInfo(venue.venueCode, timestamps.dateKey, raceNo);
	const html = await fetchHtml(sourceUrl);
	if (!html) {
		return null;
	}

	return parseBeforeInfoPage(html, {
		date: timestamps.date,
		raceNo,
		deadlineTime,
		fallbackUpdatedAt,
		source: "official:owpc-html+beforeinfo",
		sourceUrl,
		fetchedAt: getJstTimestampParts(timestamps.date).generatedAt,
	});
}

async function readExistingVenueExtrasFeed(timestamps) {
	try {
		const raw = await readFile(path.join(outputDirectory, "venue-extras.generated.json"), "utf8");
		const feed = JSON.parse(raw);
		return feed?.date === timestamps.date ? feed : null;
	} catch {
		return null;
	}
}

async function fetchVenueWeather(venue, { timestamps, fallbackVenue }) {
	const targetRaceNo = venue.currentRaceNo ?? fallbackVenue?.races?.at(-1)?.raceNo ?? 12;
	const sourceUrl = OFFICIAL_ENDPOINTS.venueBeforeInfo(venue.venueCode, timestamps.dateKey, targetRaceNo);
	const html = await fetchOfficialHtml(sourceUrl);
	if (!html) return null;
	return parseVenueWeatherPage(html, {
		date: timestamps.date,
		requestedRaceNo: targetRaceNo,
		weatherKind: "venue-reference",
		source: "official:owpc-html+odds+venue-weather",
		sourceUrl,
		fetchedAt: getJstTimestampParts(timestamps.date).generatedAt,
	});
}

function mergeOddsPreview(baseOddsPreview, officialOddsPreview) {
	if (!officialOddsPreview) {
		return baseOddsPreview ?? null;
	}

	return {
		...(baseOddsPreview ?? {}),
		...officialOddsPreview,
	};
}

function resultNotesAfterMerge(baseResult, officialResult, {
	expectedDate, expectedVenueCode, expectedRaceNo, preservePendingNote,
}) {
	const notes = officialResult.notes ?? officialResult.remarks ?? baseResult?.notes;
	if (preservePendingNote || baseResult?.notes !== "締切前のため結果未確定" || notes !== baseResult.notes ||
		!["confirmed", "finished"].includes(officialResult.status) ||
		!Array.isArray(officialResult.finishOrder) || officialResult.finishOrder.length !== 3 ||
		new Set(officialResult.finishOrder.map(String)).size !== 3 ||
		!officialResult.finishOrder.every((boat) => /^[1-6]$/.test(String(boat)))) return notes;
	try {
		let previousIdentity = null;
		// A contradictory/malformed old URL must never fall through to the missing-URL path.
		if (baseResult.sourceUrl !== undefined && baseResult.sourceUrl !== null && baseResult.sourceUrl !== "") {
			const previousUrl = new URL(baseResult.sourceUrl);
			const dateKey = previousUrl.searchParams.get("hd");
			const venue = previousUrl.searchParams.get("jcd");
			const raceNo = previousUrl.pathname === "/owpc/pc/race/resultlist"
				? expectedRaceNo : Number(previousUrl.searchParams.get("rno"));
			if (previousUrl.protocol !== "https:" || previousUrl.hostname !== "www.boatrace.jp" ||
				previousUrl.username || previousUrl.password ||
				!["/owpc/pc/race/raceresult", "/owpc/pc/race/resultlist"].includes(previousUrl.pathname) ||
				!/^\d{8}$/.test(dateKey ?? "") || !/^(0[1-9]|1[0-9]|2[0-4])$/.test(venue ?? "") ||
				!Number.isInteger(raceNo) || raceNo < 1 || raceNo > 12 ||
				(expectedRaceNo !== null && raceNo !== expectedRaceNo)) return notes;
			previousIdentity = { date: `${dateKey.slice(0, 4)}-${dateKey.slice(4, 6)}-${dateKey.slice(6, 8)}`, venue, raceNo };
		}
		const hasContext = expectedDate !== null || expectedVenueCode !== null;
		const identity = hasContext
			? { date: expectedDate, venue: expectedVenueCode, raceNo: expectedRaceNo }
			: previousIdentity;
		if (!identity || !/^\d{4}-\d{2}-\d{2}$/.test(identity.date ?? "") ||
			!Number.isFinite(Date.parse(`${identity.date}T00:00:00Z`)) ||
			new Date(`${identity.date}T00:00:00Z`).toISOString().slice(0, 10) !== identity.date ||
			!/^(0[1-9]|1[0-9]|2[0-4])$/.test(identity.venue ?? "") ||
			!Number.isInteger(identity.raceNo) || identity.raceNo < 1 || identity.raceNo > 12 ||
			previousIdentity && (previousIdentity.date !== identity.date || previousIdentity.venue !== identity.venue ||
				previousIdentity.raceNo !== identity.raceNo)) return notes;
		const validTime = (value) => typeof value === "string" &&
			/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
			Number.isFinite(Date.parse(value)) &&
			new Date(`${value.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) === value.slice(0, 10);
		const previousTimes = [baseResult.fetchedAt, baseResult.finalizedAt].filter((value) => value !== undefined && value !== null && value !== "");
		if (!validTime(officialResult.fetchedAt) || previousTimes.some((value) => !validTime(value)) ||
			Date.parse(officialResult.fetchedAt) < Date.parse(`${identity.date}T00:00:00+09:00`) ||
			Date.parse(officialResult.fetchedAt) < Math.max(0, ...previousTimes.map(Date.parse))) return notes;
		// Expected identity comes from the caller or a validated old URL, never the candidate URL.
		// Check chronology above separately so equal-time replay remains idempotent.
		return hasOfficialResultIdentity({ raceNo: identity.raceNo, result: officialResult }, identity.date, identity.venue)
			? undefined : notes;
	} catch { return notes; }
}

export function mergeRaceResult(baseResult, officialResult, { expectedDate = null, expectedVenueCode = null, expectedRaceNo = null, preservePendingNote = false } = {}) {
	if (!officialResult) {
		return baseResult ?? null;
	}
	if (["cancelled", "canceled", "no-race", "invalid"].includes(String(officialResult.status))) {
		return officialResult;
	}
	const baseOrder = Array.isArray(baseResult?.finishOrder) ? baseResult.finishOrder.map(String).slice(0, 3) : [];
	const officialOrder = Array.isArray(officialResult.finishOrder) ? officialResult.finishOrder.map(String).slice(0, 3) : [];
	const sameOrder = officialOrder.length < 3 || baseOrder.join("-") === officialOrder.join("-");
	const hasPayoutValue = (value) => Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== "";
	const payoutChanged = ["payout3tan", "payout2tan", "payout3fuku", "payout2fuku", "payoutWide", "payoutWin", "payoutPlace", "payouts", "payoutsFull"]
		.some((field) => hasPayoutValue(officialResult[field]) && hasPayoutValue(baseResult?.[field]) &&
			!isDeepStrictEqual(officialResult[field], baseResult[field]));
	const basePayoutResult = sameOrder && !payoutChanged ? baseResult : null;
	const transientAfterConfirmed = baseOrder.length === 3 &&
		(baseResult?.status === "confirmed" || baseResult?.status === "finished") &&
		officialOrder.length < 3 &&
		!["cancelled", "canceled", "no-race", "invalid"].includes(String(officialResult.status));
	if (transientAfterConfirmed) {
		const preservedNotes = officialResult.notes === "締切前のため結果未確定" ||
			/未取得|未公開|確認中/.test(String(officialResult.notes ?? ""))
			? baseResult.notes : officialResult.notes ?? baseResult.notes;
		return { ...mergeRaceResult(baseResult, {
			...officialResult,
			status: baseResult.status,
			finishOrder: baseResult.finishOrder,
			source: baseResult.source,
			sourceUrl: baseResult.sourceUrl,
			fetchedAt: baseResult.fetchedAt,
			startInfo: baseResult.startInfo,
			startInfos: baseResult.startInfos,
			notes: preservedNotes,
		}, { expectedDate, expectedVenueCode, expectedRaceNo, preservePendingNote: true }), notes: preservedNotes };
	}

	const baseStartInfos = baseResult?.startInfos?.length ? baseResult.startInfos : baseResult?.startInfo ?? [];
	const candidateStartInfos = officialResult.startInfos?.length ? officialResult.startInfos : officialResult.startInfo ?? [];
	const startFieldsAgree = !officialResult.startInfos?.length || !officialResult.startInfo?.length ||
		isDeepStrictEqual(officialResult.startInfos, officialResult.startInfo);
	let trustworthyStartCorrection = false;
	if (baseOrder.length === 3 && ["confirmed", "finished"].includes(String(baseResult?.status)) &&
		["confirmed", "finished"].includes(String(officialResult.status)) && officialOrder.length === 3 &&
		candidateStartInfos.length && startFieldsAgree) {
		try {
			const baseUrl = new URL(String(baseResult.sourceUrl ?? ""));
			const raceNo = Number(baseUrl.searchParams.get("rno"));
			const date = baseUrl.searchParams.get("hd");
			const venueCode = baseUrl.searchParams.get("jcd");
			trustworthyStartCorrection = baseUrl.hostname === "www.boatrace.jp" &&
				baseUrl.pathname === "/owpc/pc/race/raceresult" && Number.isInteger(raceNo) && raceNo >= 1 && raceNo <= 12 &&
				/^\d{8}$/.test(date ?? "") && Boolean(venueCode) &&
				hasOfficialResultIdentity({ raceNo, result: officialResult },
					`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, venueCode, baseResult);
			// The result-list and detail pages can share one fetch timestamp. A fully
			// verified detail DOM may supply ST even when the list already says confirmed.
		if (!trustworthyStartCorrection && baseUrl.pathname === "/owpc/pc/race/resultlist" &&
			Number.isInteger(expectedRaceNo) && expectedRaceNo >= 1 && expectedRaceNo <= 12 &&
				hasVerifiedSixBoatStartInfo(officialResult) && baseOrder.join("-") === officialOrder.join("-")) {
				const detailUrl = new URL(String(officialResult.sourceUrl ?? ""));
				const detailAt = Date.parse(String(officialResult.fetchedAt ?? ""));
				const listAt = Date.parse(String(baseResult.fetchedAt ?? ""));
				trustworthyStartCorrection = detailUrl.protocol === "https:" &&
					detailUrl.hostname === "www.boatrace.jp" && detailUrl.pathname === "/owpc/pc/race/raceresult" &&
					detailUrl.searchParams.get("hd") === baseUrl.searchParams.get("hd") &&
					detailUrl.searchParams.get("jcd") === baseUrl.searchParams.get("jcd") &&
					Number(detailUrl.searchParams.get("rno")) === expectedRaceNo &&
					Number.isFinite(detailAt) && Number.isFinite(listAt) && detailAt >= listAt &&
					String(officialResult.source ?? "").startsWith("official:owpc-html+raceresult");
			}
		} catch { /* A missing or malformed race identity cannot authorize an ST change. */ }
	}
	const baseConfirmed = baseOrder.length === 3 && ["confirmed", "finished"].includes(String(baseResult?.status));
	const startInfos = baseConfirmed
		? trustworthyStartCorrection ? candidateStartInfos : baseStartInfos
		: startFieldsAgree && candidateStartInfos.length ? candidateStartInfos : baseStartInfos;
	const finishers = officialResult.finishers?.length ? officialResult.finishers.map((item) => {
		if (!baseConfirmed || trustworthyStartCorrection) return item;
		const verifiedBase = hasVerifiedSixBoatStartInfo(baseResult) && sameOrder
			? baseResult.finishers?.find((previous) => Number(previous.frameNo) === Number(item.frameNo)) : null;
		const { course, courseEvidence, st, startTiming, ...withoutUnverifiedStart } = item;
		return verifiedBase
			? { ...withoutUnverifiedStart, course: verifiedBase.course, courseEvidence: verifiedBase.courseEvidence,
				st: verifiedBase.st, startTiming: verifiedBase.startTiming }
			: { ...withoutUnverifiedStart, st: "", startTiming: "" };
	}) : baseResult?.finishers ?? [];
	const payouts = officialResult.payouts?.length
		? officialResult.payouts
		: officialResult.payoutsFull?.length
			? officialResult.payoutsFull
		: basePayoutResult?.payouts?.length
				? basePayoutResult.payouts
				: basePayoutResult?.payoutsFull ?? [];

	return {
		...(baseResult ?? {}),
		...officialResult,
		finishOrder: officialResult.finishOrder?.length ? officialResult.finishOrder : baseResult?.finishOrder ?? [],
		finishers,
		startInfo: startInfos,
		startInfos,
		payout3tan: officialResult.payout3tan ?? basePayoutResult?.payout3tan ?? null,
		payout2tan: officialResult.payout2tan ?? basePayoutResult?.payout2tan ?? null,
		payout3fuku: officialResult.payout3fuku ?? basePayoutResult?.payout3fuku ?? null,
		payout2fuku: officialResult.payout2fuku ?? basePayoutResult?.payout2fuku ?? null,
		payoutWide: officialResult.payoutWide ?? basePayoutResult?.payoutWide ?? null,
		payoutWin: officialResult.payoutWin ?? basePayoutResult?.payoutWin ?? null,
		payoutPlace: officialResult.payoutPlace ?? basePayoutResult?.payoutPlace ?? null,
		payouts,
		payoutsFull: officialResult.payoutsFull?.length ? officialResult.payoutsFull : basePayoutResult?.payoutsFull ?? [],
		refunds: officialResult.refunds?.length ? officialResult.refunds : basePayoutResult?.refunds ?? [],
		refundText: officialResult.refundText ?? basePayoutResult?.refundText,
		remarks: officialResult.remarks ?? baseResult?.remarks,
		notes: resultNotesAfterMerge(baseResult, officialResult, { expectedDate, expectedVenueCode, expectedRaceNo, preservePendingNote }),
		winningMove: officialResult.winningMove ?? officialResult.winningMethod ?? officialResult.kimarite ?? baseResult?.winningMove ?? baseResult?.winningMethod ?? baseResult?.kimarite,
		weatherActual: officialResult.weatherActual ?? baseResult?.weatherActual,
		finalizedAt: officialResult.finalizedAt ?? baseResult?.finalizedAt,
		finalOdds: officialResult.finalOdds ?? baseResult?.finalOdds ?? null,
	};
}

function inferRaceStatus(raceNo, venue, result, fallbackStatus, deadlineTime, timestamps) {
if (!isRaceDeadlinePassed(deadlineTime, timestamps)) {
if (venue?.currentRaceNo === raceNo && venue?.status === "selling") {
return "selling";
}

return "scheduled";
}

if (result?.status === "confirmed") {
return "finished";
}

if (venue?.currentRaceNo === raceNo && venue?.status === "selling") {
return "selling";
}

if (typeof venue?.currentRaceNo === "number" && raceNo < venue.currentRaceNo && venue?.status !== "scheduled") {
return fallbackStatus ?? "closed";
}

return fallbackStatus ?? "scheduled";
}

function hasValidRacerRows(racers) {
	if (!Array.isArray(racers) || racers.length === 0) {
		return false;
	}

	return racers.length >= 6 && racers.every((racer) => {
		const frameNo = Number(racer?.frameNo ?? racer?.frame);
		const name = compactText(racer?.name ?? racer?.playerName ?? racer?.boatRacerName);
		const registrationNo = compactText(racer?.registrationNo ?? racer?.racerId);

		return (
			frameNo >= 1 &&
			frameNo <= 6 &&
			!/^\s*枠\d+\s*$/.test(name) &&
			/^\d{4}$/.test(registrationNo)
		);
	});
}

function countExhibitionTimes(rows) {
	return (Array.isArray(rows) ? rows : []).filter((row) => {
		const raw = compactText(row?.exhibitionTime ?? row?.displayTime ?? row?.time)
			.normalize("NFKC")
			.replace(/\s*秒$/u, "")
			.trim();
		if (!raw || ["-", "--", "-.-", "-.--", "未取得", "未公開", "確認中", "未設定", "0"].includes(raw)) {
			return false;
		}

		const numeric = Number(raw);
		return Number.isFinite(numeric) && numeric > 0;
	}).length;
}

function buildExhibitionCoverage({ officialBeforeInfo, officialExhibitions, venueExtraExhibitions, fallbackRace, generatedAt }) {
	const officialTimeAvailableCount = countExhibitionTimes(officialExhibitions);
	if (officialTimeAvailableCount > 0) {
		return {
			status: officialTimeAvailableCount >= 6 ? "available" : "partial",
			source: officialBeforeInfo?.source ?? "official:owpc-html+beforeinfo",
			sourceUrl: officialBeforeInfo?.sourceUrl ?? "",
			updatedAt: officialBeforeInfo?.fetchedAt ?? generatedAt,
			timeAvailableCount: officialTimeAvailableCount,
		};
	}

	const venueExtraTimeAvailableCount = countExhibitionTimes(venueExtraExhibitions);
	if (venueExtraTimeAvailableCount > 0) {
		return {
			status: venueExtraTimeAvailableCount >= 6 ? "available" : "partial",
			source: "venue-extras:official-beforeinfo",
			sourceUrl: "",
			updatedAt: generatedAt,
			timeAvailableCount: venueExtraTimeAvailableCount,
		};
	}

	if (officialBeforeInfo) {
		const timeAvailableCount = countExhibitionTimes(officialExhibitions);
		return {
			status: "official-unpublished",
			source: officialBeforeInfo.source ?? "official:owpc-html+beforeinfo",
			sourceUrl: officialBeforeInfo.sourceUrl ?? "",
			updatedAt: officialBeforeInfo.fetchedAt ?? generatedAt,
			timeAvailableCount,
		};
	}

	const fallbackExhibitions = Array.isArray(fallbackRace?.exhibitions) ? fallbackRace.exhibitions : [];
	const fallbackTimeAvailableCount = countExhibitionTimes(fallbackExhibitions);
	if (fallbackTimeAvailableCount > 0) {
		const priorCoverage = fallbackRace?.exhibitionCoverage ?? {};
		return {
			status: fallbackTimeAvailableCount >= 6 ? "preserved" : "partial",
			source: priorCoverage.source ?? "previous-official-snapshot",
			sourceUrl: priorCoverage.sourceUrl ?? "",
			updatedAt: priorCoverage.updatedAt ?? fallbackRace?.updatedAt ?? "",
			timeAvailableCount: fallbackTimeAvailableCount,
		};
	}

	return {
		status: "pending",
		source: "official-beforeinfo-fetch-unavailable",
		sourceUrl: "",
		updatedAt: "",
		timeAvailableCount: 0,
	};
}

function getVenueExtraExhibitions(venueExtraRace) {
	const officialBeforeInfo = venueExtraRace?.officialBeforeInfo ?? {};
	const candidates = [
		officialBeforeInfo.exhibitionRows,
		officialBeforeInfo.beforeInfo,
		venueExtraRace?.beforeInfo,
		venueExtraRace?.originalExhibition,
	];

	return candidates.find((rows) => countExhibitionTimes(rows) > 0) ?? [];
}

function buildRaceNoMap(races) {
	const map = new Map();
	for (const race of races ?? []) {
		const raceNo = normalizeRaceNo(race?.raceNo);
		if (raceNo !== null && !map.has(raceNo)) {
			map.set(raceNo, { ...race, raceNo });
		}
	}
	return map;
}

function mergeVenueRaces(venue, fallbackVenue, venueExtrasVenue, raceTitles, resultListRaces, raceOddsMap, raceBeforeInfoMap, date, generatedAt, timestamps) {
	const fallbackRaceMap = buildRaceNoMap(fallbackVenue?.races);
	const venueExtraRaceMap = buildRaceNoMap(venueExtrasVenue?.races);
	const raceTitleMap = buildRaceNoMap(raceTitles);
	const officialRaceMap = new Map();

	for (const titleEntry of raceTitles ?? []) {
		const raceNo = normalizeRaceNo(titleEntry?.raceNo);
		if (raceNo === null) {
			continue;
		}
		officialRaceMap.set(raceNo, {
			raceNo,
			title: titleEntry.title,
			deadlineTime: titleEntry.deadlineTime,
			racers: Array.isArray(titleEntry.racers) ? titleEntry.racers : [],
		});
	}

	for (const race of resultListRaces ?? []) {
		const raceNo = normalizeRaceNo(race?.raceNo);
		if (raceNo === null) {
			continue;
		}
		const existing = officialRaceMap.get(raceNo) ?? { raceNo };
		officialRaceMap.set(raceNo, { ...existing, ...race, raceNo, result: mergeRaceResult(existing.result, race.result, { expectedDate: date, expectedVenueCode: venue.venueCode, expectedRaceNo: raceNo }) });
	}

	const raceNumbers = new Set([...fallbackRaceMap.keys(), ...officialRaceMap.keys()]);
	for (let raceNo = 1; raceNo <= 12; raceNo += 1) {
		raceNumbers.add(raceNo);
	}

	const merged = Array.from(raceNumbers).filter((raceNo) => typeof raceNo === "number" && Number.isFinite(raceNo)).sort((left, right) => left - right).map((raceNo) => {
		const fallbackRace = fallbackRaceMap.get(raceNo) ?? null;
		const officialRace = officialRaceMap.get(raceNo) ?? null;
		const officialOdds = raceOddsMap.get(raceNo)?.oddsPreview ?? null;
		const officialBeforeInfo = raceBeforeInfoMap.get(raceNo) ?? null;
		const officialRacers = Array.isArray(officialRace?.racers) ? officialRace.racers : [];
		const officialExhibitions = Array.isArray(officialBeforeInfo?.exhibitions) ? officialBeforeInfo.exhibitions : [];
		const venueExtraExhibitions = getVenueExtraExhibitions(venueExtraRaceMap.get(raceNo));
		const exhibitionCoverage = buildExhibitionCoverage({ officialBeforeInfo, officialExhibitions, venueExtraExhibitions, fallbackRace, generatedAt });
		const exhibitions = countExhibitionTimes(officialExhibitions) > 0
			? officialExhibitions
			: countExhibitionTimes(venueExtraExhibitions) > 0
				? venueExtraExhibitions
				: officialExhibitions.length
					? officialExhibitions
					: fallbackRace?.exhibitions ?? [];
const deadlineTime =
officialRace?.deadlineTime ??
fallbackRace?.deadlineTime ??
"";
const oddsPreview = mergeOddsIntoRace(fallbackRace?.oddsPreview, officialOdds, generatedAt);
const mergedResult = sanitizeRaceResultByTimeline(
attachFinalOddsToResult(
mergeRaceResult(fallbackRace?.result, officialRace?.result, { expectedDate: date, expectedVenueCode: venue.venueCode, expectedRaceNo: raceNo }),
oddsPreview,
),
deadlineTime,
timestamps,
);

		return {
			raceNo,
			raceId: fallbackRace?.raceId ?? `${date.replace(/-/g, "")}-${venue.id}-${String(raceNo).padStart(2, "0")}`,
			title: officialRace?.title ?? raceTitleMap.get(raceNo)?.title ?? fallbackRace?.title ?? `${raceNo}R`,
			deadlineTime,
			startTime: fallbackRace?.startTime ?? "",
			status: inferRaceStatus(raceNo, venue, mergedResult, fallbackRace?.status, deadlineTime, timestamps),
            racers: hasValidRacerRows(officialRacers)
               ? officialRacers
               : hasValidRacerRows(fallbackRace?.racers)
                 ? fallbackRace.racers
                 : [],
			exhibitions,
			startExhibition: officialBeforeInfo?.startExhibition?.length ? officialBeforeInfo.startExhibition : (officialBeforeInfo?.exhibitions?.length ? [] : fallbackRace?.startExhibition ?? []),
			exhibitionCoverage,
			oddsPreview,
			result: mergedResult,
			weatherActual: selectRaceWeather(fallbackRace?.weatherActual, officialBeforeInfo?.weatherActual, date, raceNo, deadlineTime),
		};
	});

	return enrichRaceTitles(merged, raceTitleMap);
}

function chooseDetailedRaceTargets(races) {
	return (races ?? [])
		.filter((race) => race?.result?.status === "confirmed")
		.map((race) => race.raceNo)
		.sort((left, right) => right - left)
		.slice(0, Number.isFinite(MAX_DETAILED_RESULTS_PER_VENUE) ? MAX_DETAILED_RESULTS_PER_VENUE : 12);
}

function mergeDetailedResults(resultListRaces, detailedRaceResults, { date, venueCode }) {
	const detailedMap = new Map(detailedRaceResults.map((item) => [item.raceNo, item.result]));
	return (resultListRaces ?? []).map((race) => ({ ...race, result: mergeRaceResult(race.result, detailedMap.get(race.raceNo), { expectedDate: date, expectedVenueCode: venueCode, expectedRaceNo: race.raceNo }) }));
}

export async function fetchTodayRaceIndex({ existingFeed, timestamps, fetchHtml = fetchOfficialHtml }) {
	const fallbackVenueByCode = new Map((existingFeed?.venues ?? []).map((venue) => [normalizeVenueCode(venue.venueCode), venue]));
	const html = await fetchHtml(OFFICIAL_ENDPOINTS.todayRaceIndex(timestamps.dateKey));

	if (html) {
		const venues = parseIndexVenueRows(html, { date: timestamps.date, dateKey: timestamps.dateKey, fallbackVenueByCode });
		if (venues.length) {
			return { venues, source: "official:owpc-html" };
		}
	}

	return {
		venues: Array.isArray(existingFeed?.venues) ? existingFeed.venues.map((venue) => ({ id: venue.id, venueCode: venue.venueCode, venueName: venue.venueName, title: venue.title, date: venue.date, session: venue.session, series: venue.series, status: venue.status, source: venue.source })) : [],
		fallbackVenues: existingFeed?.venues ?? [],
		source: existingFeed?.source ? `fallback:${existingFeed.source}` : "fallback:existing-json",
	};
}

export async function fetchVenueRaceDetails(venue, { fallbackVenueByCode, venueExtrasVenueByCode = new Map(), timestamps, updateOptions = {} }) {
	const options = normalizeUpdateOptions(updateOptions);
	const foundFallbackVenue = fallbackVenueByCode.get(venue.venueCode) ?? null;
	const fallbackVenue = foundFallbackVenue?.date === timestamps.date ? foundFallbackVenue : null;
	if (!shouldFetchVenueForOptions(venue, fallbackVenue, options)) {
		return buildFilteredFallbackVenue(venue, fallbackVenue, timestamps, fallbackVenue?.source ?? "fallback:filtered-venue");
	}

	const resultListUrl = venue?.links?.resultListUrl ?? OFFICIAL_ENDPOINTS.venueResultList(venue.venueCode, timestamps.dateKey);
	const raceTitles = options.fetchSections.raceTitles ? await fetchRaceTitles(venue, timestamps) : [];
	const resultListHtml = options.fetchSections.resultList ? await fetchOfficialHtml(resultListUrl) : null;
let resultListRaces = resultListHtml ? parseResultListPage(resultListHtml, { sourceUrl: resultListUrl, fetchedAt: timestamps.generatedAt }) : [];

resultListRaces = sanitizeResultListRacesForTimeline({
races: resultListRaces,
raceTitles,
fallbackVenue,
timestamps,
});
	const completedRaceNumbers = new Set(
		(fallbackVenue?.races ?? [])
			.filter((race) => shouldSkipRaceUpdate(race, options.mode))
			.map((race) => normalizeRaceNo(race.raceNo))
			.filter((raceNo) => raceNo !== null),
	);
	const completedRaceKeys = new Map(
		(fallbackVenue?.races ?? [])
			.filter((race) => shouldSkipRaceUpdate(race, options.mode))
			.map((race) => [normalizeRaceNo(race.raceNo), buildCompletedRaceKey(fallbackVenue?.venueName ?? venue.venueName, race.raceNo)])
			.filter(([raceNo]) => raceNo !== null),
	);
	const plannedTargetRaceNumbers = options.targetRaceNumbers.length
		? options.targetRaceNumbers
		: options.mode === "active"
			? selectActiveRaceNumbers({ raceTitles, fallbackVenue, timestamps })
			: options.mode === "results" || options.mode === "final"
				? selectResultsRaceNumbers({ raceTitles, resultListRaces, fallbackVenue, timestamps, mode: options.mode, venueCode: venue.venueCode })
				: RACE_NUMBERS;
	const skippedTargetRaceNumbers = plannedTargetRaceNumbers.filter((raceNo) => completedRaceNumbers.has(raceNo));
	const targetRaceNumbers = plannedTargetRaceNumbers.filter((raceNo) => !completedRaceNumbers.has(raceNo));
	// Exhibition pages are rechecked for every race so an earlier empty response can be recovered on later hourly runs.
	const beforeInfoTargetRaceNumbers = options.fetchSections.beforeInfo
		? (options.targetRaceNumbers.length ? options.targetRaceNumbers : RACE_NUMBERS)
		: [];
	const detailedTargets = options.fetchSections.detailedResults
		? (options.mode === "results" || options.mode === "final"
			? targetRaceNumbers
			: chooseDetailedRaceTargets(resultListRaces).filter((raceNo) => targetRaceNumbers.includes(raceNo)))
		: [];
	const completedSkipStats = {
		skipped: skippedTargetRaceNumbers.length,
		updated: targetRaceNumbers.length,
		keys: skippedTargetRaceNumbers.map((raceNo) => completedRaceKeys.get(raceNo)).filter(Boolean),
	};
	const detailedRaceResults = [];

for (const raceNo of detailedTargets) {
const deadlineTime =
raceTitles.find((race) => race.raceNo === raceNo)?.deadlineTime ??
fallbackVenue?.races?.find((race) => race.raceNo === raceNo)?.deadlineTime ??
"";

if (!isRaceDeadlinePassed(deadlineTime, timestamps)) {
continue;
}

const detailedHtml = await fetchOfficialHtml(OFFICIAL_ENDPOINTS.venueResult(venue.venueCode, timestamps.dateKey, raceNo));
		if (!detailedHtml) {
			continue;
		}

		const detailedResult = parseDetailedResultPage(detailedHtml);
		if (Object.keys(detailedResult).length > 0) {
			if (detailedResult.finishOrder?.length >= 3) {
				detailedResult.status = "confirmed";
				detailedResult.finalizedAt = timestamps.generatedAt;
			} else if (/中止|不成立|全額返還/.test(String(detailedResult.notes ?? detailedResult.remarks ?? ""))) {
				detailedResult.status = "cancelled";
			}
			detailedResult.source = "official:owpc-html+raceresult";
			detailedResult.sourceUrl = OFFICIAL_ENDPOINTS.venueResult(venue.venueCode, timestamps.dateKey, raceNo);
			detailedResult.fetchedAt = timestamps.generatedAt;
		}

		detailedRaceResults.push({ raceNo, result: detailedResult });
	}

	if (detailedRaceResults.length) {
		resultListRaces = mergeDetailedResults(resultListRaces, detailedRaceResults, { date: timestamps.date, venueCode: venue.venueCode });
	}

	const titleMap = new Map(raceTitles.map((race) => [race.raceNo, race]));
	const raceOddsResults = options.fetchSections.odds
		? await Promise.all(
			targetRaceNumbers.map((raceNo) =>
			fetchRaceOdds(venue, raceNo, {
				timestamps,
				deadlineTime:
					titleMap.get(raceNo)?.deadlineTime ??
					fallbackVenue?.races?.find((race) => race.raceNo === raceNo)?.deadlineTime ??
					null,
			}),
			),
		)
		: [];
	const raceOddsMap = new Map(raceOddsResults.filter(Boolean).map((item) => [item.raceNo, item]));
	const raceBeforeInfoResults = options.fetchSections.beforeInfo
		? await Promise.all(
			beforeInfoTargetRaceNumbers.map((raceNo) =>
			fetchRaceBeforeInfo(venue, raceNo, {
				timestamps,
				deadlineTime:
					titleMap.get(raceNo)?.deadlineTime ??
					fallbackVenue?.races?.find((race) => race.raceNo === raceNo)?.deadlineTime ??
					null,
				fallbackUpdatedAt: fallbackVenue?.weatherActual?.updatedAt ?? timestamps.generatedAt,
			}),
			),
		)
		: [];
	const raceBeforeInfoMap = new Map(raceBeforeInfoResults.filter(Boolean).map((item) => [item.raceNo, item]));
	const mergedRaces = mergeVenueRaces(venue, fallbackVenue, venueExtrasVenueByCode.get(venue.venueCode) ?? null, raceTitles, resultListRaces, raceOddsMap, raceBeforeInfoMap, timestamps.date, timestamps.generatedAt, timestamps);
	const officialVenueWeather =
		Array.from(raceBeforeInfoMap.values()).find((item) => hasResolvedWeatherActual(item.weatherActual))?.weatherActual ??
		(options.fetchSections.venueWeather ? await fetchVenueWeather(venue, { timestamps, raceTitles, fallbackVenue }) : null);
	const mergedVenueWeather = mergeVenueWeather(
		fallbackVenue?.weatherActual,
		officialVenueWeather,
		timestamps.generatedAt,
		officialVenueWeather?.source ?? venue.source ?? "official:owpc-html",
	);
	const usedOfficial = Boolean(raceTitles.length || resultListHtml || raceOddsMap.size);
	const oddsRaceCount = mergedRaces.filter((race) => {
		const oddsPreview = race.oddsPreview ?? {};
		return (oddsPreview.trifectaTop?.length ?? 0) > 0 || (oddsPreview.exactaTop?.length ?? 0) > 0 || (oddsPreview.quinellaTop?.length ?? 0) > 0;
	}).length;
	const hasVenueWeather = hasResolvedWeatherActual(mergedVenueWeather);

	return {
		id: venue.id ?? venueIdFrom(venue.venueCode, fallbackVenue, venue.venueName),
		venueCode: venue.venueCode,
		venueName: venue.venueName ?? fallbackVenue?.venueName ?? "不明会場",
		title: venue.title ?? fallbackVenue?.title ?? "",
		date: timestamps.date,
		session: resolveOfficialVenueSession({
			title: venue.title ?? fallbackVenue?.title,
			explicitSession: venue.session ?? fallbackVenue?.session,
		}),
		series: resolveOfficialVenueSeries({
			title: venue.title ?? fallbackVenue?.title,
			explicitSeries: venue.series ?? fallbackVenue?.series,
		}),
		status: venue.status ?? fallbackVenue?.status ?? "scheduled",
		eventStatus: resolveOfficialVenueEventStatus({
			statusText: venue.eventStatusText ?? venue.statusText ?? fallbackVenue?.eventStatusText ?? fallbackVenue?.statusText,
			explicitStatus: venue.eventStatus ?? fallbackVenue?.eventStatus,
		}),
		eventStatusText: venue.eventStatusText ?? venue.statusText ?? fallbackVenue?.eventStatusText ?? fallbackVenue?.statusText ?? "",
		dayText: venue.dayText ?? fallbackVenue?.dayText ?? "",
		statusText: venue.statusText ?? fallbackVenue?.statusText ?? "",
		currentRaceNo: venue.currentRaceNo ?? fallbackVenue?.currentRaceNo ?? null,
		updateStats: {
			completedSkip: completedSkipStats,
		},
		source: usedOfficial
			? hasVenueWeather
				? oddsRaceCount > 0
					? "official:owpc-html+odds+venue-weather"
					: "official:owpc-html+venue-weather"
				: oddsRaceCount > 0
					? "official:owpc-html+odds"
					: "official:owpc-html"
			: fallbackVenue?.source ?? "fallback:empty-venue",
		weatherActual: mergedVenueWeather,
		races: mergedRaces,
	};
}

export function buildTodayRaceDetailsFeed({ raceIndex, venueDetails, generatedAt, date }) {
	assertUniqueVenueRaceFeed(venueDetails, date);
	const officialVenueCount = venueDetails.filter((venue) => String(venue?.source ?? "").startsWith("official:")).length;
	const weatherVenueCount = venueDetails.filter((venue) => hasResolvedWeatherActual(venue.weatherActual)).length;
	const totalRaceCount = venueDetails.reduce((count, venue) => count + (venue.races?.length ?? 0), 0);
	const oddsRaceCount = venueDetails.reduce((count, venue) => count + (venue.races ?? []).filter((race) => {
		const oddsPreview = race.oddsPreview ?? {};
		return (oddsPreview.trifectaTop?.length ?? 0) > 0 || (oddsPreview.exactaTop?.length ?? 0) > 0 || (oddsPreview.quinellaTop?.length ?? 0) > 0;
	}).length, 0);
	const baseSource = officialVenueCount > 0 ? officialVenueCount === venueDetails.length ? "official:owpc-html" : "official:owpc-html-partial" : raceIndex.source;
	const source = baseSource.startsWith("official:")
		? oddsRaceCount === 0
			? weatherVenueCount > 0
				? `${baseSource}+venue-weather`
				: baseSource
			: oddsRaceCount === totalRaceCount
				? weatherVenueCount > 0
					? `${baseSource}+odds+venue-weather`
					: `${baseSource}+odds`
				: weatherVenueCount > 0
					? `${baseSource}+partial-odds+venue-weather`
					: `${baseSource}+partial-odds`
		: baseSource;

	return {
		version: 2,
		generatedAt,
		date,
		source,
		venues: venueDetails,
	};
}

export async function writeTodayRaceDetailsJson(feed) {
	await mkdir(path.dirname(outputPath), { recursive: true });
	const compactJson = `${JSON.stringify(feed)}\n`;
	await writeFile(outputPath, compactJson, "utf8");
	await writeFile(todayOutputPath, compactJson, "utf8");
	return [outputPath, todayOutputPath];
}

// Explicit delta mode: uses actual per-request clocks and never mutates unrelated races.
export async function refreshDeadlineDeltaVenue(venue, prior, {
	date, now = () => new Date(), targetRaceNumbers = [], request = {}, phase = "all", http,
} = {}) {
	const clock = () => getJstTimestampParts(date, now());
	const transport = http ?? createDeltaHttp({enabled:ENABLE_REMOTE_FETCH});
	const report = (status,n,section) => transport.decision(status,{date,venueCode:venue.venueCode,raceNo:n,section});
	const deps = {
		cards: (v, numbers, ts) => fetchRaceTitles(v, ts, numbers, url=>transport.get(url)),
		before: (v, n, race, ts) => fetchRaceBeforeInfo(v, n, { timestamps: ts, deadlineTime: race.deadlineTime,
			fetchHtml:url=>transport.get(url,{deadline:deadlineEpoch(date,race.deadlineTime)}) }),
		odds: (v, n, race, ts) => fetchRaceOdds(v, n, { timestamps: ts, deadlineTime: race.deadlineTime,
			fetchHtml:url=>transport.get(url,{deadline:deadlineEpoch(date,race.deadlineTime)}),
			observation:transport.observation }),
		list: async (v, ts) => {
			const url = OFFICIAL_ENDPOINTS.venueResultList(v.venueCode, ts.dateKey);
			const html = await transport.get(url);
			return html ? parseResultListPage(html, { sourceUrl: url, fetchedAt: clock().generatedAt }) : [];
		},
		result: async (v, n, ts) => {
			const url = OFFICIAL_ENDPOINTS.venueResult(v.venueCode, ts.dateKey, n);
			const html = await transport.get(url);
			if (!html) return null;
			const result = parseDetailedResultPage(html);
			if (result.finishOrder?.length >= 3) result.status = "confirmed";
			else if (/中止|不成立|全額返還/u.test(String(result.notes ?? result.remarks ?? ""))) result.status = "cancelled";
			else return null;
			result.source = "official:owpc-html+raceresult";
			result.sourceUrl = url;
			result.fetchedAt = clock().generatedAt;
			if (result.status === "confirmed") result.finalizedAt = result.fetchedAt;
			return result;
		},
		...request,
	};
	// New/missing venue initialization is intentionally not done in this lightweight path.
	const out = buildFilteredFallbackVenue(venue, prior, clock(), prior.source);
	out.races = structuredClone(prior.races);
	const byNo = new Map(out.races.map(r => [r.raceNo, r]));
	const plan = () => planBoatDelta(out, { date, now: now(), isComplete: r => shouldSkipRaceUpdate(r, "results"), targetRaceNumbers });
	const first = plan();
	const stats = { cards: 0, before: 0, odds: 0, lists: 0, results: 0, completed: first.completed.length, unknown: first.unknown.length };
	if (phase !== "results" && first.cards.length) {
		stats.cards = first.cards.length;
		for (const row of await deps.cards(venue, first.cards, clock())) {
			if (!first.cards.includes(row.raceNo)) continue;
			const r = byNo.get(row.raceNo);
			if (!r) continue;
			if (Number.isFinite(deadlineEpoch(date, row.deadlineTime))) r.deadlineTime = row.deadlineTime;
			if (row.title) r.title = row.title;
			const merged = mergeDeltaRacers(r.racers, row.racers);
			if (merged !== r.racers && (r.racers??[]).some(old=>merged.some(n=>Number(n.frameNo??n.frame)===Number(old.frameNo??old.frame)&&String(n.registrationNo)!==String(old.registrationNo))) &&
				(r.exhibitions?.length || r.startExhibition?.length || r.oddsPreview?.trifectaAll?.length)) {
				report("RACER_CHANGE_HOLD",r.raceNo,"cards");
				throw Error("DELTA_HOLD: racer changed with existing exhibition/odds; initialize first");
			}
			r.racers = merged;
		}
	}
	const pre = plan();
	for (const n of phase === "results" ? [] : pre.before) {
		const r = byNo.get(n);
		if (!r || !plan().before.includes(n)) continue;
		stats.before++;
		const before = await deps.before(venue, n, r, clock());
		// A response crossing the cutoff is not a pre-race observation.
		if (before && Number(before.raceNo) === n && isDeltaBeforeCutoff(date, r.deadlineTime, before.fetchedAt) &&
			isDeltaBeforeCutoff(date, r.deadlineTime, clock().generatedAt)) {
			if (canReplaceDeltaBefore(r, before)) {
				r.exhibitions = before.exhibitions;
				r.startExhibition = before.startExhibition;
				r.exhibitionCoverage = buildExhibitionCoverage({ officialBeforeInfo: before, officialExhibitions: before.exhibitions, fallbackRace: r, generatedAt: before.fetchedAt });
			}
			else report("PRESERVED_PARTIAL_OR_INVALID",n,"exhibition");
			if (canReplaceDeltaWeather(r.weatherActual,before.weatherActual,date,n,r.deadlineTime,now().getTime())) {
				const weather = selectRaceWeather(r.weatherActual, before.weatherActual, date, n, r.deadlineTime);
				if (weather) r.weatherActual = weather;
			} else report("PRESERVED_WEATHER",n,"weather");
		} else report("PRESERVED_MISSING_OR_CUTOFF",n,"beforeinfo");
		if (!plan().odds.includes(n)) continue;
		stats.odds++;
		const odds = await deps.odds(venue, n, r, clock());
		const fetchedAt = clock().generatedAt;
		if (Number(odds?.raceNo) === n && isDeltaBeforeCutoff(date, r.deadlineTime, fetchedAt) &&
			canReplaceDeltaOdds(r.oddsPreview, odds.oddsPreview, fetchedAt, deadlineEpoch(date, r.deadlineTime)) &&
			(!odds.oddsPreview.trifectaEvidence || (odds.oddsPreview.trifectaEvidence.timeKind === "pre-cutoff" && inspectTrifectaOdds(odds.oddsPreview.trifectaAll).status !== "invalid"))) {
			r.oddsPreview = { ...odds.oddsPreview, fetchedAt,
				sourceUrl: OFFICIAL_ENDPOINTS.venueOdds(venue.venueCode, date.replaceAll("-", ""), n) };
		} else report("PRESERVED_ODDS",n,"odds");
	}
	// Result list and detailed result requests are independent from beforeinfo/odds.
	const after = plan();
	if (phase !== "pre" && after.results.length) {
		stats.lists++;
		const rows = await deps.list(venue, clock());
		const candidates = new Map(rows.filter(row => after.results.includes(row.raceNo)).map(row => [row.raceNo, row.result]));
		const accept = (r, candidate) => {
			if (!candidate || !["confirmed","finished","cancelled"].includes(candidate.status) ||
				!isRaceDeadlinePassed(r.deadlineTime, clock()) ||
				!Number.isFinite(Date.parse(candidate.fetchedAt ?? "")) ||
				Date.parse(candidate.fetchedAt) < deadlineEpoch(date, r.deadlineTime) ||
				Date.parse(candidate.fetchedAt) > now().getTime()) return;
			const oldAt = Date.parse(r.result?.fetchedAt ?? "");
			if (Number.isFinite(oldAt) && Date.parse(candidate.fetchedAt) < oldAt) return;
			const merged = mergeRaceResult(r.result, candidate, { expectedDate: date, expectedVenueCode: venue.venueCode, expectedRaceNo: r.raceNo });
			r.result = normalizeResult(merged, candidate.fetchedAt);
			r.status = inferRaceStatus(r.raceNo, venue, r.result, r.status, r.deadlineTime, clock());
		};
		for (const n of after.results) {
			const r = byNo.get(n);
			// A list summary must not downgrade a previously confirmed detail source.
			if (!["confirmed","finished"].includes(r.result?.status)) accept(r, candidates.get(n));
		}
		// Reserve one oldest slot and prioritize two recently closed races. Bound detailed
		// requests without starving current results because of a persistent old gap.
		const due = plan().results;
		const recent = due.filter(n => now().getTime() - deadlineEpoch(date, byNo.get(n).deadlineTime) <= 60 * 60000);
		const targets = [...new Set([...due.slice(0,1), ...recent.slice(-2), ...due])].slice(0,3);
		for (const n of targets) {
			const r = byNo.get(n);
			stats.results++;
			accept(r, await deps.result(venue, n, clock()));
		}
	}
	return { venue: out, stats };
}

async function runDeadlineDelta(options) {
	const http = createDeltaHttp({enabled:ENABLE_REMOTE_FETCH});
	try { return await runDeadlineDeltaWithHttp(options,http); }
	finally { console.log("[boat-delta-http-summary]",JSON.stringify(http.summary())); }
}
async function runDeadlineDeltaWithHttp(options,http) {
	const date = options.targetDate;
	const start = getJstTimestampParts(date);
	if (start.generatedAt.slice(0, 10) !== date) throw new Error("DELTA_HOLD: target is not JST today");
	const names = PUBLIC_FEEDS;
	const baseline = Object.fromEntries(await Promise.all(names.map(async name => [name,
		JSON.parse(await readFile(path.join(outputDirectory, name), "utf8"))])));
	validatePublicFeeds(baseline, baseline, date, new Date());
	const existing = baseline["today-race-details.generated.json"];
	if (!isDeepStrictEqual(baseline["today.generated.json"], existing))
		throw new Error("DELTA_HOLD: today/detail differ; initialize first");
	const raceIndex = await fetchTodayRaceIndex({ existingFeed: existing, timestamps: start, fetchHtml:url=>http.get(url) });
	if (raceIndex.source !== "official:owpc-html") throw new Error("DELTA_HOLD: official index unavailable");
	const previous = new Map(existing.venues.map(v => [v.venueCode, v]));
	const current = new Map(raceIndex.venues.map(v => [v.venueCode, v]));
	if ([...current.keys()].some(key => !previous.has(key)) ||
		existing.venues.some(v => v.races?.length !== 12 || !current.has(v.venueCode)))
		throw new Error("DELTA_HOLD: venue roster/race slots changed; initialize first");
	const updated = new Map(existing.venues.map(v => [v.venueCode, v]));
	const totals = { cards: 0, before: 0, odds: 0, lists: 0, results: 0, completed: 0, unknown: 0 };
	// Pre-race requests across every venue take precedence over detailed results.
	// Select by actual cutoff, not a single time band; preserve the published venue order.
	const targets = existing.venues.filter(prior => venueMatchesTarget(current.get(prior.venueCode), prior, options.targetVenues));
	const imminent = v => Math.min(Infinity, ...v.races.map(r => deadlineEpoch(date, r.deadlineTime))
		.filter(t => Number.isFinite(t) && t > Date.parse(start.generatedAt)));
	targets.sort((a,b) => imminent(a) - imminent(b));
	for (const phase of ["pre","results"]) {
		for (const prior of targets) {
			const { venue, stats } = await refreshDeadlineDeltaVenue(current.get(prior.venueCode), updated.get(prior.venueCode),
				{ date, targetRaceNumbers: options.targetRaceNumbers, phase, http });
			updated.set(prior.venueCode, venue);
			for (const key of Object.keys(totals)) {
				if (phase === "results" && ["completed","unknown"].includes(key)) continue;
				totals[key] += stats[key];
			}
		}
	}
	const end = getJstTimestampParts(date);
	if (end.generatedAt.slice(0, 10) !== date) throw new Error("DELTA_HOLD: JST date changed");
	const feed = { ...existing, venues: existing.venues.map(v => updated.get(v.venueCode)) };
	// No-op updates must not publish a fresh wrapper clock without new data.
	if (!isDeepStrictEqual(existing, feed)) {
		feed.generatedAt = end.generatedAt;
		preserveTodayRaceDetailsFeed(feed, existing, { generatedAt: end.generatedAt });
		// Profile cache only, and only on refreshed racer rows. Never mutate the
		// baseline or a skipped venue just to refresh its registration evidence.
		const changedRacers = feed.venues.flatMap(v => v.races.filter(r =>
			!isDeepStrictEqual(r.racers, previous.get(v.venueCode).races.find(old => old.raceNo === r.raceNo)?.racers)));
		validatePublicFeeds({ ...baseline, "today.generated.json": feed, "today-race-details.generated.json": feed }, baseline, date, new Date());
		if (changedRacers.length) await enrichBoatRacerRegistrationPeriods({ venues: [{ races: changedRacers }] }, { outputDirectory });
		validatePublicFeeds({ ...baseline, "today.generated.json": feed, "today-race-details.generated.json": feed }, baseline, date, new Date());
		for (const name of names) {
			const current=JSON.parse(await readFile(path.join(outputDirectory,name),"utf8"));
			if (!isDeepStrictEqual(current,baseline[name])) throw Error("DELTA_HOLD: baseline changed during refresh: "+name);
		}
		if (getJstTimestampParts(date).generatedAt.slice(0,10)!==date) throw Error("DELTA_HOLD: JST date changed before write");
		await writeTodayRaceDetailsJson(feed);
		console.log("[boat-delta] UPDATED", JSON.stringify(totals));
	} else console.log("[boat-delta] UNCHANGED", JSON.stringify(totals));
	return feed;
}

export async function main(rawOptions = {}) {
	const baseOptions = normalizeUpdateOptions(rawOptions);
	setOutputDirectory(baseOptions.outputDir);
	if (baseOptions.mode === "delta") return runDeadlineDelta(baseOptions);
	const timestamps = getJstTimestampParts(baseOptions.targetDate);
	const existingFeedRaw = await readExistingFeed(timestamps);
	const existingFeed = existingFeedRaw?.date === timestamps.date ? existingFeedRaw : null;
	const existingVenueExtrasFeed = await readExistingVenueExtrasFeed(timestamps);
	if (existingFeedRaw?.date && existingFeedRaw.date !== timestamps.date) {
		console.log(`[update-today-race-details] ignore existing feed for ${existingFeedRaw.date}; targetDate is ${timestamps.date}`);
	}
	const raceIndex = await fetchTodayRaceIndex({ existingFeed, timestamps });
	const updateOptions = normalizeUpdateOptions({
		...baseOptions,
		effectiveTargetSession:
			baseOptions.mode === "active"
				? resolveActiveTargetSession(baseOptions.targetSession, raceIndex, existingFeed, timestamps)
				: baseOptions.targetSession,
	});
	const fallbackVenueByCode = new Map((existingFeed?.venues ?? []).map((venue) => [normalizeVenueCode(venue.venueCode), venue]));
	const venueExtrasVenueByCode = new Map((existingVenueExtrasFeed?.venues ?? []).map((venue) => [normalizeVenueCode(venue.venueCode), venue]));
	const normalizedVenueDetails = [];
	const completedSkipSummary = {
		skipped: 0,
		updated: 0,
		keys: [],
	};

	for (const venue of raceIndex.venues ?? []) {
		const fallbackVenue = fallbackVenueByCode.get(venue.venueCode) ?? null;
		const preserveFilteredVenue = Boolean(
			updateOptions.targetVenues.length &&
			fallbackVenue?.date === timestamps.date &&
			!venueMatchesTarget(venue, fallbackVenue, updateOptions.targetVenues),
		);
		const rawVenue = await fetchVenueRaceDetails(venue, { fallbackVenueByCode, venueExtrasVenueByCode, timestamps, updateOptions });
		const completedSkip = rawVenue?.updateStats?.completedSkip;
		if (completedSkip) {
			completedSkipSummary.skipped += completedSkip.skipped ?? 0;
			completedSkipSummary.updated += completedSkip.updated ?? 0;
			completedSkipSummary.keys.push(...(completedSkip.keys ?? []));
		}
		normalizedVenueDetails.push(
			preserveFilteredVenue ? rawVenue : normalizeVenueData(rawVenue, timestamps.generatedAt, raceIndex.source),
		);
	}

	const feed = buildTodayRaceDetailsFeed({ raceIndex, venueDetails: normalizedVenueDetails, generatedAt: timestamps.generatedAt, date: timestamps.date });
	const preservationResult = preserveTodayRaceDetailsFeed(feed, existingFeed, { generatedAt: timestamps.generatedAt });
	console.log(`[boat details] preserved official results: ${preservationResult.preservedResultCount ?? 0}`);
	for (const reason of (preservationResult.resultReasons ?? []).slice(0, 24)) {
		console.log(`[boat details] result protection: ${reason}`);
	}
	// Common path for initial/active/results/final and midnight updates; independent of retired EX.
	try {
		await enrichBoatRacerRegistrationPeriods(feed, { outputDirectory, fetchHtml: ENABLE_REMOTE_FETCH ? fetchOfficialHtml : undefined });
	} catch (error) {
		console.warn("::warning::[registration-period] enrichment unavailable; publish other official data without invented periods:", error.message);
	}
	const writtenPaths = await writeTodayRaceDetailsJson(feed);
	for (const writtenPath of writtenPaths) {
		console.log(`updated: ${writtenPath}`);
	}
	console.log(`source: ${feed.source}`);
	console.log(`venues: ${feed.venues.length}`);
	console.log(`[boat details] preserved exhibition snapshots: ${preservationResult.preservedCount}`);
	console.log(`mode: ${updateOptions.mode}`);
	console.log(`targetSession: ${updateOptions.effectiveTargetSession}`);
	console.log(`targetDate: ${timestamps.date}`);
	if (updateOptions.mode === "active" || updateOptions.mode === "results" || updateOptions.mode === "final") {
		console.log(`[boat details] completed skip count=${completedSkipSummary.skipped} / update count=${completedSkipSummary.updated}`);
		if (process.env.BOAT_RACE_DEBUG_COMPLETED_SKIP === "1" && completedSkipSummary.keys.length) {
			console.log(`[boat details] completed skip races=${completedSkipSummary.keys.slice(0, 24).join(", ")}`);
		}
	}
	return feed;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
	main(parseUpdateOptionsFromArgv()).catch((error) => {
		console.error("failed to update today race details feed");
		console.error(error);
		process.exitCode = 1;
	});
}
