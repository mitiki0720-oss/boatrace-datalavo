import type {
	BoatExhibitionItem,
	BoatRaceItem,
	BoatRacerItem,
	BoatTodayVenueItem,
} from "./boatraceTypes";
import type { BoatVenueExtraRace, BoatVenueExtraVenue } from "./boatVenueExtrasFeed";
import { formatBoatPredictionSessionLabel, getBoatPredictionVenueTimeKind } from "./boatPredictionGptCopy";
import {
	formatBoatExhibitionParticipationAlertLabel,
	resolveBoatExhibitionParticipationSummary,
} from "./boatExhibitionParticipation";
import {
	buildBoatVenueFeatureFullMaterial,
	buildBoatVenueUserInsightMaterial,
	type BoatVenueFeatureNote,
	type BoatVenueUserInsight,
} from "./boatVenueFeatures";

const toMaterialArray = <T,>(value: unknown): T[] => {
	if (Array.isArray(value)) {
		return value as T[];
	}

	if (value && typeof value === "object") {
		return Object.values(value as Record<string, T>);
	}

	return [];
};

const toDisplay = (value: string | number | undefined | null, fallback = "未取得") => {
	if (value === undefined || value === null) {
		return fallback;
	}

	const text = String(value).trim();
	if (!text || text.toLowerCase() === "undefined" || text.toLowerCase() === "null") {
		return fallback;
	}

	return text;
};

type MaterialRecord = Record<string, unknown>;

const isMaterialRecord = (value: unknown): value is MaterialRecord => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const toMaterialRecordArray = (value: unknown): MaterialRecord[] => toMaterialArray<MaterialRecord>(value).filter(isMaterialRecord);

const readMaterialString = (value: unknown): string => {
	if (typeof value === "number") {
		return String(value);
	}

	if (typeof value !== "string") {
		return "";
	}

	const text = value.trim();
	if (!text || text.toLowerCase() === "undefined" || text.toLowerCase() === "null") {
		return "";
	}

	return text;
};

const readMaterialNumber = (value: unknown): number | null => {
	if (typeof value === "number" && Number.isFinite(value)) {
		return value;
	}

	if (typeof value === "string") {
		const normalized = value.trim();
		if (!normalized) {
			return null;
		}

		const parsed = Number(normalized);
		if (Number.isFinite(parsed)) {
			return parsed;
		}
	}

	return null;
};

const getFrameLabel = (frameNo: number | null): string => (frameNo ? `${frameNo}号艇` : "-号艇");

const getCourseLabel = (course: unknown): string => {
	const courseNumber = readMaterialNumber(course);
	return courseNumber ? `${courseNumber}コース` : "-コース";
};

const isPlaceholderPlayerName = (value: string): boolean => /^枠\d+$/.test(value);

const buildRacerNameMap = (racers: BoatRacerItem[]) => new Map(racers.map((racer) => [Number(racer.frameNo), racer.name]));

const readOfficialBeforeInfo = (raceExtra: BoatVenueExtraRace | undefined): MaterialRecord | null =>
	isMaterialRecord(raceExtra?.officialBeforeInfo) ? raceExtra.officialBeforeInfo : null;

const readVenueWaterRecord = (value: unknown): MaterialRecord | null => (isMaterialRecord(value) ? value : null);

const readFirstMaterialString = (...values: unknown[]): string => {
	for (const value of values) {
		const text = readMaterialString(value);
		if (text) {
			return text;
		}
	}

	return "";
};

const formatWeatherUnit = (value: string, unit: string): string => {
	if (!value) {
		return "";
	}

	if (value.includes(unit)) {
		return value;
	}

	if (/^-?\d+(\.\d+)?$/.test(value)) {
		return `${value}${unit}`;
	}

	return value;
};

const readWeatherValue = (record: MaterialRecord | null, keys: string[], unit = ""): string => {
	if (!record) {
		return "";
	}

	const value = readFirstMaterialString(...keys.map((key) => record[key]));
	return unit ? formatWeatherUnit(value, unit) : value;
};

const isPlaceholderWeatherText = (value: string): boolean =>
	["確認中", "未取得", "未設定", "undefined", "null", "-"].includes(value.trim().toLowerCase());

const hasUsableWeatherRecord = (record: MaterialRecord): boolean => {
	const keys = [
		"weather",
		"weatherText",
		"condition",
		"conditionText",
		"temperature",
		"airTemperature",
		"temp",
		"airTemp",
		"waterTemperature",
		"waterTemp",
		"windDirection",
		"windDirectionText",
		"windDir",
		"wind",
		"windSpeed",
		"windVelocity",
		"windSpeedMps",
		"waveHeight",
		"wave",
		"waveCm",
	];

	return keys.some((key) => {
		const text = readMaterialString(record[key]);
		return text && !isPlaceholderWeatherText(text);
	});
};

type PredictionWeatherStatus = "締切前取得・対象R時点" | "締切前取得・別R参考" | "時点未確認・予想根拠使用不可" | "未取得";
type ResolvedWeatherRecord = { record: MaterialRecord | null; status: PredictionWeatherStatus };

const resolveWeatherRecord = (
	race: BoatRaceItem,
	venue: BoatTodayVenueItem,
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
): ResolvedWeatherRecord => {
	const raceRecord = race as MaterialRecord;
	const venueRecord = venue as MaterialRecord;
	const raceExtraRecord = isMaterialRecord(raceExtra) ? raceExtra : null;
	const venueExtraRecord = isMaterialRecord(venueExtra) ? venueExtra : null;
	const before = isMaterialRecord(raceExtraRecord?.officialBeforeInfo) ? raceExtraRecord.officialBeforeInfo : null;
	const raceCandidates = [raceRecord.weatherActual, raceExtraRecord?.weatherCondition, raceExtraRecord?.weatherActual, before?.weatherCondition, before?.weatherActual, raceExtraRecord?.weather, before?.weather, raceRecord.weatherCondition, raceRecord.weather, raceExtraRecord?.condition, raceExtraRecord?.conditions, raceRecord.condition, raceRecord.conditions];
	const venueCandidates = [venueRecord.weatherActual, venueExtraRecord?.weatherCondition, venueExtraRecord?.weatherActual, venueExtraRecord?.weather, venueRecord.weatherCondition, venueRecord.weather, venueExtraRecord?.condition, venueExtraRecord?.conditions, venueRecord.condition, venueRecord.conditions];
	const date = String(venue.date ?? "");
	const deadlineTime = String(race.deadlineTime ?? "").match(/^\s*(\d{1,2}):(\d{2})\s*$/u);
	const deadline = deadlineTime ? Date.parse(date + "T" + deadlineTime[1].padStart(2,"0") + ":" + deadlineTime[2] + ":00+09:00") : NaN;
	const targetRaceNo = Number(race.raceNo);
	const candidates: Array<{record: MaterialRecord; status: PredictionWeatherStatus; priority: number; fetchedAt: number}> = [];
	for (const [scope, values] of [["race", raceCandidates], ["venue", venueCandidates]] as const) {
		for (const value of values) {
			if (!isMaterialRecord(value) || !hasUsableWeatherRecord(value)) continue;
			const kind = readMaterialString(value.weatherKind);
			const source = [value.source, value.sourceUrl, value.sourceLabel].map(readMaterialString).join(" ");
			if (kind === "result" || /raceresult|race[-_ ]?result|結果時|結果ページ/iu.test(source)) continue;
			const weatherDate = readMaterialString(value.weatherDate);
			if (weatherDate && weatherDate !== date) continue;
			const referenceNo = readMaterialNumber(value.referenceRaceNo);
			const requestedNo = readMaterialNumber(value.requestedRaceNo);
			if ((referenceNo !== null && referenceNo > targetRaceNo) || (requestedNo !== null && requestedNo > targetRaceNo)) continue;
			const fetchedAtText = readMaterialString(value.fetchedAt);
			const fetchedAt = /T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(fetchedAtText) ? Date.parse(fetchedAtText) : NaN;
			const observedAt = Date.parse(readMaterialString(value.observedAt ?? value.measuredAt));
			const validTime = Number.isFinite(deadline) && Number.isFinite(fetchedAt) && fetchedAt < deadline
				&& fetchedAtText.slice(0,10) === date && (!Number.isFinite(observedAt) || observedAt < deadline);
			const matchingDate = weatherDate === date;
			const sameRace = scope === "race" && kind === "race-beforeinfo" && requestedNo === targetRaceNo && referenceNo === targetRaceNo;
			const earlierRace = (kind === "race-beforeinfo" || kind === "venue-reference") && referenceNo !== null && referenceNo >= 1 && referenceNo < targetRaceNo;
			if (matchingDate && validTime && sameRace) candidates.push({ record:value, status:"締切前取得・対象R時点", priority:3, fetchedAt });
			else if (matchingDate && validTime && earlierRace) candidates.push({ record:value, status:"締切前取得・別R参考", priority:2, fetchedAt });
			else candidates.push({ record:value, status:"時点未確認・予想根拠使用不可", priority:scope === "race" ? 1 : 0, fetchedAt });
		}
	}
	candidates.sort((a,b) => b.priority-a.priority || (Number.isFinite(b.fetchedAt)?b.fetchedAt:0)-(Number.isFinite(a.fetchedAt)?a.fetchedAt:0));
	const selected = candidates[0];
	return selected ? { record:selected.record, status:selected.status } : { record:null, status:"未取得" };
};

export type BoatPredictionWeatherReference = {
	weather: string;
	temperature: string;
	waterTemperature: string;
	windDirection: string;
	windSpeed: string;
	waveHeight: string;
	observedAt: string;
	source: string;
	fetchedAt: string;
	updatedAt: string;
	displayLabel: string;
	sourceUrl: string;
	status: PredictionWeatherStatus;
};

