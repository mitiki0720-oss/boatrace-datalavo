import type { BoatRaceItem, BoatTodayVenueItem, BoatTodayFeed } from "./boatraceTypes";

export type BoatPredictionVenueTimeKind = "morning" | "summer" | "day" | "night" | "midnight" | "unknown";

type SessionSourceRecord = {
	session?: unknown;
	sessionType?: unknown;
	sessionLabel?: unknown;
	source?: unknown;
};

export type BoatPredictionVenueSessionResolution = {
	session: BoatPredictionVenueTimeKind;
	source: "event-title" | "venue-session" | "race-session" | "official-race-index:ordinary-day" | "conflicting-race-session" | "unresolved";
};

const normalizeSessionText = (value: unknown): string =>
	String(value ?? "").normalize("NFKC").replace(/[\s_-]+/g, "").toLowerCase();

export const normalizeBoatPredictionSession = (value: unknown): BoatPredictionVenueTimeKind | null => {
	const normalized = normalizeSessionText(value);
	if (!normalized) return null;
	if (normalized.includes("midnight") || normalized.includes("ミッドナイト")) return "midnight";
	if (normalized.includes("summer") || normalized.includes("サマータイム")) return "summer";
	if (normalized.includes("morning") || normalized.includes("モーニング")) return "morning";
	if (normalized.includes("night") || normalized.includes("ナイター")) return "night";
	if (normalized === "day" || normalized.includes("デイ")) return "day";
	return null;
};

const readExplicitSession = (value: SessionSourceRecord): BoatPredictionVenueTimeKind | null =>
	normalizeBoatPredictionSession(value.session) ??
	normalizeBoatPredictionSession(value.sessionType) ??
	normalizeBoatPredictionSession(value.sessionLabel);

const hasOfficialRaceIndexSource = (value: SessionSourceRecord): boolean =>
	/official:owpc-html/iu.test(String(value.source ?? ""));

export const formatBoatPredictionSessionLabel = (session: BoatPredictionVenueTimeKind | string | undefined): string => {
	const normalized = normalizeBoatPredictionSession(session) ?? "unknown";
	return {
		morning: "モーニング",
		summer: "サマータイム",
		day: "デイ",
		night: "ナイター",
		midnight: "ミッドナイト",
		unknown: "開催区分未取得",
	}[normalized];
};

export const resolveBoatPredictionVenueSession = (
	venue: BoatTodayVenueItem,
	races: BoatRaceItem[],
): BoatPredictionVenueSessionResolution => {
	const titleSession = normalizeBoatPredictionSession(venue.title);
	if (titleSession) return { session: titleSession, source: "event-title" };

	const venueSession = readExplicitSession(venue as SessionSourceRecord);
	if (venueSession) return { session: venueSession, source: "venue-session" };

	const raceSessions = new Set(
		races
			.map((race) => readExplicitSession(race as SessionSourceRecord))
			.filter((session): session is BoatPredictionVenueTimeKind => session !== null),
	);
	if (raceSessions.size === 1) return { session: [...raceSessions][0], source: "race-session" };
	if (raceSessions.size > 1) return { session: "unknown", source: "conflicting-race-session" };

	// The official race index only marks special time bands. A row sourced from
	// that index without a special marker is the official ordinary daytime form.
	if (hasOfficialRaceIndexSource(venue as SessionSourceRecord)) {
		return { session: "day", source: "official-race-index:ordinary-day" };
	}

	return { session: "unknown", source: "unresolved" };
};

export const getBoatPredictionVenueTimeKind = (venue: BoatTodayVenueItem, races: BoatRaceItem[]): BoatPredictionVenueTimeKind =>
	resolveBoatPredictionVenueSession(venue, races).session;

export const getBoatPredictionRangeTimeKind = (
	venueTimeKind: BoatPredictionVenueTimeKind,
	races: BoatRaceItem[],
): BoatPredictionVenueTimeKind => {
	const raceSessions = new Set(
		races
			.map((race) => readExplicitSession(race as SessionSourceRecord))
			.filter((session): session is BoatPredictionVenueTimeKind => session !== null),
	);
	if (raceSessions.size === 1) return [...raceSessions][0];
	if (raceSessions.size > 1) return "unknown";
	return venueTimeKind;
};

