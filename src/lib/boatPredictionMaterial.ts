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

type PredictionWeatherStatus = "締切前取得・対象R時点" | "締切前取得・別R参考" | "締切前取得・時刻表示参考" | "時点未確認・予想根拠使用不可" | "未取得";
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
				&& fetchedAtText.slice(0,10) === date && (!Number.isFinite(observedAt) || (observedAt < deadline && observedAt <= fetchedAt));
			const matchingDate = weatherDate === date;
			const sameRace = scope === "race" && kind === "race-beforeinfo" && requestedNo === targetRaceNo && referenceNo === targetRaceNo;
			const earlierRace = (kind === "race-beforeinfo" || kind === "venue-reference") && referenceNo !== null && referenceNo >= 1 && referenceNo < targetRaceNo;
			if (matchingDate && validTime && sameRace) candidates.push({ record:value, status:"締切前取得・対象R時点", priority:3, fetchedAt });
			else if (matchingDate && validTime && earlierRace) candidates.push({ record:value, status:"締切前取得・別R参考", priority:2, fetchedAt });
			else if (matchingDate && validTime && (kind === "race-beforeinfo" || kind === "venue-reference") && referenceNo === null && Number.isFinite(observedAt) && /現在/u.test(readMaterialString(value.weatherDisplayLabel))) candidates.push({record:value,status:"締切前取得・時刻表示参考",priority:2,fetchedAt});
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
		weather.status === "締切前取得・対象R時点" ? "- 対象Rの公式直前ページを締切前に取得。公式表示と観測時刻は区別する。" : weather.status === "締切前取得・別R参考" ? "- 先行Rの締切前取得気象。対象Rの実測とは扱わない。" : weather.status === "締切前取得・時刻表示参考" ? "- 公式の現在時刻表示を締切前に取得した参考気象。対象Rの実測とは扱わない。" : "- 締切前の気象を確認できないため数値を出力しない。結果時気象・後続R気象の転用、締切予定時刻・配信時刻による補完は禁止。",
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

const buildOfficialBeforeInfoBlock = (racers: BoatRacerItem[], exhibitions: BoatExhibitionItem[]) => {
	if (!exhibitions.length) return buildMissingBlock();
	const names = buildRacerNameMap(racers);
	return exhibitions.map(row => [
		`- ${getFrameLabel(row.frameNo)} ${resolvePlayerName(row.frameNo,names,row.playerName)}`,
		`展示タイム ${toDisplay(row.exhibitionTime)}`,
		`チルト ${toDisplay(row.tilt)}`,
		`展示進入 ${toDisplay(row.course)}`,
		`展示ST ${toDisplay(row.startTiming)}`,
		`部品交換 ${toDisplay(row.partsExchange)}`,
	].join(" ")).join("\n");
};

const buildVenueStartExhibitionBlock = (racers: BoatRacerItem[], exhibitions: BoatExhibitionItem[], compact = false) => {
	const names = buildRacerNameMap(racers);
	const rows = exhibitions.filter(row => row.startTiming || row.course)
		.sort((a,b) => Number(a.course || 99)-Number(b.course || 99) || a.frameNo-b.frameNo);
	const confirmed = rows.length === 6 && new Set(rows.map(row => row.course).filter(Boolean)).size === 6;
	const formation = confirmed ? rows.map(row=>row.frameNo).join("-") : "未確定";
	const details = rows.map(row => {
		const racer = racers.find(item=>Number(item.frameNo)===row.frameNo);
		return [
			`- ${getCourseLabel(row.course)} ${getFrameLabel(row.frameNo)} ${resolvePlayerName(row.frameNo,names,row.playerName)}`,
			`展示ST ${toDisplay(row.startTiming)}`,
			`展示進入 ${toDisplay(row.course)}`,
			`平均ST（出走表） ${toDisplay(racer?.averageStart)}`,
			row.startTimingSource ? `ST source: ${row.startTimingSource}` : "",
			row.courseSource ? `進入 source: ${row.courseSource}` : "",
		].filter(Boolean).join(" / ");
	});
	return [
		`展示進入並び: ${formation}`,
		`展示ST取得: ${rows.filter(row=>row.startTiming).length}/6艇`,
		`展示進入取得: ${rows.filter(row=>row.course).length}/6艇`,
		...(confirmed ? ["展示進入順で表示（スロー/ダッシュは別の情報。コース番号のみで確定しない）"] : ["展示進入未確定。艇番・進入予想から実測コースを補完しない。"]),
		...(compact ? ["艇別の展示ST・展示進入・取得元・不一致は[F. 展示情報]参照。平均STは[D. 出走表 基本データ]参照。"] : details),
		...(compact ? [] : exhibitions.filter(row=>row.startExhibitionNote).map(row=>`- ${row.frameNo}号艇 確認注意: ${row.startExhibitionNote}`)),
	].join("\n");
};

const buildScoreQuickLookBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null, compact = false) => {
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

			if (compact) {
				const basic = racers.find(racer => Number(racer.frameNo) === frameNo);
				const supplemental = ([["全国勝率", row.winRate, basic?.winRate], ["全国2連率", row.secondRate, basic?.secondRate], ["当地勝率", row.localWinRate, basic?.localWinRate], ["当地2連率", row.localSecondRate, basic?.localSecondRate], ["モーターNo", row.motorNo, basic?.motorNo], ["モーター2連率", row.motorSecondRate, basic?.motorSecondRate]] as const)
					.filter(([,value,base]) => hasPredictionExhibitionValue(value) && readMaterialString(value) !== readMaterialString(base))
					.map(([label,value]) => `${label} ${readMaterialString(value)}（公式追加値・Dと照合）`);
				return [...supplemental,...extras].length ? [`- ${getFrameLabel(frameNo)} ${playerName}`, ...supplemental,...extras].join(" / ") : "";
			}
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
		.filter(Boolean).join("\n") || buildMissingBlock();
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

const buildOriginalExhibitionBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null, exhibitions?: BoatExhibitionItem[]) => {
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

			if (exhibitions) {
				const merged = exhibitions.find(item=>item.frameNo===frameNo);
				const details = [
					...([["展示",row.exhibitionTime,merged?.exhibitionTime],["チルト",row.tilt,merged?.tilt]] as const).filter(([,value,base])=>hasPredictionExhibitionValue(value)&&readMaterialString(value)!==readMaterialString(base)).map(([label,value])=>`${label} ${readMaterialString(value)}（Fと照合）`),
					...([["一周/周回",row.oneLapTime ?? row.lapTime ?? row.oneRoundTime ?? row.halfLapTime],["回り足",row.turnTime ?? row.mawariashi],["直線",row.straightTime]] as const).filter(([label,value])=>hasPredictionExhibitionValue(value)&&!String(merged?.memo??"").split(" / ").includes(`${label} ${readMaterialString(value)}`)).map(([label,value])=>`${label} ${readMaterialString(value)}`),
					...extras.filter(value=>!value.startsWith("評価 ") || readMaterialString(row.exhibitionEvaluation)!==merged?.evaluation),
				].filter(Boolean);
				return details.length ? [`- ${getFrameLabel(frameNo)} ${playerName}`,...details].join(" / ") : "";
			}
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
		.filter(Boolean).join("\n") || buildMissingBlock();
};