// Keep every consumer on the same final weather record as normal material [C].
export function resolveBoatPredictionWeatherReference(params: {
	race: BoatRaceItem;
	venue: BoatTodayVenueItem;
	venueExtra?: BoatVenueExtraVenue | null;
	raceExtra?: BoatVenueExtraRace | null;
}): BoatPredictionWeatherReference {
	const { race, venue, venueExtra, raceExtra } = params;
	const selected = resolveWeatherRecord(race, venue, venueExtra, raceExtra);
	const metadata = selected.record;
	const record = selected.status.startsWith("締切前取得") ? metadata : null;
	const source = readWeatherValue(metadata, ["source", "sourceLabel"]);

	return {
		weather: toDisplay(readWeatherValue(record, ["weather", "weatherText", "condition", "conditionText", "tenko"])),
		temperature: toDisplay(readWeatherValue(record, ["temperature", "airTemperature", "temp", "airTemp"], "℃")),
		waterTemperature: toDisplay(readWeatherValue(record, ["waterTemperature", "waterTemp"], "℃")),
		windDirection: toDisplay(readWeatherValue(record, ["windDirection", "windDirectionText", "windDir", "wind"])),
		windSpeed: toDisplay(readWeatherValue(record, ["windSpeed", "windVelocity", "windSpeedMps"], "m")),
		waveHeight: toDisplay(readWeatherValue(record, ["waveHeight", "wave", "waveCm"], "cm")),
		observedAt: toDisplay(readWeatherValue(metadata, ["observedAt", "measuredAt"])),
		fetchedAt: toDisplay(readWeatherValue(metadata, ["fetchedAt"])),
		updatedAt: toDisplay(readWeatherValue(metadata, ["updatedAt"])),
		displayLabel: toDisplay(readWeatherValue(metadata, ["weatherDisplayLabel"])),
		sourceUrl: toDisplay(readWeatherValue(metadata, ["sourceUrl"])),
		status: selected.status,
		source: toDisplay(source),
	};
}

const buildWeatherMaterialBlock = (
	race: BoatRaceItem,
	venue: BoatTodayVenueItem,
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
): string => {
	const weather = resolveBoatPredictionWeatherReference({ race, venue, venueExtra, raceExtra });
	const selected = resolveWeatherRecord(race, venue, venueExtra, raceExtra);
	const record = selected.status.startsWith("締切前取得") ? selected.record : null;
	const pressure = readWeatherValue(record, ["pressure", "airPressure"], "hPa");
	const humidity = readWeatherValue(record, ["humidity"], "%");
	const rainfall = readWeatherValue(record, ["rainfall", "rain"], "mm");

	return [
		"[C. 天気 / 風 / 波]",
		`天候: ${weather.weather}`,
		`気温: ${weather.temperature}`,
		`水温: ${weather.waterTemperature}`,
		`風向: ${weather.windDirection}`,
		`風速: ${weather.windSpeed}`,
		`波高: ${weather.waveHeight}`,
		`気圧: ${toDisplay(pressure)}`,
		`湿度: ${toDisplay(humidity)}`,
		`雨量: ${toDisplay(rainfall)}`,
		`気象時点区分: ${weather.status}`,
		`公式表示: ${weather.displayLabel}`,
		`観測時刻（公式明示のみ）: ${weather.observedAt}`,
		`取得日時: ${weather.fetchedAt}`,
		`更新時刻（観測時刻とは別・旧値は時点証拠外）: ${weather.updatedAt}`,
		`データソース: ${weather.source}`,
		`source URL: ${weather.sourceUrl}`,
		weather.status === "締切前取得・対象R時点" ? "- 対象Rの公式直前ページを締切前に取得。公式表示と観測時刻は区別する。" : weather.status === "締切前取得・別R参考" ? "- 先行Rの締切前取得気象。対象Rの実測とは扱わない。" : "- 締切前の気象を確認できないため数値を出力しない。結果時気象・後続R気象の転用、締切予定時刻・配信時刻による補完は禁止。",
	].join("\n");
};

const getMainFocus = (value: unknown): string[] =>
	Array.isArray(value) ? value.map((item) => readMaterialString(item)).filter(Boolean) : [];

const resolvePlayerName = (
	frameNo: number | null,
	racerNameMap: Map<number, string>,
	...candidates: unknown[]
): string => {
	if (frameNo) {
		const racerName = readMaterialString(racerNameMap.get(frameNo));
		if (racerName) {
			return racerName;
		}
	}

	for (const candidate of candidates) {
		const text = readMaterialString(candidate);
		if (text && !isPlaceholderPlayerName(text)) {
			return text;
		}
	}

	return frameNo ? `${frameNo}号艇` : "未取得";
};

const sortByFrameNo = (rows: MaterialRecord[]): MaterialRecord[] =>
	[...rows].sort((left, right) => (readMaterialNumber(left.frameNo) ?? 99) - (readMaterialNumber(right.frameNo) ?? 99));

const buildMissingBlock = () => "- 未取得";

const buildParticipationAlertMaterialBlock = (race: BoatRaceItem, raceExtra?: BoatVenueExtraRace | null): string => {
	const summary = resolveBoatExhibitionParticipationSummary(race, raceExtra);
	if (summary.alerts.length === 0 && !summary.raceLevelLabel) {
		return "- 展示不参加・欠場警告なし";
	}

	const lines = [
		summary.raceLevelLabel ? `- レース状態: ${summary.raceLevelLabel}` : "",
		...summary.alerts.map((alert) => {
			const label = formatBoatExhibitionParticipationAlertLabel(alert);
			const name = alert.racerName ? ` ${alert.racerName}` : "";
			const reason = alert.officialReasonText ? ` / ${alert.officialReasonText}` : "";
			const action = alert.excludeFromPrediction
				? "予想対象から除外"
				: alert.needsManualCheck
					? "出走可否を確認するまで買い目確定を避ける"
					: "欠場確定ではありません";
			const missing = alert.missingSources.length > 0 ? ` / 欠測: ${alert.missingSources.join(", ")}` : "";
			return `- ${alert.frameNo}号艇${name}: ${label} / ${action}${reason}${missing}`;
		}),
	].filter(Boolean);

	return lines.join("\n");
};

const buildOfficialBeforeInfoBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null) => {
	const officialBeforeInfo = readOfficialBeforeInfo(raceExtra ?? undefined);
	const exhibitionRows = sortByFrameNo(toMaterialRecordArray(officialBeforeInfo?.exhibitionRows));
	if (exhibitionRows.length === 0) {
		return buildMissingBlock();
	}

	const racerNameMap = buildRacerNameMap(racers);
	const scoreQuickLookRows = new Map(
		sortByFrameNo(toMaterialRecordArray(officialBeforeInfo?.scoreQuickLook)).map((row) => [readMaterialNumber(row.frameNo) ?? -1, row]),
	);

	return exhibitionRows
		.map((row) => {
			const frameNo = readMaterialNumber(row.frameNo);
			const scoreRow = frameNo ? scoreQuickLookRows.get(frameNo) : null;
			const playerName = resolvePlayerName(frameNo, racerNameMap, scoreRow?.playerName, row.playerName, row.name);
			const partsExchange = readMaterialString(row.partsExchange) || readMaterialString(row.memo);

			return [
				`- ${getFrameLabel(frameNo)} ${playerName}`,
				`展示タイム ${toDisplay(readMaterialString(row.exhibitionTime), "-")}`,
				`チルト ${toDisplay(readMaterialString(row.tilt), "-")}`,
				`進入 ${toDisplay(readMaterialString(row.course), "-")}`,
				`公式ST ${toDisplay(readMaterialString(row.startTiming), "-")}`,
				`部品交換 ${toDisplay(partsExchange, "-")}`,
			].join(" ");
		})
		.join("\n");
};

const buildVenueStartExhibitionBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null) => {
	const officialBeforeInfo = readOfficialBeforeInfo(raceExtra ?? undefined);
	const officialExhibitionRows = sortByFrameNo(toMaterialRecordArray(officialBeforeInfo?.exhibitionRows));
	const officialStartRows = sortByFrameNo(toMaterialRecordArray(officialBeforeInfo?.startExhibition));
	const venueStartRows = toMaterialRecordArray(raceExtra?.startExhibition);
	const sourceRows = venueStartRows.length > 0 ? venueStartRows : officialStartRows;

	if (sourceRows.length === 0) {
		return buildMissingBlock();
	}

	const racerNameMap = buildRacerNameMap(racers);
	const officialExhibitionByFrame = new Map(officialExhibitionRows.map((row) => [readMaterialNumber(row.frameNo) ?? -1, row]));
	const officialStartByFrame = new Map(officialStartRows.map((row) => [readMaterialNumber(row.frameNo) ?? -1, row]));

	return [...sourceRows]
		.sort((left, right) => {
			const leftCourse = readMaterialNumber(left.course) ?? readMaterialNumber(left.courseNo) ?? readMaterialNumber(left.frameNo) ?? 99;
			const rightCourse = readMaterialNumber(right.course) ?? readMaterialNumber(right.courseNo) ?? readMaterialNumber(right.frameNo) ?? 99;
			return leftCourse - rightCourse;
		})
		.map((row) => {
			const frameNo = readMaterialNumber(row.frameNo);
			const course = readMaterialNumber(row.course) ?? readMaterialNumber(row.courseNo) ?? frameNo;
			const officialExhibition = frameNo ? officialExhibitionByFrame.get(frameNo) : null;
			const officialStart = frameNo ? officialStartByFrame.get(frameNo) : null;
			const playerName = resolvePlayerName(frameNo, racerNameMap, row.playerName, officialExhibition?.playerName);
			const currentAverageStart = readMaterialString(row.currentAverageStart) || readMaterialString(row.averageStart);

			return [
				`- ${getCourseLabel(course)} ${getFrameLabel(frameNo)} ${playerName}`,
				`ST ${toDisplay(readMaterialString(row.startTiming), "-")}`,
				`今節平均ST ${toDisplay(currentAverageStart, "-")}`,
				`進入 ${toDisplay(String(course ?? ""), "-")}`,
				`展示ST ${toDisplay(readMaterialString(officialExhibition?.startTiming), "-")}`,
				`公式ST ${toDisplay(readMaterialString(officialStart?.startTiming) || readMaterialString(officialExhibition?.startTiming), "-")}`,
			].join(" ");
		})
		.join("\n");
};

const buildScoreQuickLookBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null) => {
	const officialBeforeInfo = readOfficialBeforeInfo(raceExtra ?? undefined);
	const scoreQuickLookRows = sortByFrameNo(toMaterialRecordArray(officialBeforeInfo?.scoreQuickLook));
	if (scoreQuickLookRows.length === 0) {
		return buildMissingBlock();
	}

	const racerNameMap = buildRacerNameMap(racers);
	const abilityIndexByFrame = new Map(
		sortByFrameNo(toMaterialRecordArray(raceExtra?.abilityIndex)).map((row) => [readMaterialNumber(row.frameNo) ?? -1, row]),
	);

	return scoreQuickLookRows
		.map((row) => {
			const frameNo = readMaterialNumber(row.frameNo);
			const playerName = resolvePlayerName(frameNo, racerNameMap, row.playerName, row.name);
			const abilityIndex = frameNo ? abilityIndexByFrame.get(frameNo) : null;
			const extras = [
				readMaterialString(abilityIndex?.abilityValue) ? `能力指数 ${readMaterialString(abilityIndex?.abilityValue)}` : "",
				readMaterialString(abilityIndex?.frameCompatibility) ? `枠相性 ${readMaterialString(abilityIndex?.frameCompatibility)}` : "",
				readMaterialString(abilityIndex?.startPower) ? `ST力 ${readMaterialString(abilityIndex?.startPower)}` : "",
			].filter(Boolean);

			return [
				`- ${getFrameLabel(frameNo)} ${playerName}`,
				`全国勝率 ${toDisplay(readMaterialString(row.winRate), "-")}`,
				`2連率 ${toDisplay(readMaterialString(row.secondRate), "-")}`,
				`当地勝率 ${toDisplay(readMaterialString(row.localWinRate), "-")}`,
				`当地2連率 ${toDisplay(readMaterialString(row.localSecondRate), "-")}`,
				`モーターNo ${toDisplay(readMaterialString(row.motorNo), "-")}`,
				`モーター2連率 ${toDisplay(readMaterialString(row.motorSecondRate), "-")}`,
				...extras,
			].join(" / ");
		})
		.join("\n");
};

const buildVenueRecordDetailsBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null) => {
	const racerNameMap = buildRacerNameMap(racers);
	const readArrayText = (value: unknown) => Array.isArray(value)
		? value.map((item) => readMaterialString(item)).filter(Boolean).join(" ")
		: readMaterialString(value);
	const renderRows = (label: string, key: string, formatter: (row: MaterialRecord) => string) => {
		const rows = sortByFrameNo(toMaterialRecordArray((raceExtra as MaterialRecord | null | undefined)?.[key]));
		if (rows.length === 0) {
			return "";
		}
		return [
			`${label}:`,
			...rows.map((row) => {
				const frameNo = readMaterialNumber(row.frameNo);
				const playerName = resolvePlayerName(frameNo, racerNameMap, row.playerName, row.name);
				return `- ${getFrameLabel(frameNo)} ${playerName} / ${formatter(row)}`;
			}),
		].join("\n");
	};
	const blocks = [
		renderRows("\u5168\u56fd\u904e\u53bb3\u7bc0", "nationalRecent3", (row) =>
			toMaterialRecordArray(row.histories)
				.map((history) => [readMaterialString(history.venueName), readMaterialString(history.grade), readMaterialString(history.dateRange), readMaterialString(history.results)].filter(Boolean).join(" "))
				.filter(Boolean)
				.join(" / "),
		),
		renderRows("\u5f53\u5730\u904e\u53bb3\u7bc0", "localRecent3", (row) =>
			toMaterialRecordArray(row.histories)
				.map((history) => [readMaterialString(history.venueName), readMaterialString(history.grade), readMaterialString(history.dateRange), readMaterialString(history.results)].filter(Boolean).join(" "))
				.filter(Boolean)
				.join(" / "),
		),
		renderRows("\u67a0\u756a\u5225\u904e\u53bb10\u8d70", "frameLast10", (row) => [
			readArrayText(row.courseHistory) ? `\u9032\u5165 ${readArrayText(row.courseHistory)}` : "",
			readArrayText(row.startTimingHistory) ? `ST ${readArrayText(row.startTimingHistory)}` : "",
			readArrayText(row.finishHistory) ? `\u7740 ${readArrayText(row.finishHistory)}` : "",
			readMaterialString(row.frameWinRate) ? `\u7387 ${readMaterialString(row.frameWinRate)}` : "",
			readMaterialString(row.frameAverageStart) ? `AvgST ${readMaterialString(row.frameAverageStart)}` : "",
		].filter(Boolean).join(" / ")),
	].filter(Boolean);

	return blocks.length > 0 ? blocks.join("\n\n") : buildMissingBlock();
};

const buildOriginalExhibitionBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null) => {
	const originalExhibitionRows = sortByFrameNo(toMaterialRecordArray(raceExtra?.originalExhibition));
	if (originalExhibitionRows.length === 0) {
		return buildMissingBlock();
	}

	const racerNameMap = buildRacerNameMap(racers);
	const abilityIndexByFrame = new Map(
		sortByFrameNo(toMaterialRecordArray(raceExtra?.abilityIndex)).map((row) => [readMaterialNumber(row.frameNo) ?? -1, row]),
	);

	return originalExhibitionRows
		.map((row) => {
			const frameNo = readMaterialNumber(row.frameNo);
			const playerName = resolvePlayerName(frameNo, racerNameMap, row.playerName, row.name);
			const abilityIndex = frameNo ? abilityIndexByFrame.get(frameNo) : null;
			const extras = [
				readMaterialString(row.exhibitionEvaluation) ? `評価 ${readMaterialString(row.exhibitionEvaluation)}` : "",
				readMaterialString(abilityIndex?.abilityValue) ? `能力指数 ${readMaterialString(abilityIndex?.abilityValue)}` : "",
			].filter(Boolean);

			return [
				`- ${getFrameLabel(frameNo)} ${playerName}`,
				`展示 ${toDisplay(readMaterialString(row.exhibitionTime), "-")}`,
				`一周 ${toDisplay(readMaterialString(row.oneLapTime), "-")}`,
				`回り足 ${toDisplay(readMaterialString(row.turnTime), "-")}`,
				`直線 ${toDisplay(readMaterialString(row.straightTime), "-")}`,
				`チルト ${toDisplay(readMaterialString(row.tilt), "-")}`,
				...extras,
			].join(" / ");
		})
		.join("\n");
};

const buildMotorSummaryBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null) => {
	const motorSummaryRows = sortByFrameNo(toMaterialRecordArray(raceExtra?.motorSummary));
	if (motorSummaryRows.length === 0) {
		return buildMissingBlock();
	}

	const racerNameMap = buildRacerNameMap(racers);

	return motorSummaryRows
		.map((row) => {
			const frameNo = readMaterialNumber(row.frameNo);
			const playerName = resolvePlayerName(frameNo, racerNameMap, row.playerName, row.name);
			const motorRate = readMaterialString(row.motorSecondRate) || readMaterialString(row.motorGrade);
			const evaluation = readMaterialString(row.evaluation) || readMaterialString(row.motorGrade) || readMaterialString(row.rankLabel);
			const memoParts = [
				readMaterialString(row.comment),
				readMaterialString(row.recentResults) && /^(?:前節|前々節|\d+節前)[：:]/u.test(readMaterialString(row.recentResults)) ? `過去節成績 ${readMaterialString(row.recentResults)}` : "",
				readMaterialString(row.previousUser) ? `前操者 ${readMaterialString(row.previousUser)}` : "",
				readMaterialString(row.memo),
			].filter(Boolean);

			return [
				`- ${getFrameLabel(frameNo)} ${playerName}`,
				`モーターNo ${toDisplay(readMaterialString(row.motorNo), "-")}`,
				`2連率 ${toDisplay(motorRate, "-")}`,
				`評価 ${toDisplay(evaluation, "-")}`,
				`メモ ${toDisplay(memoParts.join(" / "), "-")}`,
			].join(" / ");
		})
		.join("\n");
};