export const getBoatPredictionRaceTimeLabel = (
	venueTimeKind: BoatPredictionVenueTimeKind,
	race: BoatRaceItem,
): BoatPredictionVenueTimeKind => {
	return readExplicitSession(race as SessionSourceRecord) ?? venueTimeKind;
};

export const getBoatPredictionRangePurposeLabel = (
	rangeTimeKind: BoatPredictionVenueTimeKind,
	raceRange: "1R〜6R" | "7R〜12R",
): string => {
	const rangeLabel = raceRange === "1R〜6R" ? "前半予想" : "後半予想";
	const prefix = {
		morning: "モーニング",
		summer: "サマータイム",
		day: "デイ",
		night: "ナイター",
		midnight: "ミッドナイト",
		unknown: "開催区分未取得",
	}[rangeTimeKind];

	return `${prefix}/${rangeLabel}`;
};

export const BOAT_PREDICTION_CURRENT_DATABASE_URL =
	"https://docs.google.com/spreadsheets/d/14EKyTzfBDLcWWY4DeCyxl7u7HPD-EqPvk8JW8vJ_h2U/edit";

export const buildBoatPredictionGptCopyRangeInstruction = ({
	date,
	venueName,
	raceNumbers,
}: {
	date: string;
	venueName: string;
	raceNumbers: readonly number[];
}): string => [
	"【競艇予想依頼｜COPY RANGE｜ルール v3.0】",
	`対象日: ${date}／対象会場: ${venueName}／対象R: ${raceNumbers.map((raceNo) => `${raceNo}R`).join("・")}`,
	"情報源「競艇予想プロジェクト｜情報源登録ルール v3.0」を必ず読み、以下の素材と添付を全件確認。現行DBのみ読み取り専用で参照：",
	BOAT_PREDICTION_CURRENT_DATABASE_URL,
	"15 A165:E179→A100:K126の対象会場→09/42（会場・改善）、46/47/51（6選手・登録番号）、52/53（機力・ST）、49/50（品質・時点）、25（10点QA）。会場別累積summary・会場特徴ノート・Venue Official Extras・MY ANALYSIS LOGの原資料も確認。未取得は明記し、旧WebのEX/Monthlyは現行DBの代替にしない。",
	"同日同会場同Rの公式出走・欠場・展示・進入・水面・オッズを照合し、平均ST・選手格・機力・当地・相手関係を総合評価。艇番とコースを分離し、攻め役・内残り・直外追走・最外・道中、穴ABC・危険人気ABC、2/3着接続を検討。展示未取得は事前予想。締切後/結果後は参考/再現と明記し、対象Rの結果・本番ST・確定払戻・結果気象・未来情報は予想入力禁止。",
	"対象Rを順番どおり各1個の独立したtextコードブロックで全件出力。通常Rは01～10の3連単のみ、厚め2／本線3／中穴3／大穴2、重複なし、1点100円の名目検証。既存の出力フォーマット契約に従い全6艇、根拠、source/JST、DATA_QUALITY_NOTEを省略しない。欠落・中止・判定不能Rは保留と明示し、捏造しない。前置き・総括不要。DB書込・結果照合・保存予想改変禁止。",
	"",
	"保留Rは同じヘッダー・date / venue / race・セクション名を残し、purchasePoints: 保留、investmentYen: 未確定、【買い目】は保留理由のみ（買い目行なし）としてください。通常Rの10点書式を保留Rへ適用しないでください。",
].join("\n");

export const buildBoatPredictionGptBettingInstruction = (): string => [
	"【GPTへの賭け方指示】",
	"買い目は3連単10点。",
	"厚め2点、本線3点、中穴3点、大穴2点。",
	"2連単は使わない。",
	"オッズではなく展開を重視。",
	"展示未取得なら事前予想。展示取得後に再確認してください。",
	"1Rごとに分けて、コピーしやすい形式で出力してください。",
].join("\n");