const buildMotorSummaryBlock = (racers: BoatRacerItem[], raceExtra?: BoatVenueExtraRace | null, compact = false) => {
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

			if (compact) {
				const basic = racers.find(racer => Number(racer.frameNo) === frameNo);
				const details = [
					hasPredictionExhibitionValue(row.motorNo) && readMaterialString(row.motorNo) !== readMaterialString(basic?.motorNo) ? `モーターNo ${readMaterialString(row.motorNo)}（Dと照合）` : "",
					hasPredictionExhibitionValue(motorRate) && motorRate !== readMaterialString(basic?.motorSecondRate) ? `2連率/機力指標 ${motorRate}（Dと照合）` : "",
					hasPredictionExhibitionValue(evaluation) ? `評価 ${evaluation}` : "",
					...new Set(memoParts.filter(value => value !== readMaterialString(basic?.comment))),
				].filter(Boolean);
				return details.length ? [`- ${getFrameLabel(frameNo)} ${playerName}`,...details].join(" / ") : "";
			}
			return [
				`- ${getFrameLabel(frameNo)} ${playerName}`,
				`モーターNo ${toDisplay(readMaterialString(row.motorNo), "-")}`,
				`2連率 ${toDisplay(motorRate, "-")}`,
				`評価 ${toDisplay(evaluation, "-")}`,
				`メモ ${toDisplay(memoParts.join(" / "), "-")}`,
			].join(" / ");
		})
		.filter(Boolean).join("\n") || buildMissingBlock();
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
	 todaNationalRecent3:"戸田全国直近3節", todaLocalRecent3:"戸田当地直近3節", hamanakoNationalRecent3:"浜名湖全国直近3節", hamanakoLocalRecent3:"浜名湖当地直近3節", todaFramePast10:"戸田枠別過去10走", hamanakoFramePast10:"浜名湖枠別過去10走", tokuyamaFramePast10:"徳山枠別過去10走", ashiyaFrameLast10:"芦屋枠別過去10走", ashiyaCourseResults:"芦屋コース別成績", tokonameCourseResults:"常滑コース別成績", fukuokaNationalRecent3:"福岡全国直近3節", fukuokaLocalRecent3:"福岡当地直近3節", fukuokaCourseStats:"福岡コース別成績",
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
	"todaNationalRecent3", "todaLocalRecent3", "hamanakoNationalRecent3", "hamanakoLocalRecent3",
	"tsuNationalRecent3",
	"tsuLocalRecent3",
	"wakamatsuNationalRecent3",
	"wakamatsuLocalRecent3",
	"fukuokaNationalRecent3", "fukuokaLocalRecent3",
	"omuraPreviousDayResults",
	"karatsuNationalRecent5",
	"miyajimaNationalRecent3",
	"miyajimaLocalRecent3",
	"amagasakiNationalRecent3",
	"amagasakiLocalRecent3",
];