const buildWaterAndCommentsBlock = (
	racers: BoatRacerItem[],
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
) => {
	const tideInfo = readVenueWaterRecord(raceExtra?.tideInfo) ?? readVenueWaterRecord(venueExtra?.tideInfo);
	const waterSurfaceInfo =
		readVenueWaterRecord(raceExtra?.waterSurfaceInfo) ??
		readVenueWaterRecord((raceExtra as MaterialRecord | null | undefined)?.waterSurface) ??
		readVenueWaterRecord(venueExtra?.waterSurfaceInfo) ??
		readVenueWaterRecord((venueExtra as MaterialRecord | null | undefined)?.waterSurface);
	const venuePrediction = readVenueWaterRecord(raceExtra?.venuePrediction);
	const preRacePrediction = readVenueWaterRecord((raceExtra as MaterialRecord | null | undefined)?.preRacePrediction);
	const racerComments = sortByFrameNo(toMaterialRecordArray(raceExtra?.racerComments));
	const raceWarnings = toMaterialArray<string>((raceExtra as MaterialRecord | null | undefined)?.warnings).map((item) => readMaterialString(item)).filter(Boolean);
	const venueWarnings = toMaterialArray<string>((venueExtra as MaterialRecord | null | undefined)?.warnings).map((item) => readMaterialString(item)).filter(Boolean);
	const racerNameMap = buildRacerNameMap(racers);

	const tideText = [
		readMaterialString(tideInfo?.dayLabel),
		readMaterialString(tideInfo?.date),
		readMaterialString(tideInfo?.highTideTime) ? `満潮 ${readMaterialString(tideInfo?.highTideTime)}` : "",
		readMaterialString(tideInfo?.lowTideTime) ? `干潮 ${readMaterialString(tideInfo?.lowTideTime)}` : "",
		readMaterialString(tideInfo?.tideType) ? `潮回り ${readMaterialString(tideInfo?.tideType)}` : "",
	]
		.filter(Boolean)
		.join(" / ");

	const waterText = [
		readMaterialString(waterSurfaceInfo?.surfaceSummary),
		readMaterialString(waterSurfaceInfo?.featureSummary),
		readMaterialString(waterSurfaceInfo?.courseSummary),
	]
		.filter(Boolean)
		.join(" / ");

	const venueComment = [
		readMaterialString(venuePrediction?.comment),
		readMaterialString(venuePrediction?.confidence) ? `信頼度 ${readMaterialString(venuePrediction?.confidence)}` : "",
		getMainFocus(venuePrediction?.mainFocus).length > 0 ? `注目 ${getMainFocus(venuePrediction?.mainFocus).join("、")}` : "",
		readMaterialString(preRacePrediction?.focus) ? `直前中心 ${readMaterialString(preRacePrediction?.focus)}` : "",
		readMaterialString(preRacePrediction?.hole) ? `直前穴 ${readMaterialString(preRacePrediction?.hole)}` : "",
		Array.isArray(preRacePrediction?.recommendedBets) && preRacePrediction.recommendedBets.length > 0 ? `直前買い目 ${preRacePrediction.recommendedBets.map((item) => readMaterialString(item)).filter(Boolean).join("、")}` : "",
		readMaterialString(preRacePrediction?.comment),
		readMaterialString(raceExtra?.memo),
		readMaterialString(venueExtra?.note),
	]
		.filter(Boolean)
		.join(" / ");

	const warningText = [...raceWarnings, ...venueWarnings].join(" / ");

	const commentLines = racerComments.map((row) => {
		const frameNo = readMaterialNumber(row.frameNo);
		const playerName = resolvePlayerName(frameNo, racerNameMap, row.playerName, row.name);
		const comment = [readMaterialString(row.comment), readMaterialString(row.motorComment)].filter(Boolean).join(" / ");
		return `  - ${getFrameLabel(frameNo)} ${playerName}: ${toDisplay(comment, "-")}`;
	});

	if (!tideText && !waterText && !venueComment && commentLines.length === 0) {
		return buildMissingBlock();
	}

	return [
		`- 潮汐: ${toDisplay(tideText, "未取得")}`,
		`- 水面傾向: ${toDisplay(waterText, "未取得")}`,
		`- 会場コメント: ${toDisplay(venueComment, "未取得")}`,
		`- 取得注意: ${toDisplay(warningText, "未取得")}`,
		commentLines.length > 0 ? `- 選手コメント:\n${commentLines.join("\n")}` : "- 選手コメント: 未取得",
	].join("\n");
};

const extraKeyLabels: Record<string, string> = {
	biwakoSeriesResults: "びわこ節間成績",
	biwakoFramePast10: "びわこ枠別過去10走",
	biwakoRacerCourseStats: "びわこ選手別進入コース成績",
	biwakoCurrentSeriesCourseStats: "びわこ今節コース傾向",
	biwakoCurrentSeriesWinningMethods: "びわこ今節決まり手",
	biwakoScoreRanking: "びわこ得点率ランキング",
	biwakoScoreRateGuide: "びわこ得点率早見",
	biwakoResultList: "びわこ今節結果一覧",

	tsuSeriesResults: "津節間成績",
	tsuNationalRecent3: "津全国直近3節",
	tsuLocalRecent3: "津当地直近3節",
	tsuFramePast10: "津枠別過去10走",
	tsuScoreRateGuide: "津得点率早見",

	wakamatsuSeriesResults: "若松節間成績",
	wakamatsuCourseStats: "若松コース成績",
	wakamatsuNationalRecent3: "若松全国直近3節",
	wakamatsuLocalRecent3: "若松当地直近3節",
	wakamatsuFramePast10: "若松枠別過去10走",
	wakamatsuScoreRateGuide: "若松得点率早見",
	wakamatsuMotorHistory: "若松モーター履歴",

	mikuniScoreRateGuide: "三国得点率早見",
	mikuniCourseResults: "三国進入コース別成績",
	mikuniMotorHistory: "三国モーター履歴",

	fukuokaSeriesResults: "福岡節間成績",
	fukuokaRacerComments: "福岡選手コメント",
	fukuokaFramePast10: "福岡枠別過去10走",
	fukuokaScoreRateGuide: "福岡得点率早見",
	fukuokaMotorEvaluation: "福岡モーター評価",

	kojimaSeriesResults: "児島節間成績",
	kojimaRecentResults: "児島直近成績",
	kojimaCourseStats: "児島コース成績",
	kojimaMotorStats: "児島モーター成績",
	kojimaFrameStats: "児島枠別成績",
	kojimaScoreRateGuide: "児島得点率早見",

	tamagawaSeriesResults: "多摩川節間成績",
	tamagawaFramePast10: "多摩川枠別過去10走",
	tamagawaMotorHistory: "多摩川モーター履歴",
	tamagawaScoreRateGuide: "多摩川得点率早見",

	omuraPreviousDayResults: "大村前日成績",
	omuraNationalFrameStats: "大村全国枠別成績",
	omuraFrameLast10: "大村枠別直近10走",
	omuraRacerCommentsMotor: "大村コメント・モーター",

	narutoRacerPerformance: "鳴門選手成績",
	karatsuNationalRecent5: "唐津全国最近5節成績",
	karatsuRacerCourseStats: "唐津進入コース別選手成績",
	karatsuCurrentSeriesCourseStats: "唐津今節進入コース別成績",
	karatsuCurrentSeriesWinningMethods: "唐津今節決まり手",
	karatsuScoreRanking: "唐津得点率ランキング",
	karatsuTimerank: "唐津前検タイム・抽選結果",
	karatsuAllRacerComments: "唐津全選手コメント・モーター評価",
	karatsuMarutoku: "唐津マル得情報",
	karatsuMotorData: "唐津モーターデータ",
	karatsuBoatData: "唐津ボートデータ",
	motorLotteryAndPrecheck: "前検タイム・抽選結果",
	scoreRanking: "予選得点率ランキング",
	frameCourseAcquisitionRates: "枠番別コース取得率",
	courseSummary: "コース別傾向",
	amagasakiScoreRateGuide: "尼崎得点率・節間成績",
	amagasakiSectionResults: "尼崎今節成績",
	amagasakiNationalRecent3: "尼崎全国成績過去3節",
	amagasakiLocalRecent3: "尼崎当地成績過去3節",
	amagasakiFrameLast10: "尼崎枠番別過去10走",
	amagasakiCourseResults: "尼崎進入コース別選手成績",
	amagasakiRacerComments: "尼崎選手コメント",
	amagasakiPreRacePrediction: "尼崎前日予想",
	amagasakiMotorRanking: "尼崎モーターランキング",
	amagasakiBoatData: "尼崎ボートデータ",
	amagasakiDemeRanking: "尼崎出目データ",
	amagasakiResultList: "尼崎結果一覧",
	edogawaRacerCourseStats: "江戸川選手別進入コース素材",
	edogawaWaterStrategy: "江戸川潮・風・波補正",
	gamagoriCourseStats: "蒲郡コース成績素材",
	shimonosekiRacerCourseStats: "\u4e0b\u95a2\u9078\u624b\u5225\u9032\u5165\u30b3\u30fc\u30b9\u7d20\u6750",
	currentSeriesCourseStats: "\u4eca\u7bc0\u30b3\u30fc\u30b9\u6210\u7e3e",
	currentSeriesWinningMethods: "\u4eca\u7bc0\u6c7a\u307e\u308a\u624b",
	resultList: "\u30ec\u30fc\u30b9\u7d50\u679c\u4e00\u89a7",
	motorRanking: "\u30e2\u30fc\u30bf\u30fc\u30e9\u30f3\u30ad\u30f3\u30b0",
	boatData: "\u30dc\u30fc\u30c8\u30c7\u30fc\u30bf",
	demeRanking: "\u51fa\u76ee\u30c7\u30fc\u30bf",
	highPayoutRanking: "\u9ad8\u914d\u5f53\u30e9\u30f3\u30ad\u30f3\u30b0",

	originalExhibition: "会場独自展示",
	motorSummary: "モーター概要",
	abilityIndex: "能力指数",
	racerComments: "選手コメント",
	venuePrediction: "会場予想コメント",
	waterSurfaceInfo: "水面情報",
	tideInfo: "潮汐情報",
};