export const buildBoatPredictionGptOutputFormatContract = ({
	date,
	venueName,
	raceNumbers,
}: {
	date: string;
	venueName: string;
	raceNumbers: readonly number[];
}): string => {
	const requiredRaces = raceNumbers.map((raceNo) => `${raceNo}R`).join(", ");
	const racePlaceholder = raceNumbers.length > 0 ? `${raceNumbers[0]}R` : "nR";

	return [
		"【予想出力フォーマット契約 / COPY RANGE】",
		`必須対象R: ${requiredRaces}`,
		"対象Rを順番どおり全部1回ずつ出力し、R抜け・重複・指定外R・省略・「以下同様」を禁止します。",
		"各Rは必ず独立した ```text コードブロックにし、複数Rを1ブロックへまとめないでください。",
		"headerの日付・会場・Rと date / venue / race を必ず一致させてください。",
		"買い目は3連単10点固定、1点100円、厚め2点・本線3点・中穴3点・大穴2点です。2連単は出力しないでください。",
		"買い目行以外の数字を買い目形式で出力しないでください。",
		"section順は 出走表 / 進入想定 / 展示 / 水面 / 展開 / 買い目 / 設計メモ で固定します。",
		"",
		"```text",
		`【${date} ${venueName} ${racePlaceholder}】`,
		`date: ${date}`,
		`venue: ${venueName}`,
		`race: ${racePlaceholder}`,
		"purchasePoints: 10",
		"investmentYen: 1000",
		"",
		"【出走表】",
		"1号艇 ...",
		"2号艇 ...",
		"3号艇 ...",
		"4号艇 ...",
		"5号艇 ...",
		"6号艇 ...",
		"",
		"【進入想定】",
		"123/456",
		"",
		"【展示】",
		"未取得 または source-backedな取得内容",
		"",
		"【水面】",
		"天候:",
		"風向:",
		"風速:",
		"波高:",
		"",
		"【展開】",
		"展開予想本文",
		"",
		"【買い目】",
		"01 | 3連単 | 1-2-3 | 厚め",
		"02 | 3連単 | 1-3-2 | 厚め",
		"03 | 3連単 | 1-2-4 | 本線",
		"04 | 3連単 | 1-4-2 | 本線",
		"05 | 3連単 | 2-1-3 | 本線",
		"06 | 3連単 | 2-3-1 | 中穴",
		"07 | 3連単 | 3-1-2 | 中穴",
		"08 | 3連単 | 3-2-1 | 中穴",
		"09 | 3連単 | 4-1-2 | 大穴",
		"10 | 3連単 | 4-2-1 | 大穴",
		"",
		"【設計メモ】",
		"展開根拠と厚め・本線・中穴・大穴の設計理由",
		"```",
	].join("\n");
};

export const applyBoatPredictionGptCopyTimeLabel = (material: string, timeLabel: BoatPredictionVenueTimeKind): string =>
	material.replace(/^時間帯:.*$/m, `時間帯: ${formatBoatPredictionSessionLabel(timeLabel)}`);


// The copy header reports only the current official-feed provenance, never legacy analysis.
export function buildBoatPredictionGptCopyHeader({
	feed, venue, races, raceRangeLabel, rangePurposeLabel, venueTimeKind, rangeTimeKind, extraGeneratedAt,
}: {
	feed: BoatTodayFeed;
	venue: BoatTodayVenueItem;
	races: BoatRaceItem[];
	raceRangeLabel: string;
	rangePurposeLabel: string;
	venueTimeKind: BoatPredictionVenueTimeKind;
	rangeTimeKind: BoatPredictionVenueTimeKind;
	extraGeneratedAt?: string;
}): string {
	const display = (value: unknown) => String(value ?? "").trim() || "未取得";
	return [
		"GPTへの素材",
		`日付: ${display(venue.date ?? feed.date)}`,
		`会場: ${display(venue.venueName)}`,
		`開催・節: ${display(venue.title)}`,
		`運用日: ${display(feed.date)}`,
		`対象レース範囲: ${raceRangeLabel}（実在: ${races.map((race) => `${race.raceNo}R`).join(" / ") || "未取得"}）`,
		`会場時間帯: ${formatBoatPredictionSessionLabel(venueTimeKind)}`,
		`コピー範囲時間帯: ${formatBoatPredictionSessionLabel(rangeTimeKind)}`,
		`用途: ${rangePurposeLabel}`,
		"このコピー素材のsource:",
		`- source name: ${display(venue.source ?? feed.source)}`,
		`- source acquired at (feed timestamp): ${display(venue.generatedAt ?? feed.generatedAt)}`,
		`- Venue Official Extras generatedAt: ${display(extraGeneratedAt)}`,
		"- 上記は配信データの時点。各Rの締切前取得・公式原本確認を保証するものではありません。",
	].join("\n");
}