const frameCourseExtraKeys = [
	"todaFramePast10", "hamanakoFramePast10", "tokuyamaFramePast10", "ashiyaFrameLast10", "ashiyaCourseResults", "tokonameCourseResults",
	"biwakoFramePast10",
	"biwakoRacerCourseStats",
	"tsuFramePast10",
	"wakamatsuCourseStats",
	"wakamatsuFramePast10",
	"mikuniCourseResults",
	"fukuokaFramePast10", "fukuokaCourseStats",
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

// Q-1-D: serialize only explicitly named historical fields, not arbitrary nested objects.
const structuredHistoryKey = (key: string) => /(?:NationalRecent[35]|LocalRecent3|FramePast10|FrameLast10|FrameStats|CourseStats|CourseResults)$/u.test(key)
	&& !["shimonosekiRacerCourseStats","edogawaRacerCourseStats","gamagoriCourseStats","mikuniCourseResults"].includes(key);
const historyFinish = (value: unknown) => {
	const t=readMaterialString(value).normalize("NFKC");
	return /^[1-6FL欠転妨落失不返中沈責選棄事故\s・/\[\]-]+$/u.test(t) ? t : "";
};
const historyMetric = (value: unknown) => {
	const t=readMaterialString(value).normalize("NFKC");
	return /^(?:[FL])?(?:\d+(?:\.\d+)?|\.\d+)%?$/u.test(t) ? t : "";
};
const historyText = (value: unknown) => readMaterialString(value).replace(/[\r\n]/g," ").slice(0,80);
const pastHistoryEnd = (value: unknown, targetDate: string) => {
	const raw=readMaterialString(value).normalize("NFKC");
	const m=raw.match(/^(\d{2}|\d{4})[/-](\d{1,2})[/-](\d{1,2})\s*[～〜~－–-]\s*(\d{2}|\d{4})[/-](\d{1,2})[/-](\d{1,2})$/u);
	if(!m)return false;
	const iso=(y:string,month:string,day:string)=>{
		const full=y.length===2?"20"+y:y;
		const stamp=full+"-"+month.padStart(2,"0")+"-"+day.padStart(2,"0");
		const epoch=Date.parse(stamp+"T00:00:00Z");
		return Number.isFinite(epoch)&&new Date(epoch).toISOString().slice(0,10)===stamp?stamp:"";
	};
	const start=iso(m[1],m[2],m[3]), end=iso(m[4],m[5],m[6]);
	return !!start&&!!end&&start<=end&&end<targetDate;
};
const historyIdentityMatches = (row:MaterialRecord,racer:BoatRacerItem) => {
	const id=readMaterialString(row.registrationNo??row.registerNo);
	if(id)return /^\d{4}$/u.test(id)&&id===readMaterialString(racer.registrationNo);
	return false; // A name or frame alone cannot establish racer identity.
};
const historyEvidenceValid = (row:MaterialRecord,key:string,venue:BoatTodayVenueItem,race:BoatRaceItem) => {
	const ev=readFirstRecord(row.historyEvidence);
	const date=venue.date, deadline=Date.parse(date+"T"+race.deadlineTime+":00+09:00");
	const expectedVenue = key.startsWith("fukuoka") ? "22" : key.startsWith("wakamatsu") ? "20" : key.startsWith("hamanako") ? "06" : key==="tokuyamaFramePast10" ? "18" : key==="todaFramePast10" ? "02" : "";
	if(!expectedVenue||String(venue.venueCode??"").padStart(2,"0")!==expectedVenue)return false;
	const fetched=Date.parse(readMaterialString(ev?.fetchedAt));
	if(!ev||!Number.isFinite(deadline)||!Number.isFinite(fetched)||fetched>=deadline||fetched<Date.parse(date+"T00:00:00+09:00")||
		readMaterialString(ev.date)!==date.replace(/-/g,"")||Number(ev.raceNo)!==Number(race.raceNo))return false;
	try{
		const u=new URL(readMaterialString(ev.sourceUrl));
		if(key==="fukuokaNationalRecent3"||key==="fukuokaCourseStats") {
			const id=readMaterialString(row.registerNo??row.registrationNo), path=key==="fukuokaNationalRecent3"?"back3":"course";
			return row.source==="boatrace.jp"&&ev.scope==="common-racer-national"&&ev.registrationNo===id&&/^\d{4}$/u.test(id)&&u.origin==="https://www.boatrace.jp"&&u.pathname==="/owpc/pc/data/racersearch/"+path&&u.searchParams.getAll("toban").length===1&&u.searchParams.get("toban")===id;
		}
		if(key==="todaFramePast10")return row.source==="boatrace-toda.jp"&&u.origin==="https://www.boatrace-toda.jp"&&u.pathname==="/xml/kaisai/"+date.replace(/-/g,"")+"/race_table_10race_"+String(race.raceNo).padStart(2,"0")+".xml";
		const extraKinds:Record<string,string>={hamanakoNationalRecent3:"2",hamanakoLocalRecent3:"3",hamanakoFramePast10:"4"};
		const targetMatches=u.searchParams.get("if")==="1"&&u.searchParams.get("day")===date.replace(/-/g,"")&&Number(u.searchParams.get("race"))===Number(race.raceNo);
		if(Object.prototype.hasOwnProperty.call(extraKinds,key))return row.source==="boatrace-hamanako.jp"&&u.origin==="https://www.boatrace-hamanako.jp"&&u.pathname==="/modules/yosou/group-syussou.php"&&u.searchParams.get("kind")===extraKinds[key]&&targetMatches;
		if(key==="tokuyamaFramePast10")return row.source==="boatrace-tokuyama.jp"&&u.origin==="https://www.boatrace-tokuyama.jp"&&u.pathname==="/modules/yosou/waku10.php"&&targetMatches;
		const kind:Record<string,string>={wakamatsuCourseStats:"2",wakamatsuNationalRecent3:"3",wakamatsuLocalRecent3:"4",wakamatsuFramePast10:"5"};
		const pathOk=key==="fukuokaFramePast10"?u.origin==="https://www.boatrace-fukuoka.com"&&u.pathname==="/modules/yosou/waku10.php":
			u.origin==="https://www.wmb.jp"&&u.pathname==="/modules/yosou/group-syussou.php"&&!!kind[key]&&u.searchParams.get("kind")===kind[key];
		return pathOk&&u.searchParams.get("day")===date.replace(/-/g,"")&&Number(u.searchParams.get("race"))===Number(race.raceNo);
	}catch{return false;}
};
const buildStructuredHistoryLines=(key:string,rows:MaterialRecord[],racers:BoatRacerItem[],venue:BoatTodayVenueItem,race:BoatRaceItem,savedRows:MaterialRecord[])=>{
	const lines:string[]=[];
	for(const racer of racers){
		const frame=Number(racer.frameNo);
		const mine=rows.filter(row=>readMaterialNumber(row.frameNo??row.frame??row.lane)===frame&&historyIdentityMatches(row,racer));
		const saved=savedRows.filter(row=>readMaterialNumber(row.frameNo??row.frame??row.lane)===frame&&historyIdentityMatches(row,racer)&&historyEvidenceValid(row,key,venue,race));
		const pre=mine.filter(row=>historyEvidenceValid(row,key,venue,race));
		const selected=pre.length?pre:saved.length?saved:mine;
		const head= "- "+frame+"号艇 "+racer.name+"（登録 "+toDisplay(racer.registrationNo)+"）";
		if(!selected.length){lines.push(head+": 未取得／選手同定未確認");continue;}
		const evidence=readFirstRecord(selected[0].historyEvidence);
		const source=readMaterialString(selected[0].source);
		const domains:Record<string,string>={wakamatsu:"wmb.jp",fukuoka:"boatrace-fukuoka.com",toda:"boatrace-toda.jp",hamanako:"boatrace-hamanako.jp",tsu:"boatrace-tsu.com",biwako:"boatrace-biwako.jp",kojima:"kojimaboat.jp",ashiya:"boatrace-ashiya.com",tokuyama:"boatrace-tokuyama.jp",tokoname:"boatrace-tokoname.jp",tamagawa:"boatrace-tamagawa.com",omura:"omurakyotei.jp",karatsu:"boatrace-karatsu.jp",miyajima:"boatrace-miyajima.com",amagasaki:"boatrace-amagasaki.jp"};
		const commonNational=(key==="fukuokaNationalRecent3"||key==="fukuokaCourseStats")&&source==="boatrace.jp";
		const expectedDomain=commonNational?"boatrace.jp":Object.entries(domains).find(([prefix])=>key.startsWith(prefix))?.[1];
		if(!source||!expectedDomain||source!==expectedDomain||selected.some(row=>readMaterialString(row.source)!==source)){lines.push(head+": 出典未確認・予想利用保留");continue;}
		const verified=selected.every(row=>historyEvidenceValid(row,key,venue,race));
		const observed=readMaterialString(evidence?.fetchedAt);
		if(commonNational&&!verified){lines.push(head+": 共通公式の締切前証跡未確認・予想利用保留");continue;}
		const stamp=verified?(commonNational?"共通公式・全国成績"+(key==="fukuokaCourseStats"?"（集計期間未確認）":"")+" / ":"")+"締切前取得 "+observed+" / "+readMaterialString(evidence?.sourceUrl):
			"source "+source+" / 取得日時 "+toDisplay(observed)+"（締切前証跡未確認・対象日前履歴のみ参考）";
		if(/Recent[35]$/u.test(key)){
			const history=selected.flatMap(row=>readExtraValueRows(row.histories??row.recentSeries));
			const count=key.endsWith("5")?5:3;
			lines.push(head+" / "+stamp);
			for(let i=0;i<count;i++){
				const h=history[i], range=readMaterialString(h?.dateRange??h?.startDate), result=historyFinish(h?.results??h?.result);
				if(!h||!pastHistoryEnd(range,venue.date)||!result){lines.push("  "+(i+1)+"節前: 未取得／対象日前期間未確認・保留");continue;}
				lines.push("  "+(i+1)+"節前: "+toDisplay(historyText(h.venueName??h.venue))+" / "+toDisplay(historyText(h.grade))+" / "+range+" / 着順 "+result);
			}
			continue;
		}
		// Undated frame/course aggregates must never be promoted merely because rows exist.
		if(!verified){lines.push(head+": 取得元 "+source+" / 取得日時 "+toDisplay(observed)+" / 締切前証跡未確認・予想利用保留");continue;}
		lines.push(head+" / "+stamp);
		if(/Frame(?:Past10|Last10|Stats)$/u.test(key)){
			const row=selected[0];
			const array=(v:unknown)=>Array.isArray(v)?v:[];
			const courses=array(row.courseHistory),finishes=array(row.finishHistory),starts=array(row.startTimingHistory);
			lines.push("  過去10走（公式掲載順）: "+Array.from({length:10},(_,i)=>"["+String(i+1)+"] 進入 "+toDisplay(/^[1-6]$/u.test(readMaterialString(courses[i]))?readMaterialString(courses[i]):"")+" / ST "+toDisplay(historyMetric(starts[i]))+" / 着 "+toDisplay(historyFinish(finishes[i]))).join(" ; "));
			lines.push("  枠別勝率 "+toDisplay(historyMetric(row.frameWinRate))+" / 枠別平均ST "+toDisplay(historyMetric(row.frameAverageStart))+" / 平均S順 "+toDisplay(historyMetric(row.frameStartOrder)));
		}else{
			const courses=selected.flatMap(row=>Array.isArray(row.courseRows)?readExtraValueRows(row.courseRows):[row]);
			for(let c=1;c<=6;c++){
				const hits=courses.filter(row=>readMaterialNumber(row.courseNo??row.course)===c);
				if(hits.length!==1){lines.push("  "+c+"コース: 未取得／重複");continue;}
				const row=hits[0];
				const pairs:[string,unknown][]=[["進入回数",row.entryCount],["進入率",row.entryRate],["3連対率",row.thirdPlaceRateTotal],["平均ST",row.averageStart??row.averageStartTiming],["平均S順",row.averageStartOrder],["1着回数",row.firstCount],["2着回数",row.secondCount],["3着回数",row.thirdCount],["1着率",row.firstRate],["2着率",row.secondRate],["3着率",row.thirdRate],["4着率",row.fourthRate],["5着率",row.fifthRate],["6着率",row.sixthRate]];
				lines.push("  "+c+"コース: "+(pairs.map(([label,value])=>historyMetric(value)?label+" "+historyMetric(value):"").filter(Boolean).join(" / ")||"詳細未取得"));
			}
		}
	}
	return lines;
};

const buildExtraCollectionBlock = (
	racers: BoatRacerItem[],
	venueExtra: BoatVenueExtraVenue | null | undefined,
	raceExtra: BoatVenueExtraRace | null | undefined,
	keys: string[],
	context?: {venue:BoatTodayVenueItem;race:BoatRaceItem},
) => {
	const racerNameMap = buildRacerNameMap(racers);
	const lines: string[] = [];

	for (const key of keys) {
		const raceRows = readExtraValueRows((raceExtra as MaterialRecord | null | undefined)?.[key]);
		const venueRows = readExtraValueRows((venueExtra as MaterialRecord | null | undefined)?.[key]);
		const rows = raceRows.length > 0 ? raceRows : venueRows;

		if (context && structuredHistoryKey(key)) {
			const saved=readExtraValueRows(readFirstRecord((raceExtra as MaterialRecord|undefined)?.predictionHistorySnapshots)?.[key]);
			const explicitFukuokaMissing=context.venue.venueName==="福岡"&&key.startsWith("fukuoka")&&["fukuokaNationalRecent3","fukuokaLocalRecent3","fukuokaCourseStats"].includes(key);
			if(rows.length||saved.length||explicitFukuokaMissing){
				lines.push("■ "+(extraKeyLabels[key]??key));
				if(!rows.length&&!saved.length){lines.push(key==="fukuokaLocalRecent3"?"- 未取得（当地専用取得経路未確認）":"- 未取得（共通公式補完の取得／締切前証跡未確認）");continue;}
				lines.push(...buildStructuredHistoryLines(key,raceRows,racers,context.venue,context.race,saved));
			}
			continue;
		}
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
	venue:BoatTodayVenueItem,
	race:BoatRaceItem,
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
) => buildExtraCollectionBlock(racers, venueExtra, raceExtra, recentPerformanceExtraKeys, {venue,race});

const buildFrameCourseTrendBlock = (
	racers: BoatRacerItem[],
	venue:BoatTodayVenueItem,
	race:BoatRaceItem,
	venueExtra?: BoatVenueExtraVenue | null,
	raceExtra?: BoatVenueExtraRace | null,
) => buildExtraCollectionBlock(racers, venueExtra, raceExtra, frameCourseExtraKeys, {venue,race});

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
	`- 部品交換: ${toDisplay(item.partsExchange)}`,
	`- 展示ST: ${toDisplay(item.startTiming)}`,
	`- 進入: ${toDisplay(item.course)}`,
	`- 展示ST source: ${toDisplay(item.startTimingSource)}`,
	`- 展示進入 source: ${toDisplay(item.courseSource)}`,
	...(item.startExhibitionNote ? [`- 確認注意: ${item.startExhibitionNote}`] : []),
	`- 評価: ${evaluationMap[item.evaluation ?? "unknown"] ?? "未評価"}`,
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

export const normalizeBoatExhibitionST = (value: unknown): string => {
	const text = readMaterialString(value).normalize("NFKC").replace(/\s+/gu,"").toUpperCase();
	const match = text.match(/^([FL]?)(?:0)?\.(\d{2})$/u);
	return match ? match[1] + "." + match[2] : "";
};
const normalizeExhibitionCourse = (value: unknown): string => {
	const text = readMaterialString(value).normalize("NFKC");
	const match = text.match(/^([1-6])(?:コース)?$/u);
	return match ? match[1] : "";
};
const explicitExhibitionFrame = (row: MaterialRecord): number | null => {
	const value = readMaterialString(row.frameNo ?? row.frame ?? row.boatNumber ?? row.lane).normalize("NFKC");
	return /^[1-6]$/u.test(value) ? Number(value) : null;
};
type ExhibitionCandidate = { row: MaterialRecord; source: string; allowStart: boolean; allowST: boolean };
const startKeys = ["startTiming","stDisplay","st","officialStart"];
const courseKeys = ["course","courseNo","entryCourse","approachCourse"];
const uniqueField = (row: MaterialRecord, keys: string[], normalize: (value: unknown) => string): string => {
	const values = [...new Set(keys.map(key => normalize(row[key])).filter(Boolean))];
	return values.length === 1 ? values[0] : "";
};
const verifiedStartRows = (input: unknown) => {
	const rows = toMaterialRecordArray(input).map(row => ({
		row, frame: explicitExhibitionFrame(row), st: uniqueField(row,startKeys,normalizeBoatExhibitionST),
		course: Number(uniqueField(row,courseKeys,normalizeExhibitionCourse)),
	}));
	if (rows.length !== 6 || rows.some(r => !r.frame || !r.st || !r.course) ||
		new Set(rows.map(r=>r.frame)).size !== 6 || new Set(rows.map(r=>r.course)).size !== 6) return null;
	return rows.sort((a,b)=>Number(a.frame)-Number(b.frame));
};
// Only a complete common official beforeinfo graphic with explicit identities and provenance
// may disambiguate the specific legacy course-index and unsigned Toda representations.
const canonicalOfficialStart = (race: BoatRaceItem, record: MaterialRecord) => {
	const rows = verifiedStartRows(record.startExhibition);
	if (!rows) return null;
	const url = readMaterialString(rows[0].row.sourceUrl);
	const fetchedAt = readMaterialString(rows[0].row.fetchedAt);
	if (!/^https:\/\/www\.boatrace\.jp\/owpc\/pc\/race\/beforeinfo\?/u.test(url) ||
		!new RegExp("(?:[?&])rno="+Number(race.raceNo)+"(?:&|$)","u").test(url) ||
		!/[?&]jcd=\d{2}(?:&|$)/u.test(url) || !/[?&]hd=\d{8}(?:&|$)/u.test(url) ||
		!Number.isFinite(Date.parse(fetchedAt))) return null;
	if (!rows.every(({row}) => readMaterialString(row.source)==="official:owpc-html+beforeinfo" &&
		readMaterialString(row.sourceUrl)===url && readMaterialString(row.fetchedAt)===fetchedAt &&
		Number(row.frameNo)>=1 && Number(row.frameNo)<=6 && readMaterialString(row.startExhibitionKind)!=="forecast" &&
		readMaterialString(row.startExhibitionKind)!=="result")) return null;
	return rows;
};
const legacyStartPattern = (input: unknown, label: string, canonical: ReturnType<typeof canonicalOfficialStart>): string => {
	if (!canonical || !/^(公式追加|会場)/u.test(label)) return "";
	const rows = verifiedStartRows(input);
	if (!rows || rows.some(({row}) => ["forecast","result"].includes(readMaterialString(row.startExhibitionKind)))) return "";
	const sources = rows.map(({row})=>readMaterialString(row.source));
	if (rows.every((r,i)=>r.st===canonical[i].st && r.course===canonical[i].course)) return "";
	// Toda XML may omit the F sign. Do not infer a sign from an unsigned number:
	// accept the signed official graphic only when all six magnitudes and courses agree.
	if (sources.every(s=>s==="boatrace-toda.jp") && rows.every((r,i)=>
		r.course===canonical[i].course && (r.st===canonical[i].st ||
			(r.st.startsWith(".") && /^[FL]/u.test(canonical[i].st) && r.st===canonical[i].st.slice(1))))) {
		return "戸田追加STのF/L符号欠落パターン・公式共通実測を採用";
	}
	// Old derived rows could use course position as frame and frame as course.
	// Require both the exact inverse permutation and the exact signed six-ST sequence.
	const isKnownDerived = sources.every(s=>/^boatrace\.jp(?:\+[a-z0-9.-]+)?$/u.test(s) ||
		(label==="公式追加直前情報" && ["boatrace-hamanako.jp","boatrace-tsu.com","boatrace-biwako.jp"].includes(s)));
	const courseOrder = [...canonical].sort((a,b)=>a.course-b.course);
	if (isKnownDerived && rows.every((r,i)=>r.course===courseOrder[i].frame && r.st===courseOrder[i].st)) {
		return "追加素材の艇番・コース逆対応パターン・公式共通実測を採用";
	}
	return "";
};

export const resolvePredictionExhibitions = (
	race: BoatRaceItem,
	raceExtra?: BoatVenueExtraRace | null,
): BoatExhibitionItem[] => {
	const before = readOfficialBeforeInfo(raceExtra ?? undefined);
	const raceRecord = race as MaterialRecord;
	const extra = raceExtra as MaterialRecord | null | undefined;
	const groups: Array<{rows:unknown; label:string; allowStart:boolean}> = [
		{rows:raceRecord.startExhibition,label:"公式共通スタート展示",allowStart:true},
		{rows:raceRecord.exhibitions,label:"公式共通展示",allowStart:true},
		{rows:before?.startExhibition,label:"公式追加スタート展示",allowStart:true},
		{rows:extra?.startExhibition,label:"会場スタート展示",allowStart:true},
		{rows:before?.exhibitionRows,label:"公式追加直前情報",allowStart:true},
		{rows:before?.beforeInfo,label:"公式追加直前情報",allowStart:true},
		{rows:extra?.beforeInfo,label:"会場直前情報",allowStart:true},
		{rows:extra?.originalExhibition,label:"会場独自展示",allowStart:false},
	];
	const byFrame = new Map<number,ExhibitionCandidate[]>();
	const reconciliationNotes = new Map<number,Set<string>>();
	const addNote = (frame: number, note: string) => {
		const notes = reconciliationNotes.get(frame) ?? new Set<string>();
		notes.add(note);
		reconciliationNotes.set(frame,notes);
	};
	const canonical = canonicalOfficialStart(race,raceRecord);
	for (const group of groups) {
		const pattern = legacyStartPattern(group.rows,group.label,canonical);
		for (const row of toMaterialRecordArray(group.rows)) {
		const frame = explicitExhibitionFrame(row);
		if (!frame) continue;
		const source = readMaterialString(row.source) || group.label;
		const kind = readMaterialString(row.startExhibitionKind);
		if (/raceresult|race[-_ ]?result|本番ST|結果/u.test(source) || kind==="result") continue;
		// Older Suminoe snapshots included a forecast as a start-exhibition row.
		const suminoeForecast = Boolean(extra?.officialForecast ?? before?.officialForecast) &&
			(group.label === "会場スタート展示" || group.label === "公式追加スタート展示") &&
			/suminoe|住之江/iu.test(source) && !normalizeBoatExhibitionST(row.startTiming ?? row.stDisplay ?? row.st);
		const forecast = kind==="forecast" || suminoeForecast;
		if (forecast) continue;
		const candidates = byFrame.get(frame) ?? [];
		const unsignedToda = group.allowStart && source==="boatrace-toda.jp" &&
			uniqueField(row,startKeys,normalizeBoatExhibitionST).startsWith(".");
		if (pattern) {
			const common = canonical?.find(r=>r.frame===frame);
			const st = uniqueField(row,startKeys,normalizeBoatExhibitionST);
			const course = uniqueField(row,courseKeys,normalizeExhibitionCourse);
			if (common && (st!==common.st || Number(course)!==common.course)) {
				addNote(frame,pattern+"（追加ST "+st+"・進入 "+course+"）");
			}
		} else if (unsignedToda && !canonical) {
			addNote(frame,"戸田追加STの符号未確認・単独採用不可");
		}
		candidates.push({row,source,allowStart:group.allowStart && !pattern,
			allowST:group.allowStart && !pattern && (!unsignedToda || Boolean(canonical))});
		byFrame.set(frame,candidates);
		}
	}
	const output: BoatExhibitionItem[] = [];
	for (const [frameNo,candidates] of byFrame) {
		const first = (...keys:string[]): string => {
			for (const {row} of candidates) for (const key of keys) {
				const value = readMaterialString(row[key]);
				if (hasPredictionExhibitionValue(value)) return value;
			}
			return "";
		};
		const pickStart = (keys:string[],normalize:(v:unknown)=>string,stField=false) => {
			const values = new Map<string,string>();
			for (const {row,source,allowStart,allowST} of candidates) {
				if (!allowStart || (stField && !allowST)) continue;
				for (const key of keys) {
					const value = normalize(row[key]);
					if (value && !values.has(value)) values.set(value,source);
				}
			}
			const entries = [...values];
			return entries.length===1 ? {value:entries[0][0],source:entries[0][1],conflict:false} :
				{value:"",source:"",conflict:entries.length>1};
		};
		const st = pickStart(startKeys,normalizeBoatExhibitionST,true);
		const course = pickStart(courseKeys,normalizeExhibitionCourse);
		let time = "";
		for (const {row} of candidates) {
			time = [row.exhibitionTime,row.displayTime,row.time].map(readMaterialString).find(isBoatPredictionExhibitionTime) ?? "";
			if (time) break;
		}
		const lap = first("oneLapTime","lapTime","oneRoundTime","halfLapTime");
		const turn = first("turnTime","mawariashi");
		const straight = first("straightTime");
		const notes = [st.conflict?"展示STの取得元間不一致・要確認":"",course.conflict?"展示進入の取得元間不一致・要確認":"",...(reconciliationNotes.get(frameNo) ?? [])].filter(Boolean);
		const item: BoatExhibitionItem = {
			frameNo:frameNo as BoatExhibitionItem["frameNo"],
			playerName:first("playerName","name"),exhibitionTime:time,weight:first("weight"),
			weightAdjustment:first("weightAdjustment","adjustment"),tilt:first("tilt"),partsExchange:first("partsExchange"),
			startTiming:st.value,course:course.value,startTimingSource:st.source,courseSource:course.source,
			startExhibitionNote:notes.join(" / "),
			evaluation:(first("evaluation","exhibitionEvaluation") || "unknown") as BoatExhibitionItem["evaluation"],
			memo:[first("memo"),lap?"一周/周回 "+lap:"",turn?"回り足 "+turn:"",straight?"直線 "+straight:""].filter(Boolean).join(" / "),
		};
		if (hasResolvedPredictionExhibition(item) || notes.length) output.push(item);
	}
	// Two boats cannot share an actual exhibition course. Do not manufacture a permutation.
	const courseCounts = new Map<string,number>();
	for (const row of output) if(row.course) courseCounts.set(row.course,(courseCounts.get(row.course)??0)+1);
	for (const row of output) if(row.course && (courseCounts.get(row.course)??0)>1) {
		row.course="";
		row.courseSource="";
		row.startExhibitionNote=[row.startExhibitionNote,"展示進入コース重複・要確認"].filter(Boolean).join(" / ");
	}
	return output.sort((a,b)=>a.frameNo-b.frameNo);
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

const trifectaKeyValid = (key: string) => /^[1-6]-[1-6]-[1-6]$/u.test(key) && new Set(key.split("-")).size === 3;
const strictOddsValue = (row: MaterialRecord) => {
	const raw = readMaterialString(row.odds).replace(/,/g,"");
	return /^\d+(?:\.\d+)?$/u.test(raw) && Number.isFinite(Number(raw)) && Number(raw) >= 1;
};
const preOddsEvidenceValid = (evidence: MaterialRecord | null, race: BoatRaceItem, venue: BoatTodayVenueItem, ticket: "odds3t" | "odds2tf") => {
	if (!evidence || evidence.timeKind !== "pre-cutoff" || evidence.closing || evidence.updatedAtKind !== "official-display") return false;
	const date = readMaterialString(venue.date);
	const venueCode = readMaterialString(venue.venueCode).padStart(2,"0");
	const deadline = Date.parse(date+"T"+readMaterialString(race.deadlineTime)+":00+09:00");
	const update = Date.parse(readMaterialString(evidence.updatedAt));
	const fetched = Date.parse(readMaterialString(evidence.fetchedAt));
	if (![deadline, update, fetched].every(Number.isFinite) || update > fetched || fetched >= deadline ||
		Date.parse(readMaterialString(evidence.deadlineAt)) !== deadline) return false;
	try {
		const u = new URL(readMaterialString(evidence.sourceUrl));
		return u.origin === "https://www.boatrace.jp" && u.pathname === "/owpc/pc/race/"+ticket &&
			u.searchParams.get("hd") === date.replace(/-/g,"") && u.searchParams.get("jcd") === venueCode &&
			Number(u.searchParams.get("rno")) === Number(race.raceNo);
	} catch { return false; }
};
const buildOddsBlock = (race: BoatRaceItem, venue: BoatTodayVenueItem, raceExtra?: BoatVenueExtraRace | null, compact = false) => {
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

	const latestRaw = readOddsRows("trifectaAll", "3連単");
	const latestEvidence = readFirstRecord(oddsRecord?.trifectaEvidence);
	const saved = readFirstRecord(oddsRecord?.preCutoffTrifecta);
	const savedRaw = toMaterialRecordArray(saved?.rows);
	const savedEvidence = readFirstRecord(saved?.evidence);
	const quality = (rows: MaterialRecord[]) => {
		const keys = rows.map(row => readMaterialString(row.combination));
		const validKeys = keys.filter(trifectaKeyValid);
		const duplicate = validKeys.length - new Set(validKeys).size;
		const invalidCombination = keys.length - validKeys.length;
		const numeric = rows.filter(row => trifectaKeyValid(readMaterialString(row.combination)) && strictOddsValue(row)).length;
		const unavailable = rows.filter(row => /^(?:欠場|返還|発売なし|発売前|未発売|[-－―]+)$/u.test(readMaterialString(row.odds))).length;
		const invalidValue = rows.filter(row => !strictOddsValue(row) && !/^(?:欠場|返還|発売なし|発売前|未発売|[-－―]+)$/u.test(readMaterialString(row.odds))).length;
		return { duplicate, invalidCombination, numeric, unavailable, invalidValue, complete: rows.length === 120 && numeric === 120 && !duplicate && !invalidCombination && !invalidValue };
	};
	const latestQuality = quality(latestRaw);
	const latestUsable = latestQuality.complete && preOddsEvidenceValid(latestEvidence,race,venue,"odds3t");
	const savedUsable = quality(savedRaw).complete && preOddsEvidenceValid(savedEvidence,race,venue,"odds3t");
	const useSaved = !latestUsable && savedUsable;
	const selectedRaw = useSaved ? savedRaw : latestRaw;
	const evidence = useSaved ? savedEvidence : latestEvidence;
	const usable = latestUsable || savedUsable;
	const q = quality(selectedRaw);
	const trifectaAll = getValidOddsRows(selectedRaw.filter(row => trifectaKeyValid(readMaterialString(row.combination)) && strictOddsValue(row)));
	const exactaAll = getValidOddsRows(readOddsRows("exactaAll", "2連単"));
	const quinellaAll = getValidOddsRows(readOddsRows("quinellaAll", "2連複"));

	const trifectaTopSource = useSaved ? [] : readOddsRows("trifectaTop", "3連単");
	const exactaTopSource = readOddsRows("exactaTop", "2連単");
	const quinellaTopSource = readOddsRows("quinellaTop", "2連複");

	const updatedAt = readMaterialString(evidence?.updatedAt) || readMaterialString(oddsRecord?.updatedAt);
	const full = trifectaAll;
	const fullKeys = new Set(full.map(row => readMaterialString(row.combination)));
	const topOnly = getValidOddsRows(trifectaTopSource.filter(row => trifectaKeyValid(readMaterialString(row.combination)) && strictOddsValue(row)))
		.filter(row => !fullKeys.has(readMaterialString(row.combination)));
	const total = full.length + topOnly.length;
	const timeKind = readMaterialString(evidence?.timeKind);
	const legacyCutoff = Date.parse(readMaterialString(venue.date)+"T"+readMaterialString(race.deadlineTime)+":00+09:00");
	const legacyAt = Date.parse(updatedAt);
	const cutoffLabel = timeKind === "cutoff" || timeKind === "cutoff-or-later" ? "締切時・締切後" :
		!evidence && Number.isFinite(legacyCutoff) && Number.isFinite(legacyAt) && legacyAt >= legacyCutoff ? "締切時・締切後の可能性（証跡なし）" :
		timeKind === "pre-cutoff" && preOddsEvidenceValid(evidence,race,venue,"odds3t") ? "締切前" : "未確認";
	const lines = [
		"券種: 3連単",
		"公式オッズ更新時刻: "+toDisplay(updatedAt),
		"更新時刻の根拠: "+toDisplay(readMaterialString(evidence?.updatedAtKind)),
		"公式オッズsource: "+toDisplay(readMaterialString(evidence?.source)),
		"source URL: "+toDisplay(readMaterialString(evidence?.sourceUrl)),
		"取得日時JST: "+toDisplay(readMaterialString(evidence?.fetchedAt)),
		"公式表示: "+toDisplay(readMaterialString(evidence?.displayLabel)),
		"時点区分: "+cutoffLabel+(useSaved ? "（保全済み締切前スナップショット）" : ""),
		"取得状況: 3連単 "+total+"/120件（全オッズ由来 "+full.length+"件）",
		"重複組番: "+q.duplicate+"件 / 不正組番: "+q.invalidCombination+"件 / 不正値: "+q.invalidValue+"件 / 欠場等・非数値: "+q.unavailable+"件",
		"予想利用可否: "+(usable ? "利用可（出典・締切前時点・組番形式検証済み。公式原値との別途照合が必要）" : "保留（出典・時点または完全性不足。数値は予想入力禁止）"),
		"取得時点・欠場・異常値・重複を確認し、確定払戻や結果側オッズは使用しない。",
	];
	if (usable) lines.push(...formatTrifectaAllOddsRows(full));
	else lines.push("■ 3連単 全オッズ", "- 予想利用保留のため数値を出力しません。");
	if (topOnly.length) lines.push("■ 3連単 補足取得分（全オッズに未掲載）", "- 予想利用保留");
	if (!compact) {
		const twoEvidence = readFirstRecord(oddsRecord?.twoTicketEvidence);
		if (preOddsEvidenceValid(twoEvidence,race,venue,"odds2tf")) {
			lines.push(...formatFullOddsRows("■ 2連単 全オッズ",exactaAll),...formatFullOddsRows("■ 2連複 全オッズ",quinellaAll));
		}
	}
	return lines.join("\n");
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
	/** Compact official-material copy; full presentation remains available explicitly. */
	compact?: boolean;
}): string {
	const { venue, race, venueExtra, raceExtra, venueFeatureNote, venueFeatureInsights = [], includeVenueContext = true, compact = !includeVenueContext } = params;
	const racers = toMaterialArray<BoatRacerItem>((race as { racers?: unknown }).racers);
	const registrationPeriods = buildBoatRegistrationPeriodMap(venueExtra,raceExtra);
	const exhibitions = resolvePredictionExhibitions(race, raceExtra);
	const exhibitionAvailability = getBoatPredictionExhibitionAvailability({ race, raceExtra });
	const hasCompletePredictionExhibition = exhibitionAvailability.status === "complete";
	const venueStartExhibitionMaterial = buildVenueStartExhibitionBlock(racers, exhibitions, compact);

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
		...(compact ? [] : [[
			"[E. モーター / ボート評価]",
			racers.length > 0
				? racers
						.map(
							(racer) =>
								`- ${racer.frameNo}号艇 モーター${toDisplay(racer.motorNo)} (${toDisplay(racer.motorSecondRate)}) / ボート${toDisplay(racer.boatMotorNo)} (${toDisplay(racer.boatSecondRate)})`,
						)
						.join("\n")
				: "モーター / ボート評価サンプルなし",
		].join("\n")]),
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
			venueStartExhibitionMaterial,
		].join("\n"),
		[
			"[H. 04 Odds Board / 🎯 公式オッズ確認]",
			buildOddsBlock(race, venue, raceExtra, compact),
		].join("\n"),
		...(compact ? [[
			"[I. 予想時点チェック]",
			`素材モード: ${hasCompletePredictionExhibition ? "展示反映済み" : exhibitionAvailability.label}`,
			"展示状態と予想作成時点は別。未取得・不一致は補完しない。",
			"対象Rの結果・本番ST・確定払戻・結果時気象・未来情報は使用禁止。今節集計等は締切前の時点証拠がないため出力対象外。過去成績・機力・コメントも対象R締切前に利用可能だったことを確認する。",
		].join("\n")] : [[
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
].join("\n")]),
		...(compact ? [] : [[
			"[K. 公式直前情報]",
			buildOfficialBeforeInfoBlock(racers, exhibitions),
		].join("\n"),
		[
			"[L. スタート展示]",
			venueStartExhibitionMaterial,
		].join("\n")]),
		[
			"[M. 成績・勝率]",
			[
				buildScoreQuickLookBlock(racers, raceExtra, compact),
				buildVenueRecordDetailsBlock(racers, raceExtra),
			].filter((block) => block !== buildMissingBlock()).join("\n\n") || buildMissingBlock(),
		].join("\n"),
		[
			"[N. 会場独自展示]",
			buildOriginalExhibitionBlock(racers, raceExtra, compact ? exhibitions : undefined),
		].join("\n"),
		[
			"[O. モーター]",
			buildMotorSummaryBlock(racers, raceExtra, compact),
		].join("\n"),
		[
			"[P. 水面・コメント]",
			buildWaterAndCommentsBlock(racers, venueExtra, raceExtra),
		].join("\n"),
		[
			"[Q. 直近成績・節間成績]",
			buildRecentPerformanceBlock(racers, venue, race, venueExtra, raceExtra),
		].join("\n"),
		[
			"[R. 枠別 / コース別傾向]",
			buildFrameCourseTrendBlock(racers, venue, race, venueExtra, raceExtra),
		].join("\n"),
		[
			"[S. 会場別モーター履歴・気配]",
			buildMotorHistoryBlock(racers, venueExtra, raceExtra),
		].join("\n"),
	];

	// Only remove entirely empty optional blocks; required race/entry/exhibition/weather/odds/quality headings stay explicit.
	return (compact ? sections.filter(section => !/^\[[MNOPQRS]\. [^\n]+\]\n- 未取得$/u.test(section)) : sections).join("\n\n");
}