// Prediction-only allowlist: no result lists, payout rankings, current-series aggregates or undated score guides.
// Historical datasets retained here are reference material, not independently verified pre-cutoff snapshots.
const recentPerformanceExtraKeys = [
	"tsuNationalRecent3",
	"tsuLocalRecent3",
	"wakamatsuNationalRecent3",
	"wakamatsuLocalRecent3",
	"omuraPreviousDayResults",
	"karatsuNationalRecent5",
	"miyajimaNationalRecent3",
	"miyajimaLocalRecent3",
	"amagasakiNationalRecent3",
	"amagasakiLocalRecent3",
];

const frameCourseExtraKeys = [
	"biwakoFramePast10",
	"biwakoRacerCourseStats",
	"tsuFramePast10",
	"wakamatsuCourseStats",
	"wakamatsuFramePast10",
	"mikuniCourseResults",
	"fukuokaFramePast10",
	"kojimaCourseStats",
	"kojimaFrameStats",
	"tamagawaFramePast10",
	"omuraNationalFrameStats",
	"omuraFrameLast10",
	"karatsuRacerCourseStats",
	"miyajimaFrameLast10",
	"miyajimaCourseResults",
	"frameCourseAcquisitionRates",
	"courseSummary",
	"amagasakiFrameLast10",
	"amagasakiCourseResults",
	"edogawaRacerCourseStats",
	"gamagoriCourseStats",
	"shimonosekiRacerCourseStats",
];

const motorExtraKeys = [
	"wakamatsuMotorHistory",
	"mikuniMotorHistory",
	"fukuokaMotorEvaluation",
	"kojimaMotorStats",
	"tamagawaMotorHistory",
	"omuraRacerCommentsMotor",
	"karatsuTimerank",
	"karatsuAllRacerComments",
	"karatsuMarutoku",
	"karatsuMotorData",
	"karatsuBoatData",
	"miyajimaMotorHistory",
	"motorLotteryAndPrecheck",
	"amagasakiMotorRanking",
	"amagasakiBoatData",
	"motorRanking",
	"boatData",
	"motorSummary",
	"abilityIndex",
];

const formatGenericExtraRow = (row: MaterialRecord, racerNameMap: Map<number, string>): string => {
	const frameNo = readMaterialNumber(row.frameNo ?? row.frame ?? row.lane ?? row.boatNumber);
	const playerName = resolvePlayerName(frameNo, racerNameMap, row.playerName, row.name, row.racerName, row.boatRacerName);

	const preferredPairs = [
		["登録", row.registrationNo],
		["級別", row.className],
		["支部", row.branch],
		["成績", row.result ?? row.results ?? row.seriesResult ?? row.finish],
		["順位", row.rank],
		["日", row.dayLabel],
		["ST", row.startTiming ?? row.st ?? row.averageStart ?? row.avgSt],
		["scoreRate", row.scoreRate],
		["scoreRank", row.scoreRank],
		["after1", row.scoreAfterFirst],
		["after2", row.scoreAfterSecond],
		["after3", row.scoreAfterThird],
		["border", row.scoreBorder],
		["entryRate", row.entryRate],
		["avgST", row.averageStartTiming],
		["firstRate", row.firstRate],
		["勝率", row.winRate ?? row.localWinRate],
		["2連率", row.secondRate ?? row.twoRate ?? row.localSecondRate],
		["コース", row.course ?? row.entryCourse ?? row.approachCourse],
		["カテゴリ", row.category],
		["期間", row.period],
		["モーター", row.motorNo ?? row.motorNumber],
		["M2連率", row.motorSecondRate ?? row.motorTwoRate],
		["素性", row.motorNature ?? row.motorNatureEvaluation],
		["前検", row.precheckTime],
		["ボート", row.boatNo],
		["B2連率", row.boatSecondRate],
		["展示", row.exhibitionTime ?? row.displayTime],
		["一周", row.lapTime ?? row.oneLapTime],
		["回り足", row.turnTime ?? row.turningTime],
		["直線", row.straightTime],
		["評価", row.evaluation ?? row.rankText ?? row.mark],
		["コメント", row.comment ?? row.memo ?? row.motorComment],
		["メモ", row.note],
	];

	const parts = preferredPairs
		.map(([label, value]) => {
			const text = readMaterialString(value);
			return text ? `${label}:${text}` : "";
		})
		.filter(Boolean);


	const contextualLabel = [
		readMaterialString(row.racerName),
		readMaterialString(row.playerName),
		readMaterialString(row.name),
		readMaterialString(row.dayLabel) ? `${readMaterialString(row.dayLabel)}日目` : "",
		readMaterialString(row.course) ? `${readMaterialString(row.course)}コース` : "",
		readMaterialString(row.category),
		readMaterialString(row.motorNo) ? `モーター${readMaterialString(row.motorNo)}` : "",
		readMaterialString(row.boatNo) ? `ボート${readMaterialString(row.boatNo)}` : "",
	]
		.filter(Boolean)
		.join(" ");
	const label = frameNo ? `${getFrameLabel(frameNo)} ${playerName}` : contextualLabel || playerName || "未取得";

	return `- ${label}: ${parts.length > 0 ? parts.join(" / ") : "詳細未取得"}`;
};

const readExtraValueRows = (value: unknown): MaterialRecord[] => {
	if (Array.isArray(value)) {
		return value.filter(isMaterialRecord);
	}

	if (isMaterialRecord(value)) {
		return Object.values(value).filter(isMaterialRecord);
	}

	return [];
};

const buildExtraCollectionBlock = (
	racers: BoatRacerItem[],
	venueExtra: BoatVenueExtraVenue | null | undefined,
	raceExtra: BoatVenueExtraRace | null | undefined,
	keys: string[],
) => {
	const racerNameMap = buildRacerNameMap(racers);
	const lines: string[] = [];

	for (const key of keys) {
		const raceRows = readExtraValueRows((raceExtra as MaterialRecord | null | undefined)?.[key]);
		const venueRows = readExtraValueRows((venueExtra as MaterialRecord | null | undefined)?.[key]);
		const rows = raceRows.length > 0 ? raceRows : venueRows;

		if (rows.length === 0) {
			continue;
		}

		lines.push(`■ ${extraKeyLabels[key] ?? key}`);
		lines.push(...rows.slice(0, 8).map((row) => formatGenericExtraRow(row, racerNameMap)));
	}

	if (lines.length === 0) {
		return buildMissingBlock();
	}

	return lines.join("\n");
};

const buildRecentPerformanceBlock = (
	racers: BoatRacerItem[],
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
) => buildExtraCollectionBlock(racers, venueExtra, raceExtra, recentPerformanceExtraKeys);

const buildFrameCourseTrendBlock = (
	racers: BoatRacerItem[],
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
) => buildExtraCollectionBlock(racers, venueExtra, raceExtra, frameCourseExtraKeys);

const buildMotorHistoryBlock = (
	racers: BoatRacerItem[],
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
) => buildExtraCollectionBlock(racers, venueExtra, raceExtra, motorExtraKeys);

const evaluationMap: Record<string, string> = {
	good: "良",
	normal: "普通",
	bad: "注意",
	unknown: "未評価",
};

export const normalizeBoatRegistrationPeriod = (value: unknown): string => {
	const match = readMaterialString(value).normalize("NFKC").replace(/\s+/gu,"").match(/^(?:第)?([1-9]\d{0,2})(?:期)?$/u);
	return match ? match[1] + "期" : "";
};
const normalizePeriodRegistrationNo = (value: unknown): string => {
	const no = readMaterialString(value).normalize("NFKC");
	return /^\d{4}$/u.test(no) ? no : "";
};
export function buildBoatRegistrationPeriodMap(venueExtra?: BoatVenueExtraVenue | null, raceExtra?: BoatVenueExtraRace | null): Map<string,string> {
	const candidates = new Map<string,Set<string>>();
	const races = [...(Array.isArray(venueExtra?.races) ? venueExtra.races : []), ...(raceExtra ? [raceExtra] : [])];
	for (const extra of races) {
		for (const row of toMaterialRecordArray(extra.entryTable)) {
			const no = normalizePeriodRegistrationNo(row.registrationNo ?? row.registerNo);
			const period = normalizeBoatRegistrationPeriod(row.term ?? row.registrationPeriod ?? row.registrationTerm);
			if (!no || !period || !/(?:official|boatrace)/iu.test(readMaterialString(row.source))) continue;
			const values = candidates.get(no) ?? new Set<string>();
			values.add(period);
			candidates.set(no,values);
		}
	}
	return new Map([...candidates].filter(([,values])=>values.size===1).map(([no,values])=>[no,[...values][0]]));
}
export function resolveBoatRegistrationPeriod(racer: BoatRacerItem, periods: Map<string,string>): {period:string;source:string;acquiredAt:string} {
	const no = normalizePeriodRegistrationNo(racer.registrationNo);
	if (!no) return {period:"",source:"",acquiredAt:""};
	const record = racer as BoatRacerItem & Record<string,unknown>;
	const officialUrl = "https://www.boatrace.jp/owpc/pc/data/racersearch/profile?toban="+no;
	const direct = normalizeBoatRegistrationPeriod(record.registrationPeriod ?? record.registrationTerm ?? record.term ?? record.period);
	if (direct && racer.registrationPeriodSource === "official:boatrace-racer-profile" && racer.registrationPeriodSourceUrl === officialUrl && Number.isFinite(Date.parse(racer.registrationPeriodAcquiredAt ?? ""))) {
		return {period:direct,source:officialUrl,acquiredAt:racer.registrationPeriodAcquiredAt ?? ""};
	}
	const extra = periods.get(no) ?? "";
	if (direct && extra && direct !== extra) return {period:"",source:"",acquiredAt:""};
	if (extra) return {period:extra,source:"会場公式出走表（登録番号一致）",acquiredAt:""};
	return {period:direct,source:direct ? "出走表の登録期欄（取得時点未確認）" : "",acquiredAt:""};
}
const buildRacerBlock = (racer: BoatRacerItem, periods: Map<string,string>) => {
	const registration = resolveBoatRegistrationPeriod(racer,periods);
	const flText = `${racer.fCount ?? "-"}/${racer.lCount ?? "-"}`;

	return [
		`### ${racer.frameNo}号艇 ${racer.name}`,
		`- 登録番号: ${toDisplay(racer.registrationNo)}`,
		`- 登録期: ${toDisplay(registration.period)}`,
		`- 登録期 source: ${toDisplay(registration.source)}`,
		`- 登録期 取得日時: ${toDisplay(registration.acquiredAt)}`,
		`- 支部: ${toDisplay(racer.branch)}`,
		`- 出身地: ${toDisplay(racer.hometown)}`,
		`- 級別: ${toDisplay(racer.class)}`,
		`- 年齢: ${toDisplay(racer.age)}`,
		`- 体重: ${toDisplay(racer.weight)}`,
		`- F/L: ${flText}`,
		`- 平均ST: ${toDisplay(racer.averageStart)}`,
		`- 全国勝率: ${toDisplay(racer.winRate)}`,
		`- 全国2連率: ${toDisplay(racer.secondRate)}`,
		`- 全国3連率: ${toDisplay(racer.thirdRate)}`,
		`- 当地勝率: ${toDisplay(racer.localWinRate)}`,
		`- 当地2連率: ${toDisplay(racer.localSecondRate)}`,
		`- 当地3連率: ${toDisplay(racer.localThirdRate)}`,
		`- モーター: ${toDisplay(racer.motorNo)}`,
		`- モーター2連率: ${toDisplay(racer.motorSecondRate)}`,
		`- モーター3連率: ${toDisplay(racer.motorThirdRate)}`,
		`- ボート: ${toDisplay(racer.boatMotorNo)}`,
		`- ボート2連率: ${toDisplay(racer.boatSecondRate)}`,
		`- ボート3連率: ${toDisplay(racer.boatThirdRate)}`,
		`- コメント: ${toDisplay(racer.comment)}`,
	].join("\n");
};

const buildExhibitionBlock = (item: BoatExhibitionItem) => [
	`### ${item.frameNo}号艇`,
	`- 展示タイム: ${toDisplay(item.exhibitionTime)}`,
	`- 直前体重: ${toDisplay(item.weight)}`,
	`- 調整重量: ${toDisplay(item.weightAdjustment)}`,
	`- チルト: ${toDisplay(item.tilt)}`,
	`- 展示ST: ${toDisplay(item.startTiming)}`,
	`- 進入: ${toDisplay(item.course)}`,
	`- 評価: ${evaluationMap[item.evaluation ?? "unknown"]}`,
	`- メモ: ${toDisplay(item.memo)}`,
].join("\n");

const hasPredictionExhibitionValue = (value: unknown): boolean => {
	const text = readMaterialString(value).normalize("NFKC");
	return Boolean(text && !["-", "--", "-.-", "-.--", "未取得", "未公開", "確認中", "未設定"].includes(text));
};

export function isBoatPredictionExhibitionTime(value: unknown): boolean {
	const text = readMaterialString(value)
		.normalize("NFKC")
		.replace(/\s*秒$/u, "")
		.trim();
	if (!text || ["-", "--", "-.-", "-.--", "未取得", "未公開", "確認中", "未設定", "0"].includes(text)) {
		return false;
	}

	const numeric = Number(text);
	return Number.isFinite(numeric) && numeric > 0;
}

const hasResolvedPredictionExhibition = (item: BoatExhibitionItem): boolean => {
	const memo = readMaterialString(item.memo);
	const hasOriginalExhibitionMetric =
		memo.includes("一周/周回 ") ||
		memo.includes("回り足 ") ||
		memo.includes("直線 ");

	return Boolean(
		isBoatPredictionExhibitionTime(item.exhibitionTime) ||
			hasPredictionExhibitionValue(item.tilt) ||
			hasPredictionExhibitionValue(item.startTiming) ||
			hasPredictionExhibitionValue(item.course) ||
			hasOriginalExhibitionMetric,
	);
};

const resolvePredictionExhibitions = (
	race: BoatRaceItem,
	raceExtra?: BoatVenueExtraRace | null,
): BoatExhibitionItem[] => {
	const raceRows = toMaterialArray<BoatExhibitionItem>(
		(race as { exhibitions?: unknown }).exhibitions,
	).filter(hasResolvedPredictionExhibition);
	if (raceRows.length > 0) {
		return raceRows;
	}

	const officialBeforeInfo = readOfficialBeforeInfo(raceExtra ?? undefined);
	const officialRows = toMaterialRecordArray(officialBeforeInfo?.exhibitionRows);
	const officialBeforeRows = toMaterialRecordArray(officialBeforeInfo?.beforeInfo);
	const originalRows = toMaterialRecordArray(raceExtra?.originalExhibition);
	const startRows = toMaterialRecordArray(raceExtra?.startExhibition);
	const beforeRows = toMaterialRecordArray((raceExtra as MaterialRecord | null | undefined)?.beforeInfo);

	const byFrame = new Map<number, MaterialRecord>();

	const mergeRow = (row: MaterialRecord) => {
		const frameNo = readMaterialNumber(row.frameNo);
		if (!frameNo) {
			return;
		}

		const current = byFrame.get(frameNo) ?? { frameNo };
		byFrame.set(frameNo, { ...current, ...row });
	};

	officialRows.forEach(mergeRow);
	officialBeforeRows.forEach(mergeRow);
	originalRows.forEach(mergeRow);
	startRows.forEach(mergeRow);
	beforeRows.forEach(mergeRow);

	return sortByFrameNo([...byFrame.values()]).map((row) => {
		const lapTime = readFirstMaterialString(row.lapTime, row.oneLapTime, row.oneRoundTime, row.halfLapTime);
		const turnTime = readFirstMaterialString(row.turnTime, row.mawariashi);
		const straightTime = readFirstMaterialString(row.straightTime);
		const weight = readFirstMaterialString(row.weight);
		const adjustment = readFirstMaterialString(row.adjustment);
		const memo = [
			lapTime ? `一周/周回 ${lapTime}` : "",
			turnTime ? `回り足 ${turnTime}` : "",
			straightTime ? `直線 ${straightTime}` : "",
			weight ? `体重 ${weight}` : "",
			adjustment ? `調整 ${adjustment}` : "",
		].filter(Boolean).join(" / ");

		return {
			frameNo: (readMaterialNumber(row.frameNo) ?? 0) as BoatExhibitionItem["frameNo"],
			exhibitionTime: readFirstMaterialString(row.exhibitionTime, row.displayTime),
			weight,
			weightAdjustment: adjustment,
			tilt: readFirstMaterialString(row.tilt),
			startTiming: readFirstMaterialString(row.startTiming, row.st, row.officialStart),
			course: readFirstMaterialString(row.course, row.courseNo),
			evaluation: readFirstMaterialString(row.exhibitionEvaluation, row.evaluation) as BoatExhibitionItem["evaluation"],
			memo,
		};
	}).filter(hasResolvedPredictionExhibition);
};

export type BoatPredictionExhibitionAvailability = {
	status: "complete" | "partial" | "missing";
	availableFrameCount: number;
	exhibitionTimeFrameCount: number;
	hasNonTimeInfo: boolean;
	nonTimeInfoLabel: string;
	hasExhibitionTime: boolean;
	hasStartTiming: boolean;
	hasCourse: boolean;
	hasTilt: boolean;
	label: string;
};

export function getBoatPredictionExhibitionAvailability(params: {
	race: BoatRaceItem;
	raceExtra?: BoatVenueExtraRace | null;
}): BoatPredictionExhibitionAvailability {
	const exhibitions = resolvePredictionExhibitions(params.race, params.raceExtra);
	const availableFrames = new Set<number>();
	const exhibitionTimeFrames = new Set<number>();
	let hasExhibitionTime = false;
	let hasStartTiming = false;
	let hasCourse = false;
	let hasTilt = false;

	for (const item of exhibitions) {
		const hasAny = [item.startTiming, item.course, item.tilt]
			.some(hasPredictionExhibitionValue);
		const isValidFrame = Number.isInteger(item.frameNo) && item.frameNo >= 1 && item.frameNo <= 6;
		if (isValidFrame && (hasAny || isBoatPredictionExhibitionTime(item.exhibitionTime))) {
			availableFrames.add(item.frameNo);
		}
		if (isValidFrame && isBoatPredictionExhibitionTime(item.exhibitionTime)) {
			exhibitionTimeFrames.add(item.frameNo);
		}
		hasExhibitionTime ||= isBoatPredictionExhibitionTime(item.exhibitionTime);
		hasStartTiming ||= hasPredictionExhibitionValue(item.startTiming);
		hasCourse ||= hasPredictionExhibitionValue(item.course);
		hasTilt ||= hasPredictionExhibitionValue(item.tilt);
	}

	const availableFrameCount = availableFrames.size;
	const exhibitionTimeFrameCount = exhibitionTimeFrames.size;
	const hasNonTimeInfo = availableFrameCount > exhibitionTimeFrameCount;
	const status = exhibitionTimeFrameCount >= 6
		? "complete"
		: exhibitionTimeFrameCount > 0
			? "partial"
			: "missing";
	const detailNames = [
		hasExhibitionTime ? "展示タイム" : "",
		hasStartTiming ? "展示ST" : "",
		hasCourse ? "進入" : "",
		hasTilt ? "チルト" : "",
	].filter(Boolean);
	const nonTimeInfoLabel = detailNames.filter((name) => name !== "展示タイム").join("・");
	const label = status === "complete"
		? `展示取得済み (${exhibitionTimeFrameCount}/6艇: ${detailNames.join("・")})`
		: status === "partial"
			? `展示タイム一部取得 ${exhibitionTimeFrameCount}/6`
			: "展示タイム未取得 / 事前予想";

	return {
		status,
		availableFrameCount,
		exhibitionTimeFrameCount,
		hasNonTimeInfo,
		nonTimeInfoLabel,
		hasExhibitionTime,
		hasStartTiming,
		hasCourse,
		hasTilt,
		label,
	};
}

export function getBoatPredictionExhibitionCardLabel(
	availability: BoatPredictionExhibitionAvailability,
): string {
	if (availability.status === "complete") {
		return "展示タイムOK";
	}
	if (availability.exhibitionTimeFrameCount > 0) {
		return `展示タイム一部取得 ${availability.exhibitionTimeFrameCount}/6`;
	}
	return "展示タイム未取得";
}

const readFirstRecord = (...values: unknown[]): MaterialRecord | null => {
	for (const value of values) {
		if (isMaterialRecord(value)) {
			return value;
		}
	}

	return null;
};

const parseOddsNumber = (value: unknown): number | null => {
	const text = readMaterialString(value)
		.replace(/,/g, "")
		.replace(/倍/g, "")
		.trim();

	if (!text || text === "-" || text === "--") {
		return null;
	}

	const parsed = Number(text);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const getValidOddsRows = (rows: MaterialRecord[]): MaterialRecord[] => {
	const seenCombinations = new Set<string>();

	return rows
		.filter((row) =>
			Boolean(readMaterialString(row.combination)) &&
			parseOddsNumber(row.odds) !== null
		)
		.sort(
			(left, right) =>
				(parseOddsNumber(left.odds) ?? Number.POSITIVE_INFINITY) -
				(parseOddsNumber(right.odds) ?? Number.POSITIVE_INFINITY),
		)
		.filter((row) => {
			const combination = readMaterialString(row.combination);

			if (seenCombinations.has(combination)) {
				return false;
			}

			seenCombinations.add(combination);
			return true;
		});
};

const formatOddsLine = (row: MaterialRecord): string => {
	const combination = toDisplay(readMaterialString(row.combination), "-");
	const odds = toDisplay(readMaterialString(row.odds).replace(/倍/g, ""), "-");
	const popularity = readMaterialString(row.popularity);

	return `- ${combination} ${odds}倍${popularity ? ` 人気:${popularity}` : ""}`;
};

const formatOddsRows = (title: string, rows: MaterialRecord[], limit = 5): string[] => {
	const validRows = getValidOddsRows(rows).slice(0, limit);

	return [
		title,
		...(validRows.length > 0
			? validRows.map((row) => formatOddsLine(row))
			: ["- 未取得（TODAYレースページの自動更新後に反映）"]),
	];
};

const formatFullOddsRows = (title: string, rows: MaterialRecord[]): string[] => {
	const validRows = getValidOddsRows(rows);

	return [
		title,
		...(validRows.length > 0
			? validRows.map((row) => formatOddsLine(row))
			: ["- 未取得（TODAYレースページの自動更新後に反映）"]),
	];
};

const formatTrifectaAllOddsRows = (rows: MaterialRecord[]): string[] => {
	const validRows = getValidOddsRows(rows);

	if (validRows.length === 0) {
		return [
			"■ 3連単 全オッズ",
			"- 未取得（TODAYレースページの自動更新後に反映）",
		];
	}

	const groupedLines = [1, 2, 3, 4, 5, 6].flatMap((firstFrame) => {
		const groupRows = validRows.filter((row) =>
			readMaterialString(row.combination).startsWith(`${firstFrame}-`)
		);

		if (groupRows.length === 0) {
			return [];
		}

		return [
			`1着 ${firstFrame}:`,
			...groupRows.map((row) => formatOddsLine(row)),
			"",
		];
	});

	return [
		"■ 3連単 全オッズ",
		...groupedLines,
	];
};

const readOddsBetType = (row: MaterialRecord): string =>
	readFirstMaterialString(row.betType, row.type).replace(/\s+/g, "");

const buildOddsBlock = (race: BoatRaceItem, raceExtra?: BoatVenueExtraRace | null) => {
	const raceRecord = race as MaterialRecord;
	const raceExtraRecord = isMaterialRecord(raceExtra) ? raceExtra : null;
	const oddsPreview = raceRecord.oddsPreview ?? raceExtraRecord?.oddsPreview;
	const oddsRecord = readFirstRecord(oddsPreview);
	const arrayOddsRows = toMaterialRecordArray(oddsPreview);

	const readOddsRows = (key: string, betType: string): MaterialRecord[] => {
		const objectRows = toMaterialRecordArray(oddsRecord?.[key]);

		if (objectRows.length > 0) {
			return objectRows;
		}

		return arrayOddsRows.filter((row) => readOddsBetType(row) === betType);
	};

	const trifectaAll = getValidOddsRows(readOddsRows("trifectaAll", "3連単"));
	const exactaAll = getValidOddsRows(readOddsRows("exactaAll", "2連単"));
	const quinellaAll = getValidOddsRows(readOddsRows("quinellaAll", "2連複"));

	const trifectaTopSource = readOddsRows("trifectaTop", "3連単");
	const exactaTopSource = readOddsRows("exactaTop", "2連単");
	const quinellaTopSource = readOddsRows("quinellaTop", "2連複");

	const updatedAt = readMaterialString(oddsRecord?.updatedAt);

	return [
		`公式オッズ更新時刻: ${toDisplay(updatedAt)}`,
		`取得状況: 3連単 ${trifectaAll.length}件 / 2連単 ${exactaAll.length}件 / 2連複 ${quinellaAll.length}件`,
		"",
		...formatOddsRows("■ 3連単 人気上位", [...trifectaTopSource, ...trifectaAll], 5),
		"",
		...formatOddsRows("■ 2連単 人気上位", [...exactaTopSource, ...exactaAll], 3),
		"",
		...formatOddsRows("■ 2連複 人気上位", [...quinellaTopSource, ...quinellaAll], 3),
		"",
		...formatTrifectaAllOddsRows(trifectaAll),
		"",
		...formatFullOddsRows("■ 2連単 全オッズ", exactaAll),
		"",
		...formatFullOddsRows("■ 2連複 全オッズ", quinellaAll),
	].join("\n");
};

const buildStartExhibitionBlock = (race: BoatRaceItem) => {
	const startExhibition = toMaterialArray<NonNullable<BoatRaceItem["startExhibition"]>[number]>(
		(race as { startExhibition?: unknown }).startExhibition,
	);

	if (startExhibition.length > 0) {
		const sortedStartExhibition = [...startExhibition].sort(
			(left, right) => Number(left.course ?? 99) - Number(right.course ?? 99),
		);

		const formation = sortedStartExhibition.map((item) => item.frameNo).join("-") || "未取得";

		const slow =
			sortedStartExhibition
				.filter((item) => Number(item.course) <= 3)
				.map((item) => item.frameNo)
				.join("-") || "未取得";

		const dash =
			sortedStartExhibition
				.filter((item) => Number(item.course) > 3)
				.map((item) => item.frameNo)
				.join("-") || "未取得";

		return [
			`進入想定: ${formation}`,
			`スロー候補: ${slow}`,
			`ダッシュ候補: ${dash}`,
			"スタート展示:",
			...sortedStartExhibition.map((item) => `- ${item.frameNo}号艇 コース${item.course} ST ${toDisplay(item.startTiming)}`),
		].join("\n");
	}

	const exhibitions = toMaterialArray<BoatExhibitionItem>(
		(race as { exhibitions?: unknown }).exhibitions,
	).filter(hasResolvedPredictionExhibition);

	if (exhibitions.length === 0) {
	return "- 展示更新待ち（進入・スタート展示は取得後に追加反映されます）";
}

	const sortedExhibitions = [...exhibitions].sort(
		(left, right) => Number(left.course ?? 99) - Number(right.course ?? 99),
	);

	const formation = sortedExhibitions.map((item) => item.frameNo).join("-") || "未取得";

	const slow =
		sortedExhibitions
			.filter((item) => Number(item.course ?? 99) <= 3)
			.map((item) => item.frameNo)
			.join("-") || "未取得";

	const dash =
		sortedExhibitions
			.filter((item) => Number(item.course ?? 99) > 3)
			.map((item) => item.frameNo)
			.join("-") || "未取得";

	return [
		`進入想定: ${formation}`,
		`スロー候補: ${slow}`,
		`ダッシュ候補: ${dash}`,
		"スタート展示:",
		...sortedExhibitions.map((item) => `- ${item.frameNo}号艇 コース${toDisplay(item.course)} ST ${toDisplay(item.startTiming)}`),
	].join("\n");
};

export function buildBoatPredictionVenueContextMaterial(params: {
	venue: BoatTodayVenueItem;
	venueFeatureNote?: BoatVenueFeatureNote | null;
	venueFeatureInsights?: BoatVenueUserInsight[];
}): string {
	const { venue, venueFeatureNote, venueFeatureInsights = [] } = params;

	return [
		[
			"[B. \u4f1a\u5834\u7279\u5fb4\u30ce\u30fc\u30c8 / Venue Selector\u5168\u6587]",
			buildBoatVenueFeatureFullMaterial(venueFeatureNote) || "- \u672a\u767b\u9332",
		].join("\n"),
		[
			"[B2. MY ANALYSIS LOG / \u81ea\u5206\u5206\u6790\u30b5\u30de\u30ea\u30fc\u5168\u6587]",
			buildBoatVenueUserInsightMaterial(venue.venueName, venueFeatureInsights),
		].join("\n"),
	].join("\n\n");
}

export function buildBoatPredictionMaterial(params: {
	venue: BoatTodayVenueItem;
	race: BoatRaceItem;
	venueExtra?: BoatVenueExtraVenue | null;
	raceExtra?: BoatVenueExtraRace | null;
	venueFeatureNote?: BoatVenueFeatureNote | null;
	venueFeatureInsights?: BoatVenueUserInsight[];
	includeVenueContext?: boolean;
}): string {
	const { venue, race, venueExtra, raceExtra, venueFeatureNote, venueFeatureInsights = [], includeVenueContext = true } = params;
	const racers = toMaterialArray<BoatRacerItem>((race as { racers?: unknown }).racers);
	const registrationPeriods = buildBoatRegistrationPeriodMap(venueExtra,raceExtra);
	const exhibitions = resolvePredictionExhibitions(race, raceExtra);
	const exhibitionAvailability = getBoatPredictionExhibitionAvailability({ race, raceExtra });
	const hasCompletePredictionExhibition = exhibitionAvailability.status === "complete";
	const venueStartExhibitionMaterial = buildVenueStartExhibitionBlock(racers, raceExtra);
	const raceStartExhibitionMaterial = buildStartExhibitionBlock(race);

	const sections = [
		[
			"[A. レース基本情報]",
			`会場名: ${venue.venueName}`,
			`日付: ${venue.date}`,
			`レース番号: ${race.raceNo}R`,
			`締切予定: ${toDisplay(race.deadlineTime)}`,
			`発走予定: ${toDisplay(race.startTime)}`,
			`レースタイトル: ${toDisplay(race.title)}`,
			`時間帯: ${formatBoatPredictionSessionLabel(getBoatPredictionVenueTimeKind(venue, venue.races))}`,
			`race_id: ${toDisplay(race.raceId)}`,
		].join("\n"),
		[
			"[A2. 最重要 / 欠場・展示不参加確認]",
			buildParticipationAlertMaterialBlock(race, raceExtra),
		].join("\n"),
		...(includeVenueContext
			? [
					[
						"[B. \u4f1a\u5834\u7279\u5fb4\u30ce\u30fc\u30c8 / Venue Selector\u5168\u6587]",
						buildBoatVenueFeatureFullMaterial(venueFeatureNote) || "- \u672a\u767b\u9332",
					].join("\n"),
					[
						"[B2. MY ANALYSIS LOG / \u81ea\u5206\u5206\u6790\u30b5\u30de\u30ea\u30fc\u5168\u6587]",
						buildBoatVenueUserInsightMaterial(venue.venueName, venueFeatureInsights),
					].join("\n"),
				]
			: []),
		buildWeatherMaterialBlock(race, venue, venueExtra, raceExtra),
		[
			"[D. 出走表 基本データ]",
			racers.length > 0 ? racers.map((racer) => buildRacerBlock(racer, registrationPeriods)).join("\n\n") : "出走表サンプルなし",
		].join("\n"),
		[
			"[E. モーター / ボート評価]",
			racers.length > 0
				? racers
						.map(
							(racer) =>
								`- ${racer.frameNo}号艇 モーター${toDisplay(racer.motorNo)} (${toDisplay(racer.motorSecondRate)}) / ボート${toDisplay(racer.boatMotorNo)} (${toDisplay(racer.boatSecondRate)})`,
						)
						.join("\n")
				: "モーター / ボート評価サンプルなし",
		].join("\n"),
		[
			"[F. 展示情報]",
			exhibitionAvailability.label,
			exhibitionAvailability.status === "missing" && exhibitionAvailability.hasNonTimeInfo
				? `参考: ${exhibitionAvailability.nonTimeInfoLabel || "非タイム展示項目"}がsourceに含まれますが、展示タイム未取得のため展示反映扱いにはしません。`
				: "",
			exhibitions.length > 0
			    ? exhibitions.map((item) => buildExhibitionBlock(item)).join("\n\n")
				: "- 展示更新待ち（事前予想は可能です。展示取得後に再コピーしてください）",
			].join("\n"),
		[
			"[G. 進入 / スタート展示]",
			venueStartExhibitionMaterial !== buildMissingBlock()
				? venueStartExhibitionMaterial
				: raceStartExhibitionMaterial,
		].join("\n"),
		[
			"[H. 04 Odds Board / 🎯 公式オッズ確認]",
			buildOddsBlock(race, raceExtra),
		].join("\n"),
		[
	"[I. 予想時点チェック]",
	hasCompletePredictionExhibition
		? "素材モード: 展示反映済み"
		: exhibitionAvailability.status === "partial"
			? `素材モード: ${exhibitionAvailability.label}`
			: "素材モード: 展示タイム未取得 / 事前予想",
	...(hasCompletePredictionExhibition
		? [
				"- 公式展示タイム6艇分を取得済みです。展示・進入・モーター・ボート・風・波・公式オッズを総合して予想できます。",
				"- この素材は予想用のため、着順・払戻・決まり手などの結果情報は含めません。対象日を含む今節集計・得点率・結果一覧・出目/高配当集計は締切前の時点証拠がないため出力対象外。過去成績や機力・コメントも対象R締切前に利用可能だったことを確認できる場合のみ予想に使用してください。",
			]
		: exhibitionAvailability.status === "partial"
			? [
				"- 展示タイム一部取得です。未取得の展示タイムは推測で補完せず、取得済みの展示タイム・出走表・天気・モーター・公式オッズを合わせて判断してください。",
				"- この素材は予想用のため、着順・払戻・決まり手などの結果情報は含めません。対象日を含む今節集計・得点率・結果一覧・出目/高配当集計は締切前の時点証拠がないため出力対象外。過去成績や機力・コメントも対象R締切前に利用可能だったことを確認できる場合のみ予想に使用してください。",
			]
			: [
				"- 出走表・天気・モーター・公式オッズを使って事前予想できます。",
				"- 展示タイム未取得です。展示反映済み素材として扱わず、事前予想として扱ってください。",
				...(exhibitionAvailability.hasNonTimeInfo
					? ["- 進入・チルト・体重など非タイム項目が含まれていても、展示タイム未取得なら展示反映扱いにしないでください。"]
					: []),
				"- 展示取得後は、最新素材を再コピーしてください。",
				"- この素材は予想用のため、着順・払戻・決まり手などの結果情報は含めません。対象日を含む今節集計・得点率・結果一覧・出目/高配当集計は締切前の時点証拠がないため出力対象外。過去成績や機力・コメントも対象R締切前に利用可能だったことを確認できる場合のみ予想に使用してください。",
			]),
].join("\n"),
		[
	"[J. GPTへの予想依頼メモ]",
	hasCompletePredictionExhibition
		? "この資料をもとに、展示・進入・モーター・ボート・風・波を総合し、オッズではなく展開を重視して競艇予想をしてください。"
		: exhibitionAvailability.status === "partial"
			? `この資料は${exhibitionAvailability.label}素材です。未取得の展示タイムを補完せず、出走表・天気・モーター・ボートと取得済み展示タイムを中心に、オッズではなく展開を重視して競艇予想をしてください。`
			: "この資料は展示タイム未取得の事前予想素材です。非タイム項目があっても展示反映扱いにせず、出走表・天気・モーター・ボートを中心に、オッズではなく展開を重視して競艇予想をしてください。展示取得後は再確認してください。",
	"買い目は3連単10点。",
	"厚め2点、本線3点、中穴3点、大穴2点。",
	"2連単は使わない。",
	"オッズではなく展開を重視。",
	"展開の根拠、危険な人気、穴候補も短く説明してください。",
].join("\n"),
		[
			"[K. 公式直前情報]",
			buildOfficialBeforeInfoBlock(racers, raceExtra),
		].join("\n"),
		[
			"[L. スタート展示]",
			buildVenueStartExhibitionBlock(racers, raceExtra),
		].join("\n"),
		[
			"[M. 成績・勝率]",
			[
				buildScoreQuickLookBlock(racers, raceExtra),
				buildVenueRecordDetailsBlock(racers, raceExtra),
			].filter((block) => block !== buildMissingBlock()).join("\n\n") || buildMissingBlock(),
		].join("\n"),
		[
			"[N. 会場独自展示]",
			buildOriginalExhibitionBlock(racers, raceExtra),
		].join("\n"),
		[
			"[O. モーター]",
			buildMotorSummaryBlock(racers, raceExtra),
		].join("\n"),
		[
			"[P. 水面・コメント]",
			buildWaterAndCommentsBlock(racers, venueExtra, raceExtra),
		].join("\n"),
		[
			"[Q. 直近成績・節間成績]",
			buildRecentPerformanceBlock(racers, venueExtra, raceExtra),
		].join("\n"),
		[
			"[R. 枠別 / コース別傾向]",
			buildFrameCourseTrendBlock(racers, venueExtra, raceExtra),
		].join("\n"),
		[
			"[S. 会場別モーター履歴・気配]",
			buildMotorHistoryBlock(racers, venueExtra, raceExtra),
		].join("\n"),
	];

	return sections.join("\n\n");
}
