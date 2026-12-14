import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";
import { createCommonHistoryCollector, commonHistoryEvidenceValid } from "./boatCommonRacerHistory.mjs";
import { preserveVenueExtrasFeed, readJsonIfExists } from "./boatExhibitionSnapshotPreservation.mjs";
import { getJstTimestamp as getSharedJstTimestamp, getJstTimestampParts, normalizeTargetDate } from "./boatRaceDate.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
let outputDirectory = path.join(projectRoot, "public", "data", "boatrace");

let todayRaceDetailsPath = path.join(
	outputDirectory,
	"today-race-details.generated.json",
);

let venueExtrasPath = path.join(
	outputDirectory,
	"venue-extras.generated.json",
);

const OMURA_VENUE_NAME = "大村";
const OMURA_SOURCE = "omurakyotei.jp";
const KARATSU_VENUE_NAME = "唐津";
const KARATSU_SOURCE = "boatrace-karatsu.jp";
const KARATSU_TIMERANK_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_timerank";
const KARATSU_NATIONAL_RECENT5_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_zensou";
const KARATSU_RACER_COURSE_STATS_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_racecourse";
const KARATSU_CURRENT_SERIES_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_konsetsu";
const KARATSU_SCORE_RANKING_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_tokutenrank";
const KARATSU_ALL_RACER_COMMENTS_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_racers_comment";
const KARATSU_MARUTOKU_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_marutoku";
const KARATSU_RESULT_LIST_URL = "https://www.boatrace-karatsu.jp/modules/raceinfo/?page=index_resultlist";
const KARATSU_MOTOR_DATA_URL = "https://www.boatrace-karatsu.jp/modules/datafile/";
const KARATSU_BOAT_DATA_URL = "https://www.boatrace-karatsu.jp/modules/datafile/?page=index_boat";
const KARATSU_WATER_SURFACE_URL = "https://www.boatrace-karatsu.jp/modules/datafile/?page=index_suimen";
const MARUGAME_VENUE_NAME = "丸亀";
const MARUGAME_SOURCE = "marugameboat.jp";
const TOKUYAMA_VENUE_NAME = "徳山";
const TOKUYAMA_SOURCE = "boatrace-tokuyama.jp";
const MIKUNI_VENUE_NAME = "三国";
const MIKUNI_SOURCE = "boatrace-mikuni.jp";
const NARUTO_VENUE_NAME = "鳴門";
const NARUTO_SOURCE = "n14.jp";
const TAMAGAWA_VENUE_NAME = "多摩川";
const TAMAGAWA_SOURCE = "boatrace-tamagawa.com";
const TSU_VENUE_NAME = "津";
const TSU_SOURCE = "boatrace-tsu.com";
const TSU_SP_BASE_URL = "https://www.boatrace-tsu.com/sp/index.php";
const TSU_MOTOR_DATA_URL = `${TSU_SP_BASE_URL}?page=datafile-motordata`;
const TSU_BOAT_DATA_URL = `${TSU_SP_BASE_URL}?page=datafile-boat`;
const TSU_WATER_SURFACE_URL = `${TSU_SP_BASE_URL}?page=datafile-suimen`;
const WAKAMATSU_VENUE_NAME = "若松";
const WAKAMATSU_SOURCE = "wmb.jp";
const WAKAMATSU_TIDE_URL = "https://www.wmb.jp/modules/datafile/?page=index_tide_table";
const WAKAMATSU_WATER_SURFACE_URL = "https://www.wmb.jp/modules/datafile/?page=index_suimen";
const TOKONAME_VENUE_NAME = "\u5e38\u6ed1";
const TOKONAME_SOURCE = "boatrace-tokoname.jp";
const TOKONAME_SCORE_RATE_URL = "https://www.boatrace-tokoname.jp/modules/raceinfo/?page=index_tokutenrank";
const TOKONAME_TIMERANK_URL = "https://www.boatrace-tokoname.jp/modules/raceinfo/?page=index_timerank";
const TOKONAME_COURSE_URL = "https://www.boatrace-tokoname.jp/modules/raceinfo/?page=index_racecourse";
const TOKONAME_SECTION_RESULTS_URL = "https://www.boatrace-tokoname.jp/modules/raceinfo/?page=index_konsetsu";
const TOKONAME_MOTOR_DATA_URL = "https://www.boatrace-tokoname.jp/modules/datafile/";
const TOKONAME_BOAT_DATA_URL = "https://www.boatrace-tokoname.jp/modules/datafile/?page=index_boat";
const TOKONAME_WATER_SURFACE_URL = "https://www.boatrace-tokoname.jp/modules/datafile/?page=index_suimen";
const TOKONAME_TOP_URL = "https://www.boatrace-tokoname.jp/";
const TOKONAME_YOSOU_BASE_URL = "https://www.boatrace-tokoname.jp/modules/yosou/group-cyokuzen.php";
const ASHIYA_VENUE_NAME = "\u82a6\u5c4b";
const ASHIYA_SOURCE = "boatrace-ashiya.com";
const ASHIYA_RACE_INDEX_URL = "https://www.boatrace-ashiya.com/modules/raceinfo/?page=index_raceindex";
const ASHIYA_TIMERANK_URL = "https://www.boatrace-ashiya.com/modules/raceinfo/?page=index_timerank";
const ASHIYA_COURSE_URL = "https://www.boatrace-ashiya.com/modules/raceinfo/?page=index_racecourse";
const ASHIYA_SCORE_RATE_URL = "https://www.boatrace-ashiya.com/modules/raceinfo/?page=index_tokutenrank";
const ASHIYA_RACER_COMMENTS_URL = "https://www.boatrace-ashiya.com/modules/raceinfo/?page=index_racers_comment";
const ASHIYA_MOTOR_DATA_URL = "https://www.boatrace-ashiya.com/modules/datafile/";
const ASHIYA_BOAT_DATA_URL = "https://www.boatrace-ashiya.com/modules/datafile/?page=index_boat";
const ASHIYA_WATER_SURFACE_URL = "https://www.boatrace-ashiya.com/modules/datafile/?page=index_suimen";
const KIRYU_VENUE_NAME = "\u6850\u751f";
const KIRYU_SOURCE = "kiryu-kyotei.com";
const KIRYU_YOSOU_BASE_URL = "https://www.kiryu-kyotei.com/modules/yosou/";
const KIRYU_TIMERANK_URL = "https://www.kiryu-kyotei.com/modules/raceinfo/?page=index_timerank";
const KIRYU_MOTOR_RANK_URL = "https://www.kiryu-kyotei.com/modules/datafile/?page=index_motorrank";
const KIRYU_BOAT_RANK_URL = "https://www.kiryu-kyotei.com/modules/datafile/?page=index_boatrank";
const KIRYU_WATER_SURFACE_URL = "https://www.kiryu-kyotei.com/modules/datafile/?page=index_suimen";
const MIYAJIMA_VENUE_NAME = "\u5bae\u5cf6";
const MIYAJIMA_SOURCE = "boatrace-miyajima.com";
const MIYAJIMA_TOP_URL = "https://www.boatrace-miyajima.com/";
const MIYAJIMA_RACECARD_URL = "https://www.boatrace-miyajima.com/racecard.html";
const MIYAJIMA_RACEDATA_URL = "https://www.boatrace-miyajima.com/racedata.html";
const MIYAJIMA_TIMERANK_URL = "https://www.boatrace-miyajima.com/raceinfo_timerank.html";
const MIYAJIMA_SCORE_RATE_URL = "https://www.boatrace-miyajima.com/yosen_point_rank.html";
const MIYAJIMA_RESULTS_URL = "https://www.boatrace-miyajima.com/results.html";
const MIYAJIMA_SURFACE_URL = "https://www.boatrace-miyajima.com/surface.html";
const MIYAJIMA_WEATHER_LIVE_URL = "https://www.boatrace-miyajima.com/weather_live/data/weather.txt";
const AMAGASAKI_VENUE_NAME = "\u5c3c\u5d0e";
const AMAGASAKI_SOURCE = "boatrace-amagasaki.jp";
const AMAGASAKI_TOP_URL = "https://www.boatrace-amagasaki.jp/";
const AMAGASAKI_TIMERANK_URL = "https://www.boatrace-amagasaki.jp/modules/raceinfo/?page=index_timerank";
const AMAGASAKI_SCORE_RATE_URL = "https://www.boatrace-amagasaki.jp/modules/raceinfo/?page=index_tokutenrank";
const AMAGASAKI_COURSE_URL = "https://www.boatrace-amagasaki.jp/modules/raceinfo/?page=index_racecourse";
const AMAGASAKI_RESULT_LIST_URL = "https://www.boatrace-amagasaki.jp/modules/raceinfo/?page=index_resultlist";
const AMAGASAKI_PDF_URL = "https://www.boatrace-amagasaki.jp/modules/raceinfo/?page=index_pdf";
const AMAGASAKI_MOTOR_DATA_URL = "https://www.boatrace-amagasaki.jp/modules/datafile/";
const AMAGASAKI_BOAT_DATA_URL = "https://www.boatrace-amagasaki.jp/modules/datafile/?page=index_boat";
const AMAGASAKI_DEME_URL = "https://www.boatrace-amagasaki.jp/modules/datafile/?page=index_deme";
const AMAGASAKI_WATER_SURFACE_URL = "https://www.boatrace-amagasaki.jp/modules/datafile/?page=index_suimen";
const FUKUOKA_VENUE_NAME = "福岡";
const FUKUOKA_SOURCE = "boatrace-fukuoka.com";
const HAMANAKO_VENUE_NAME = "浜名湖";
const HAMANAKO_SOURCE = "boatrace-hamanako.jp";
const HAMANAKO_YOSOU_BASE_URL = "https://www.boatrace-hamanako.jp/modules/yosou/";
const HAMANAKO_WATER_SURFACE_URL = "https://www.boatrace-hamanako.jp/modules/datafile/?page=index_suimen";
const TODA_VENUE_NAME = "\u6238\u7530";
const TODA_SOURCE = "boatrace-toda.jp";
const TODA_BASE_URL = "https://www.boatrace-toda.jp/";
const TODA_XML_BASE_URL = `${TODA_BASE_URL}xml/`;
const TODA_WEATHER_URL = `${TODA_XML_BASE_URL}weather.xml`;
const KOJIMA_VENUE_NAME = "児島";
const KOJIMA_SOURCE = "kojimaboat.jp";
const BIWAKO_VENUE_NAME = "びわこ";
const BIWAKO_SOURCE = "boatrace-biwako.jp";
const BIWAKO_DATAFILE_URL = "https://www.boatrace-biwako.jp/modules/datafile/";
const BIWAKO_RESULT_LIST_URL = "https://www.boatrace-biwako.jp/modules/datafile/?page=index_resultlist";
const BIWAKO_SCORE_RANK_URL = "https://www.boatrace-biwako.jp/modules/raceinfo/?page=index_tokutenrank";
const BIWAKO_WATER_SURFACE_URL = "https://www.boatrace-biwako.jp/modules/datafile/?page=index_suimen";
const BIWAKO_TIMERANK_URL = "https://www.boatrace-biwako.jp/modules/raceinfo/?page=index_timerank";
const BIWAKO_MOTOR_RANK_URL = "https://www.boatrace-biwako.jp/modules/datafile/?page=index_motorrank";
const BIWAKO_COURSE_URL = "https://www.boatrace-biwako.jp/modules/raceinfo/?page=index_racecourse";
const BIWAKO_CURRENT_SERIES_URL = "https://www.boatrace-biwako.jp/modules/raceinfo/?page=index_konsetsu";
const BIWAKO_BOAT_DATA_URL = "https://www.boatrace-biwako.jp/modules/datafile/?page=index_boat";
const EDOGAWA_VENUE_NAME = "\u6c5f\u6238\u5ddd";
const EDOGAWA_SOURCE = "boatrace-edogawa.com";
const EDOGAWA_TOP_URL = "https://www.boatrace-edogawa.com/";
const EDOGAWA_RACE_INDEX_URL = "https://www.boatrace-edogawa.com/sp/index.php?page=yosou-race_index";
const EDOGAWA_SCORE_RATE_URL = "https://www.boatrace-edogawa.com/sp/index.php?page=raceinfo-tokuten";
const EDOGAWA_MOTOR_LOTTERY_URL = "https://www.boatrace-edogawa.com/sp/index.php?page=raceinfo-motor_cyusen";
const EDOGAWA_MOTOR_DATA_URL = "https://www.boatrace-edogawa.com/sp/index.php?page=raceinfo-motor_seiseki";
const EDOGAWA_BOAT_DATA_URL = "https://www.boatrace-edogawa.com/sp/index.php?page=raceinfo-boat_seiseki";
const HEIWAJIMA_VENUE_NAME = "\u5e73\u548c\u5cf6";
const HEIWAJIMA_SOURCE = "heiwajima.gr.jp";
const HEIWAJIMA_TOP_URL = "https://www.heiwajima.gr.jp/";
const HEIWAJIMA_RACE_BASE_URL = "https://www.heiwajima.gr.jp/asp/kyogi/04/pc/";
const HEIWAJIMA_MOTOR_URL = "https://www.heiwajima.gr.jp/01motor/01motor.htm";
const SUMINOE_VENUE_NAME = "\u4f4f\u4e4b\u6c5f";
const SUMINOE_SOURCE = "boatrace-suminoe.jp";
const SUMINOE_TOP_URL = "https://www.boatrace-suminoe.jp/";
const SUMINOE_RACE_BASE_URL = "https://www.boatrace-suminoe.jp/asp/kyogi/12/pc/";
const SUMINOE_PDF_URL = "https://www.boatrace-suminoe.jp/s_pdf/s_pdf.htm";
const SUMINOE_PRECHECK_URL = "https://www.boatrace-suminoe.jp/asp/suminoe/kyogi/kyogihtml/zenken/zenken1205.htm";
const SUMINOE_MOTOR_RANKING_URL = "https://www.boatrace-suminoe.jp/asp/suminoe/contents/01history/ranking_motor.php";
const SUMINOE_BOAT_DATA_URL = "https://www.boatrace-suminoe.jp/asp/htmlmade/suminoe/01boat/boat02.htm";
const SUMINOE_WATER_SURFACE_URL = "https://www.boatrace-suminoe.jp/01suimen/01suimen.htm";
const SUMINOE_SCORE_RANKING_URL = "https://www.boatrace-suminoe.jp/asp/htmlmade/suminoe/rank/rank.htm";
const SUMINOE_RESULT_URL = "https://www.boatrace-suminoe.jp/asp/suminoe/02kekka/kekka.php";
const SUMINOE_REPLAY_URL = "https://www.boatrace-suminoe.jp/asp/suminoe/replay/replay.php";
const SUMINOE_AQUALIVE_URL = "https://www.boatrace-suminoe.jp/asp/suminoe/kyogi/kyogihtml/index.htm";
const GAMAGORI_VENUE_NAME = "\u84b2\u90e1";
const GAMAGORI_SOURCE = "gamagori-kyotei.com";
const GAMAGORI_TOP_URL = "https://www.gamagori-kyotei.com/";
const GAMAGORI_SP_TOP_URL = "https://www.gamagori-kyotei.com/sp/";
const GAMAGORI_DATA_URL = "https://www.gamagori-kyotei.com/sp/01data/01data.htm";
const GAMAGORI_HELP_URL = "https://www.gamagori-kyotei.com/sp/00help/00help.htm";
const GAMAGORI_PDF_URL = "https://www.gamagori-kyotei.com/sp/01pdf/01pdf.htm";
const GAMAGORI_HISTORY_URL = "https://www.gamagori-kyotei.com/sp/g_jump/01history.htm";
const SHIMONOSEKI_VENUE_NAME = "\u4e0b\u95a2";
const SHIMONOSEKI_SOURCE = "boatrace-shimonoseki.jp";
const SHIMONOSEKI_TOP_URL = "https://www.boatrace-shimonoseki.jp/";
const SHIMONOSEKI_SP_TOP_URL = "https://www.boatrace-shimonoseki.jp/sp/";
const SHIMONOSEKI_RACE_INDEX_URL = "https://www.boatrace-shimonoseki.jp/sp/index.php?page=raceinfo-raceindex";
const SHIMONOSEKI_TIMERANK_URL = "https://www.boatrace-shimonoseki.jp/sp/index.php?page=raceinfo-timerank";
const SHIMONOSEKI_SCORE_RANK_URL = "https://www.boatrace-shimonoseki.jp/sp/index.php?page=raceinfo-tokutenrank";
const SHIMONOSEKI_RESULT_LIST_URL = "https://www.boatrace-shimonoseki.jp/sp/index.php?page=raceinfo-resultlist";
const SHIMONOSEKI_PDF_URL = "https://www.boatrace-shimonoseki.jp/sp/index.php?page=raceinfo-pdf";
const SHIMONOSEKI_RACER_COURSE_URL = "https://www.boatrace-shimonoseki.jp/sp/index.php?page=raceinfo-racecourse";
const SHIMONOSEKI_CURRENT_SERIES_URL = "https://www.boatrace-shimonoseki.jp/sp/index.php?page=raceinfo-konsetsu";
const SHIMONOSEKI_MOTOR_DATA_URL = "https://www.boatrace-shimonoseki.jp/modules/datafile/";
const SHIMONOSEKI_BOAT_DATA_URL = "https://www.boatrace-shimonoseki.jp/modules/datafile/?page=index_boat";
const SHIMONOSEKI_DEME_URL = "https://www.boatrace-shimonoseki.jp/modules/datafile/?page=index_deme";
const SHIMONOSEKI_WATER_SURFACE_URL = "https://www.boatrace-shimonoseki.jp/modules/datafile/?page=index_suimen";
const SHIMONOSEKI_TIDE_URL = "https://www.boatrace-shimonoseki.jp/modules/datafile/?page=index_tide_table";
const BOATRACE_OFFICIAL_SOURCE = "boatrace.jp";
const NARUTO_MOTOR_DATA_URL = "https://www.n14.jp/modules/datafile/";
const NARUTO_TIDE_URL = "https://www.n14.jp/modules/datafile/?page=index_tide_table";
const NARUTO_WATER_SURFACE_URL = "https://www.n14.jp/modules/datafile/?page=index_suimen";
const MARUGAME_MOTOR_DATA_URL = "https://www.marugameboat.jp/asp/htmlmade/marugame/motor/motor02.htm";
const MARUGAME_TIDE_URL = "https://www.marugameboat.jp/01shiomi/shiomi.htm";
const MARUGAME_WATER_SURFACE_URL = "https://www.marugameboat.jp/01suimen/01suimen.htm";
const MARUGAME_SCORE_RATE_URL = "https://www.marugameboat.jp/asp/htmlmade/marugame/rank/rank.htm";
const MARUGAME_PRECHECK_URL = "https://www.marugameboat.jp/asp/marugame/kyogi/kyogihtml/zenken/zenken1505.htm";
const TOKUYAMA_TIDE_URL = "https://www.boatrace-tokuyama.jp/modules/datafile/?page=index_tide_table";
const TOKUYAMA_WATER_SURFACE_URL = "https://www.boatrace-tokuyama.jp/modules/datafile/?page=index_suimen";
const MIKUNI_SCORE_RATE_URL = "https://www.boatrace-mikuni.jp/modules/raceinfo/?page=index_tokutenrank";
const MIKUNI_TIMERANK_URL = "https://www.boatrace-mikuni.jp/modules/raceinfo/?page=index_timerank";
const MIKUNI_MOTOR_DATA_URL = "https://www.boatrace-mikuni.jp/modules/datafile/";
const MIKUNI_WATER_SURFACE_URL = "https://www.boatrace-mikuni.jp/modules/datafile/?page=index_suimen";
const MIKUNIKS_RACES_BASE_URL = "https://www.mikuniks-web.jp/races/";
const MIKUNIKS_SOURCE = "mikuniks-web.jp/races";
const REQUEST_INTERVAL_MS = 250;

const venueOfficialExtrasRegistry = {
	"01": {
		key: "kiryu",
		supported: true,
		sourceUrls: [KIRYU_YOSOU_BASE_URL, KIRYU_TIMERANK_URL, KIRYU_MOTOR_RANK_URL, KIRYU_BOAT_RANK_URL, KIRYU_WATER_SURFACE_URL],
	},
	"02": {
		key: "toda",
		supported: true,
		sourceUrls: [TODA_BASE_URL, TODA_WEATHER_URL],
	},
	"03": {
		key: "edogawa",
		supported: true,
		sourceUrls: [EDOGAWA_TOP_URL, EDOGAWA_RACE_INDEX_URL, EDOGAWA_SCORE_RATE_URL, EDOGAWA_MOTOR_LOTTERY_URL, EDOGAWA_MOTOR_DATA_URL, EDOGAWA_BOAT_DATA_URL],
	},
	"04": {
		key: "heiwajima",
		supported: true,
		sourceUrls: [HEIWAJIMA_TOP_URL, HEIWAJIMA_RACE_BASE_URL, HEIWAJIMA_MOTOR_URL],
	},
	"05": {
		key: "tamagawa",
		supported: true,
		sourceUrls: ["https://www.boatrace-tamagawa.com/"],
	},
	"06": {
		key: "hamanako",
		supported: true,
		sourceUrls: [HAMANAKO_YOSOU_BASE_URL, HAMANAKO_WATER_SURFACE_URL],
	},
	"07": {
		key: "gamagori",
		supported: true,
		sourceUrls: [GAMAGORI_TOP_URL, GAMAGORI_SP_TOP_URL, GAMAGORI_DATA_URL, GAMAGORI_HELP_URL, GAMAGORI_PDF_URL, GAMAGORI_HISTORY_URL],
	},
	"08": {
		key: "tokoname",
		supported: true,
		sourceUrls: [TOKONAME_TOP_URL, TOKONAME_YOSOU_BASE_URL, TOKONAME_TIMERANK_URL, TOKONAME_COURSE_URL, TOKONAME_SCORE_RATE_URL, TOKONAME_MOTOR_DATA_URL, TOKONAME_BOAT_DATA_URL, TOKONAME_WATER_SURFACE_URL],
	},
	"09": {
		key: "tsu",
		supported: true,
		sourceUrls: [TSU_SP_BASE_URL, TSU_MOTOR_DATA_URL, TSU_BOAT_DATA_URL, TSU_WATER_SURFACE_URL],
	},
	"10": {
		key: "mikuni",
		supported: true,
		sourceUrls: [MIKUNI_SCORE_RATE_URL, MIKUNI_TIMERANK_URL, MIKUNI_MOTOR_DATA_URL, MIKUNI_WATER_SURFACE_URL, MIKUNIKS_RACES_BASE_URL],
	},
	"11": {
		key: "biwako",
		supported: true,
		sourceUrls: [BIWAKO_DATAFILE_URL, BIWAKO_RESULT_LIST_URL, BIWAKO_SCORE_RANK_URL, BIWAKO_WATER_SURFACE_URL, BIWAKO_TIMERANK_URL, BIWAKO_MOTOR_RANK_URL, BIWAKO_COURSE_URL, BIWAKO_CURRENT_SERIES_URL, BIWAKO_BOAT_DATA_URL],
	},
	"12": {
		key: "suminoe",
		supported: true,
		sourceUrls: [
			SUMINOE_TOP_URL,
			SUMINOE_RACE_BASE_URL,
			SUMINOE_PDF_URL,
			SUMINOE_PRECHECK_URL,
			SUMINOE_MOTOR_RANKING_URL,
			SUMINOE_BOAT_DATA_URL,
			SUMINOE_WATER_SURFACE_URL,
			SUMINOE_SCORE_RANKING_URL,
			SUMINOE_RESULT_URL,
			SUMINOE_REPLAY_URL,
			SUMINOE_AQUALIVE_URL,
		],
	},
	"13": {
		key: "amagasaki",
		supported: true,
		sourceUrls: [AMAGASAKI_TOP_URL, AMAGASAKI_TIMERANK_URL, AMAGASAKI_SCORE_RATE_URL, AMAGASAKI_COURSE_URL, AMAGASAKI_RESULT_LIST_URL, AMAGASAKI_PDF_URL, AMAGASAKI_MOTOR_DATA_URL, AMAGASAKI_BOAT_DATA_URL, AMAGASAKI_DEME_URL, AMAGASAKI_WATER_SURFACE_URL],
	},
	"14": {
		key: "naruto",
		supported: true,
		sourceUrls: [NARUTO_MOTOR_DATA_URL, NARUTO_TIDE_URL, NARUTO_WATER_SURFACE_URL],
	},
	"15": {
		key: "marugame",
		supported: true,
		sourceUrls: [MARUGAME_MOTOR_DATA_URL, MARUGAME_TIDE_URL, MARUGAME_WATER_SURFACE_URL, MARUGAME_SCORE_RATE_URL, MARUGAME_PRECHECK_URL],
	},
	"16": {
		key: "kojima",
		supported: true,
		sourceUrls: ["https://www.kojimaboat.jp/"],
	},
	"17": {
		key: "miyajima",
		supported: true,
		sourceUrls: [MIYAJIMA_TOP_URL, MIYAJIMA_RACECARD_URL, MIYAJIMA_RACEDATA_URL, MIYAJIMA_TIMERANK_URL, MIYAJIMA_SCORE_RATE_URL, MIYAJIMA_RESULTS_URL, MIYAJIMA_SURFACE_URL, MIYAJIMA_WEATHER_LIVE_URL],
	},
	"18": {
		key: "tokuyama",
		supported: true,
		sourceUrls: [TOKUYAMA_TIDE_URL, TOKUYAMA_WATER_SURFACE_URL],
	},
	"19": {
		key: "shimonoseki",
		supported: true,
		sourceUrls: [SHIMONOSEKI_TOP_URL, SHIMONOSEKI_SP_TOP_URL, SHIMONOSEKI_RACE_INDEX_URL, SHIMONOSEKI_TIMERANK_URL, SHIMONOSEKI_SCORE_RANK_URL, SHIMONOSEKI_RESULT_LIST_URL, SHIMONOSEKI_PDF_URL, SHIMONOSEKI_RACER_COURSE_URL, SHIMONOSEKI_CURRENT_SERIES_URL, SHIMONOSEKI_MOTOR_DATA_URL, SHIMONOSEKI_BOAT_DATA_URL, SHIMONOSEKI_DEME_URL, SHIMONOSEKI_WATER_SURFACE_URL, SHIMONOSEKI_TIDE_URL],
	},
	"20": {
		key: "wakamatsu",
		supported: true,
		sourceUrls: [WAKAMATSU_TIDE_URL, WAKAMATSU_WATER_SURFACE_URL],
	},
	"21": {
		key: "ashiya",
		supported: true,
		sourceUrls: [ASHIYA_RACE_INDEX_URL, ASHIYA_TIMERANK_URL, ASHIYA_COURSE_URL, ASHIYA_SCORE_RATE_URL, ASHIYA_RACER_COMMENTS_URL, ASHIYA_MOTOR_DATA_URL, ASHIYA_BOAT_DATA_URL, ASHIYA_WATER_SURFACE_URL],
	},
	"22": {
		key: "fukuoka",
		supported: true,
		sourceUrls: ["https://www.boatrace-fukuoka.com/"],
	},
	"23": {
		key: "karatsu",
		supported: true,
		sourceUrls: [KARATSU_TIMERANK_URL, KARATSU_NATIONAL_RECENT5_URL, KARATSU_RACER_COURSE_STATS_URL, KARATSU_CURRENT_SERIES_URL, KARATSU_SCORE_RANKING_URL, KARATSU_ALL_RACER_COMMENTS_URL, KARATSU_MARUTOKU_URL, KARATSU_RESULT_LIST_URL, KARATSU_MOTOR_DATA_URL, KARATSU_BOAT_DATA_URL, KARATSU_WATER_SURFACE_URL],
	},
	"24": {
		key: "omura",
		supported: true,
		sourceUrls: ["https://omurakyotei.jp/", "https://omurakyotei.jp/yosou/", "https://omurakyotei.jp/yosou/sp/", "https://omurakyotei.jp/yosou/syussou.php", "https://omurakyotei.jp/yosou/comment.php", "https://omurakyotei.jp/yosou/start.php", "https://omurakyotei.jp/yosou/chokuzen.php"],
	},
};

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
		case "target-date":
		case "targetDate":
			parsed.targetDate = value;
			if (separatorIndex < 0) {
				index += 1;
			}
			break;
		case "target-venues":
		case "targetVenues":
			parsed.targetVenues = value;
			if (separatorIndex < 0) {
				index += 1;
			}
			break;
			case "output-dir":
			case "outputDir":
				parsed.outputDir = value;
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

function parseTargetVenues(value) {
	return Array.from(
		new Set(
			String(value ?? "")
				.split(",")
				.map((item) => item.trim().toLowerCase())
				.filter(Boolean),
		),
	);
}

function parseUpdateBoatVenueExtrasOptions(argv = process.argv.slice(2), env = process.env) {
	const cliArgs = parseCliArgs(argv);
	return {
		targetDate: normalizeTargetDate(cliArgs.targetDate ?? env.BOAT_RACE_TARGET_DATE),
		targetVenues: parseTargetVenues(cliArgs.targetVenues ?? env.BOAT_RACE_TARGET_VENUES),
		outputDir: cliArgs.outputDir ? path.resolve(projectRoot, cliArgs.outputDir) : outputDirectory,
	};
}

function setOutputDirectory(nextOutputDirectory) {
	outputDirectory = path.resolve(projectRoot, nextOutputDirectory || outputDirectory);
	todayRaceDetailsPath = path.join(outputDirectory, "today-race-details.generated.json");
	venueExtrasPath = path.join(outputDirectory, "venue-extras.generated.json");
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJstTimestamp() {
	return getSharedJstTimestamp();
}

function getJstDate(timestamp) {
	return timestamp.slice(0, 10);
}

function normalizeVenueCode(value) {
	const code = String(value ?? "").trim();
	return code ? code.padStart(2, "0") : "";
}

function hasCommonOfficialVenueData(venue) {
	return (Array.isArray(venue?.races) ? venue.races : []).some((race) => {
		const beforeInfo = race?.officialBeforeInfo;
		const source = String(race?.source ?? beforeInfo?.source ?? "").toLowerCase();
		return (
			source.includes(BOATRACE_OFFICIAL_SOURCE)
			|| beforeInfo?.source === BOATRACE_OFFICIAL_SOURCE
			|| Boolean(beforeInfo?.weatherCondition)
			|| Boolean(race?.weatherCondition)
		);
	});
}

function getVenueOfficialExtrasRegistryEntry(venue) {
	const code = normalizeVenueCode(venue?.venueCode);
	return venueOfficialExtrasRegistry[code] ?? null;
}

function attachVenueOfficialIntegrationMetadata(venue) {
	const registryEntry = getVenueOfficialExtrasRegistryEntry(venue);
	const supported = registryEntry?.supported === true;
	const hasCommonOfficialData = hasCommonOfficialVenueData(venue);
	const integrationMode = supported
		? "venue-official"
		: (hasCommonOfficialData ? "common-official-only" : "unknown");

	return {
		...venue,
		integrationMode,
		officialVenueExtrasSupported: supported,
		dedicatedParserKey: supported ? registryEntry.key : null,
		officialVenueSourceUrls: supported ? [...new Set(registryEntry.sourceUrls ?? [])] : [],
	};
}

function hasVenueExtraRows(value) {
	return Array.isArray(value) ? value.length > 0 : Boolean(value && typeof value === "object" && Object.keys(value).length > 0);
}

function countVenueExtraRows(value) {
	return Array.isArray(value) ? value.length : hasVenueExtraRows(value) ? 1 : 0;
}

function countOriginalExhibitionField(rows, key) {
	return (Array.isArray(rows) ? rows : []).filter((row) => String(row?.[key] ?? "").trim()).length;
}

function inferVenueExtraStatus(value) {
	return hasVenueExtraRows(value) ? "available" : "pending";
}

function mergeSourceStatus(record, nextStatus) {
	return {
		...(record && typeof record === "object" && !Array.isArray(record.sourceStatus) ? record.sourceStatus ?? {} : {}),
		...Object.fromEntries(Object.entries(nextStatus).filter(([, value]) => value)),
	};
}

function buildOriginalExhibitionCoverage(record, venueName) {
	const originalExhibition = Array.isArray(record?.originalExhibition) ? record.originalExhibition : [];
	const rows = originalExhibition.length;
	const oneLap = countOriginalExhibitionField(originalExhibition, "oneLapTime") || countOriginalExhibitionField(originalExhibition, "lapTime");
	const turn = countOriginalExhibitionField(originalExhibition, "turnTime");
	const straight = countOriginalExhibitionField(originalExhibition, "straightTime");
	const straightNotSupportedVenues = new Set(["尼崎", "江戸川"]);
	const lapTurnNotSupportedVenues = new Set(["江戸川"]);
	const status = record?.sourceStatus && typeof record.sourceStatus === "object" ? record.sourceStatus : {};

	return {
		rows,
		oneLap,
		turn,
		straight,
		status: {
			originalExhibition: rows > 0 ? "available" : status.originalExhibition ?? "pending",
			originalOneLapTime: oneLap > 0 ? "available" : lapTurnNotSupportedVenues.has(venueName) ? "not-supported" : status.originalOneLapTime ?? status.originalExhibition ?? "pending",
			originalTurnTime: turn > 0 ? "available" : lapTurnNotSupportedVenues.has(venueName) ? "not-supported" : status.originalTurnTime ?? status.originalExhibition ?? "pending",
			originalStraightTime: straight > 0 ? "available" : straightNotSupportedVenues.has(venueName) ? "not-supported" : status.originalStraightTime ?? status.originalExhibition ?? "pending",
		},
	};
}

function normalizeVenueExtraRaceCoverage(raceExtra, venueName) {
	const coverage = buildOriginalExhibitionCoverage(raceExtra, venueName);
	const existingStatus = raceExtra?.sourceStatus && typeof raceExtra.sourceStatus === "object"
		? raceExtra.sourceStatus
		: {};
	const sourceStatus = mergeSourceStatus(raceExtra, {
		entryTable: hasVenueExtraRows(raceExtra.entryTable) ? "available" : existingStatus.entryTable ?? "pending",
		officialBeforeInfo: hasVenueExtraRows(raceExtra.officialBeforeInfo) || hasVenueExtraRows(raceExtra.beforeInfo) ? "available" : existingStatus.officialBeforeInfo ?? "pending",
		startExhibition: hasVenueExtraRows(raceExtra.startExhibition) ? "available" : existingStatus.startExhibition ?? "pending",
		originalExhibition: coverage.status.originalExhibition,
		originalOneLapTime: coverage.status.originalOneLapTime,
		originalTurnTime: coverage.status.originalTurnTime,
		originalStraightTime: coverage.status.originalStraightTime,
		motorSummary: hasVenueExtraRows(raceExtra.motorSummary) ? "available" : existingStatus.motorSummary ?? "pending",
		waterSurfaceInfo: hasVenueExtraRows(raceExtra.waterSurfaceInfo) ? "available" : existingStatus.waterSurfaceInfo ?? "pending",
		weatherCondition: hasVenueExtraRows(raceExtra.weatherCondition) ? "available" : existingStatus.weatherCondition ?? "pending",
	});

	return {
		...raceExtra,
		sourceStatus,
		coverage: {
			...(raceExtra.coverage && typeof raceExtra.coverage === "object" ? raceExtra.coverage : {}),
			originalExhibition: coverage,
		},
	};
}

function summarizeVenueExtraCoverage(venue) {
	const races = Array.isArray(venue.races) ? venue.races : [];
	const original = races.reduce((acc, race) => {
		const coverage = race.coverage?.originalExhibition ?? buildOriginalExhibitionCoverage(race, venue.venueName);
		acc.rows += coverage.rows ?? 0;
		acc.oneLap += coverage.oneLap ?? 0;
		acc.turn += coverage.turn ?? 0;
		acc.straight += coverage.straight ?? 0;
		return acc;
	}, { rows: 0, oneLap: 0, turn: 0, straight: 0 });

	return {
		raceCount: races.length,
		officialBeforeInfoRaces: races.filter((race) => hasVenueExtraRows(race.officialBeforeInfo) || hasVenueExtraRows(race.beforeInfo)).length,
		startExhibitionRaces: races.filter((race) => hasVenueExtraRows(race.startExhibition)).length,
		originalExhibition: original,
		motorSummaryRows: countVenueExtraRows(venue.motorSummary) + races.reduce((sum, race) => sum + countVenueExtraRows(race.motorSummary), 0),
		waterSurface: hasVenueExtraRows(venue.waterSurfaceInfo) ? "available" : "pending",
	};
}

function normalizeVenueExtraOfficialCoverage(venue) {
	const races = (Array.isArray(venue.races) ? venue.races : []).map((race) => normalizeVenueExtraRaceCoverage(race, venue.venueName));
	const coverage = summarizeVenueExtraCoverage({ ...venue, races });
	const anyRaceAvailable = (key) => races.some((race) => String(race.sourceStatus?.[key] ?? "").startsWith("available"));
	const originalUnsupportedVenues = new Set(["江戸川"]);
	const straightUnsupportedVenues = new Set(["尼崎", "江戸川"]);
	const venueOriginalStatus = coverage.originalExhibition.rows > 0 ? "available" : venue.sourceStatus?.originalExhibition ?? "pending";
	const venueSourceStatus = mergeSourceStatus(venue, {
		entryTable: hasVenueExtraRows(venue.entryTable) || anyRaceAvailable("entryTable") ? "available" : venue.sourceStatus?.entryTable ?? "pending",
		officialBeforeInfo: hasVenueExtraRows(venue.officialBeforeInfo) || anyRaceAvailable("officialBeforeInfo") ? "available" : venue.sourceStatus?.officialBeforeInfo ?? "pending",
		startExhibition: anyRaceAvailable("startExhibition") ? "available" : venue.sourceStatus?.startExhibition ?? "pending",
		originalExhibition: originalUnsupportedVenues.has(venue.venueName) && coverage.originalExhibition.rows <= 0 ? "not-supported" : venueOriginalStatus,
		originalOneLapTime: coverage.originalExhibition.oneLap > 0 ? "available" : originalUnsupportedVenues.has(venue.venueName) ? "not-supported" : venue.sourceStatus?.originalOneLapTime ?? venueOriginalStatus,
		originalTurnTime: coverage.originalExhibition.turn > 0 ? "available" : originalUnsupportedVenues.has(venue.venueName) ? "not-supported" : venue.sourceStatus?.originalTurnTime ?? venueOriginalStatus,
		originalStraightTime: coverage.originalExhibition.straight > 0 ? "available" : straightUnsupportedVenues.has(venue.venueName) ? "not-supported" : venue.sourceStatus?.originalStraightTime ?? venueOriginalStatus,
		motorSummary: coverage.motorSummaryRows > 0 ? "available" : venue.sourceStatus?.motorSummary ?? "pending",
		waterSurfaceInfo: coverage.waterSurface === "available" ? "available" : venue.sourceStatus?.waterSurfaceInfo ?? "pending",
	});

	return {
		...venue,
		races,
		sourceStatus: venueSourceStatus,
		coverage: {
			...(venue.coverage && typeof venue.coverage === "object" ? venue.coverage : {}),
			...coverage,
		},
	};
}

function toOmuraDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toTokuyamaDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toOmuraRaceNo(raceNo) {
	return String(raceNo).padStart(2, "0");
}

function normalizeZenkakuDigits(value) {
	return String(value ?? "").replace(/[０-９]/g, (char) =>
		String.fromCharCode(char.charCodeAt(0) - 0xfee0),
	);
}

function compactText(value) {
	return normalizeZenkakuDigits(value)
		.replace(/\u00a0/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function readCleanLines($scope) {
	return $scope
		.text()
		.split(/\r?\n/)
		.map((line) => compactText(line))
		.filter(Boolean);
}

function readCellText($, cell) {
	return compactText($(cell).text());
}

// An image is not a numeric course unless the official markup explicitly says so.
export function readPastCourseCell($, cell) {
	const candidates = [readCellText($, cell)];
	$(cell).find("img").each((_,img)=>{
		candidates.push($(img).attr("alt") ?? "", $(img).attr("title") ?? "");
	});
	const values = new Set(candidates.map(value=>String(value).normalize("NFKC").trim().match(/^([1-6])(?:コース|号艇)?$/u)?.[1]).filter(Boolean));
	return values.size === 1 ? [...values][0] : "";
}

function historyResponseEvidence(requestedUrl, responseUrl, fetchedAt) {
	try {
		const requested = new URL(requestedUrl), actual = new URL(responseUrl);
		if (requested.origin !== actual.origin || requested.pathname !== actual.pathname ||
			[...requested.searchParams].some(([k,v])=>actual.searchParams.get(k)!==v)) return undefined;
		return {sourceUrl:actual.href, fetchedAt, date:requested.searchParams.get("day"), raceNo:Number(requested.searchParams.get("race"))};
	} catch {return undefined;}
}

function attachHistoryEvidence(rows, evidence) {
	return rows.map(row=>({...row,...(evidence?{historyEvidence:evidence}:{})}));
}

function readCellSegments($, cell) {
	const segments = [];
	let current = "";

	$(cell)
		.contents()
		.each((_, node) => {
			if (node.type === "tag" && node.name === "br") {
				const value = compactText(current);
				if (value) {
					segments.push(value);
				}
				current = "";
				return;
			}

			current += $(node).text();
		});

	const lastValue = compactText(current);
	if (lastValue) {
		segments.push(lastValue);
	}

	return segments;
}

function parseFrameNo(value) {
	const normalized = compactText(value);
	const match = normalized.match(/^[1-6]$/);
	return match ? Number.parseInt(match[0], 10) : null;
}

function parseEmbeddedFrameNo(value) {
	const normalized = compactText(value);
	const match = normalized.match(/[1-6]/);
	return match ? Number.parseInt(match[0], 10) : null;
}

function isValidTimingValue(value) {
	return Boolean(String(value ?? "").trim());
}

async function readTodayRaceDetails() {
	try {
		const text = await readFile(todayRaceDetailsPath, "utf8");
		return JSON.parse(text);
	} catch (error) {
		console.warn(`[venue-extras] today race details read failed: ${error.message}`);
		return null;
	}
}

function findVenue(feed, venueName) {
	if (!feed || !Array.isArray(feed.venues)) {
		return null;
	}

	return feed.venues.find((venue) => venue.venueName === venueName) ?? null;
}

function venueMatchesTarget(venue, targetVenues) {
	if (!targetVenues.length) {
		return true;
	}

	return [venue?.venueCode, venue?.venueName, venue?.id]
		.filter(Boolean)
		.some((value) => targetVenues.includes(String(value).toLowerCase()));
}

function filterFeedToTargetVenues(feed, targetVenues) {
	if (!targetVenues.length || !Array.isArray(feed?.venues)) {
		return feed;
	}

	return {
		...feed,
		venues: feed.venues.filter((venue) => venueMatchesTarget(venue, targetVenues)),
	};
}

function getRaceList(venue) {
	if (!Array.isArray(venue?.races)) {
		return [];
	}

	return venue.races
		.map((race) => ({
			...race,
			raceNo: Number(race?.raceNo),
		}))
		.filter((race) => Number.isFinite(race.raceNo) && race.raceNo >= 1 && race.raceNo <= 12)
		.sort((left, right) => left.raceNo - right.raceNo);
}

function readRaceFrameNo(value) {
	const frameNo = Number(value);
	return Number.isFinite(frameNo) && frameNo >= 1 && frameNo <= 6 ? frameNo : null;
}

function readRaceString(value) {
	return compactText(value ?? "");
}

function buildOfficialBeforeInfoExhibitionRows(race) {
	if (!Array.isArray(race?.exhibitions)) {
		return [];
	}

	return race.exhibitions
		.map((item) => {
			const frameNo = readRaceFrameNo(item?.frameNo ?? item?.frame ?? item?.lane ?? item?.boatNumber);

			if (!frameNo) {
				return null;
			}

			const playerName = readRaceString(item?.playerName ?? item?.name ?? item?.boatRacerName);
			const exhibitionTime = readRaceString(item?.exhibitionTime ?? item?.displayTime ?? item?.time);
			const tilt = readRaceString(item?.tilt);
			const course = readRaceString(item?.course ?? item?.entryCourse ?? item?.approachCourse);
			const startTiming = readRaceString(item?.startTiming ?? item?.stDisplay);
			const partsExchange = readRaceString(item?.partsExchange);
			const memo = readRaceString(item?.memo);

			if (!playerName && !exhibitionTime && !tilt && !course && !startTiming && !partsExchange && !memo) {
				return null;
			}

			return {
				frameNo,
				playerName,
				exhibitionTime,
				tilt,
				course,
				startTiming,
				partsExchange,
				memo,
				source: BOATRACE_OFFICIAL_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function buildOfficialBeforeInfoStartExhibitionRows(race, exhibitionRows) {
	const rows = [];
	const racerByFrame = new Map(
		(Array.isArray(race?.racers) ? race.racers : [])
			.map((item) => {
				const frameNo = readRaceFrameNo(item?.frameNo ?? item?.frame ?? item?.lane ?? item?.boatNumber);
				return frameNo
					? [frameNo, { averageStart: readRaceString(item?.averageStart ?? item?.averageSt ?? item?.avgSt ?? item?.st) }]
					: null;
			})
			.filter(Boolean),
	);

	for (const item of exhibitionRows) {
		const frameNo = readRaceFrameNo(item?.frameNo);
		const course = readRaceFrameNo(item?.course);
		const startTiming = readRaceString(item?.startTiming);

		if (!frameNo || (!course && !startTiming)) {
			continue;
		}

		rows.push({
			course,
			frameNo,
			startTiming,
			averageStart: racerByFrame.get(frameNo)?.averageStart ?? "",
			source: BOATRACE_OFFICIAL_SOURCE,
		});
	}

	return rows.sort((left, right) => left.course - right.course);
}

function buildOfficialBeforeInfoScoreQuickLookRows(race) {
	if (!Array.isArray(race?.racers)) {
		return [];
	}

	return race.racers
		.map((item) => {
			const frameNo = readRaceFrameNo(item?.frameNo ?? item?.frame ?? item?.lane ?? item?.boatNumber);

			if (!frameNo) {
				return null;
			}

			const playerName = readRaceString(item?.playerName ?? item?.name ?? item?.boatRacerName);
			const registrationNo = readRaceString(item?.registrationNo ?? item?.racerId);
			const className = readRaceString(item?.class ?? item?.grade ?? item?.rank);
			const averageStart = readRaceString(item?.averageStart ?? item?.averageSt ?? item?.avgSt ?? item?.st);
			const winRate = readRaceString(item?.winRate ?? item?.winningRate);
			const secondRate = readRaceString(item?.secondRate ?? item?.twoRate ?? item?.quinellaRate);
			const localWinRate = readRaceString(item?.localWinRate);
			const localSecondRate = readRaceString(item?.localSecondRate);
			const motorNo = readRaceString(item?.motorNo ?? item?.motorNumber);
			const motorSecondRate = readRaceString(item?.motorSecondRate ?? item?.motorTwoRate ?? item?.motorQuinellaRate);

			if (!playerName && !registrationNo && !averageStart && !winRate && !secondRate && !motorNo && !motorSecondRate) {
				return null;
			}

			return {
				frameNo,
				registrationNo,
				playerName,
				className,
				averageStart,
				winRate,
				secondRate,
				localWinRate,
				localSecondRate,
				motorNo,
				motorSecondRate,
				source: BOATRACE_OFFICIAL_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function normalizeVenueWeatherCondition(weather, options = {}) {
	if (!weather || typeof weather !== "object") {
		return null;
	}

	// Future venue integrations should normalize official weather, water condition,
	// tide, pressure, humidity, and rainfall here before saving generated extras.
	const condition = {
		weather: weather.weather ?? "",
		windDirection: weather.windDirection ?? weather.windDirectionText ?? "",
		windDirectionText: weather.windDirectionText ?? weather.windDirection ?? "",
		windSpeed: weather.windSpeed ?? "",
		waveHeight: weather.waveHeight ?? "",
		temperature: weather.temperature ?? weather.airTemperature ?? "",
		airTemperature: weather.airTemperature ?? weather.temperature ?? "",
		waterTemperature: weather.waterTemperature ?? "",
		pressure: weather.pressure ?? "",
		humidity: weather.humidity ?? "",
		rainfall: weather.rainfall ?? "",
		observedAt: weather.observedAt ?? "",
		updatedAt: weather.updatedAt ?? "",
		fetchedAt: weather.fetchedAt ?? "",
		// Preserve the original observation/fetch provenance, including when copied from the common feed.
		weatherKind: weather.weatherKind ?? "unknown",
		weatherDate: weather.weatherDate ?? "",
		requestedRaceNo: weather.requestedRaceNo,
		referenceRaceNo: weather.referenceRaceNo,
		weatherDisplayLabel: weather.weatherDisplayLabel ?? "",
		source: weather.source || options.source || "",
		sourceUrl: weather.sourceUrl || (weather.source ? "" : options.sourceUrl) || "",
		sourceLabel: weather.sourceLabel || (weather.source ? "" : options.sourceLabel) || "",
	};

	const hasValue = [
		condition.weather,
		condition.windDirection,
		condition.windSpeed,
		condition.waveHeight,
		condition.temperature,
		condition.waterTemperature,
		condition.pressure,
		condition.humidity,
		condition.rainfall,
		condition.observedAt,
		condition.updatedAt,
	].some((value) => typeof value === "string" && value.trim().length > 0);

	return hasValue ? condition : null;
}

function getRaceRacers(race) {
	return Array.isArray(race?.racers) ? race.racers : [];
}

function buildCommonEntryTableRows(race, { source, sourceUrl, sourceLabel }) {
	return getRaceRacers(race)
		.map((racer) => {
			const frameNo = readRaceFrameNo(racer?.frameNo ?? racer?.frame ?? racer?.lane ?? racer?.boatNumber);

			if (!frameNo) {
				return null;
			}

			return {
				frameNo,
				registrationNo: readRaceString(racer?.registrationNo ?? racer?.racerId ?? racer?.registerNo),
				racerName: readRaceString(racer?.playerName ?? racer?.name ?? racer?.boatRacerName),
				racerClass: readRaceString(racer?.class ?? racer?.grade ?? racer?.rank),
				branch: readRaceString(racer?.branch),
				age: readRaceString(racer?.age),
				flyingCount: readRaceString(racer?.fCount ?? racer?.flyingCount),
				lateCount: readRaceString(racer?.lCount ?? racer?.lateCount),
				averageStartTiming: readRaceString(racer?.averageStart ?? racer?.averageSt ?? racer?.avgSt ?? racer?.st),
				nationalWinRate: readRaceString(racer?.winRate ?? racer?.winningRate),
				nationalSecondRate: readRaceString(racer?.secondRate ?? racer?.twoRate ?? racer?.quinellaRate),
				localWinRate: readRaceString(racer?.localWinRate),
				localSecondRate: readRaceString(racer?.localSecondRate),
				motorNo: readRaceString(racer?.motorNo ?? racer?.motorNumber),
				motorSecondRate: readRaceString(racer?.motorSecondRate ?? racer?.motorTwoRate ?? racer?.motorQuinellaRate),
				boatNo: readRaceString(racer?.boatNo ?? racer?.boatMotorNo ?? racer?.boatEquipmentNo),
				boatSecondRate: readRaceString(racer?.boatSecondRate ?? racer?.boatTwoRate ?? racer?.boatQuinellaRate),
				source,
				sourceUrl,
				sourceLabel,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function buildCommonMotorSummaryRows(race, sourceMeta) {
	return buildCommonEntryTableRows(race, sourceMeta)
		.map((row) => ({
			frameNo: row.frameNo,
			registrationNo: row.registrationNo,
			racerName: row.racerName,
			playerName: row.racerName,
			motorNo: row.motorNo,
			motorSecondRate: row.motorSecondRate,
			boatNo: row.boatNo,
			boatSecondRate: row.boatSecondRate,
			source: row.source,
			sourceUrl: row.sourceUrl,
			sourceLabel: row.sourceLabel,
		}))
		.filter((row) => row.motorNo || row.motorSecondRate || row.boatNo || row.boatSecondRate);
}

function buildCommonRacerCourseStatsRows(race, sourceMeta) {
	return buildCommonEntryTableRows(race, sourceMeta)
		.map((row) => ({
			raceNo: race.raceNo,
			frameNo: row.frameNo,
			registrationNo: row.registrationNo,
			racerName: row.racerName,
			course: row.frameNo,
			entryRate: "",
			averageStartTiming: row.averageStartTiming,
			firstRate: "",
			secondRate: row.nationalSecondRate,
			thirdRate: "",
			aggregationPeriod: "BOATRACE common official entry snapshot",
			source: row.source,
			sourceUrl: row.sourceUrl,
			sourceLabel: row.sourceLabel,
		}));
}

function buildVenueOfficialSiteProbe(label, url, result) {
	if (result.status === "rejected") {
		return {
			label,
			url,
			status: "http-error",
			warning: result.reason instanceof Error ? result.reason.message : String(result.reason),
		};
	}

	const html = result.value ?? "";
	const $ = load(html);
	const title = compactText($("title").first().text());
	const bodyText = compactText($("body").text());

	return {
		label,
		url,
		status: bodyText || title ? "available" : "not-published",
		title,
		tableCount: $("table").length,
		linkCount: $("a").length,
	};
}

async function fetchVenueOfficialSiteProbes(sources) {
	const settled = await Promise.allSettled(sources.map(([, url]) => fetchHtml(url)));
	return sources.map(([label, url], index) => buildVenueOfficialSiteProbe(label, url, settled[index]));
}

function createVenueSourceStatusFromProbes(probes, extra = {}) {
	const hasAvailableProbe = probes.some((probe) => probe.status === "available");
	return {
		officialSite: hasAvailableProbe ? "available" : "pending",
		...extra,
	};
}

function createVenueWarningsFromProbes(probes) {
	return probes
		.filter((probe) => probe.status === "http-error")
		.map((probe) => `${probe.label}: ${probe.warning ?? "official site fetch failed"}`);
}

function buildEdogawaWaterStrategy(race, sourceMeta) {
	const weather = normalizeVenueWeatherCondition(race?.weatherActual, sourceMeta);
	const points = [
		"潮・風・波を枠評価より先に確認",
		"展示で旋回後の押しと出足を確認",
		"当地経験と波乗り適性を補正材料にする",
	];

	return {
		raceNo: race.raceNo,
		observedAt: weather?.observedAt ?? "",
		tideState: "",
		tideDirection: "",
		windDirection: weather?.windDirection ?? "",
		windLabel: weather?.windDirectionText ?? weather?.windDirection ?? "",
		windSpeed: weather?.windSpeed ?? "",
		waveHeight: weather?.waveHeight ?? "",
		flowSpeed: readRaceString(race?.weatherActual?.flowSpeed ?? race?.weatherActual?.currentSpeed),
		waterTemperature: weather?.waterTemperature ?? "",
		temperature: weather?.temperature ?? "",
		strategyPoints: points,
		rawSummary: "Official weather values are preserved from the BOATRACE common feed; Edogawa official page availability is tracked separately.",
		sourceUrl: sourceMeta.sourceUrl,
		source: sourceMeta.source,
		sourceLabel: sourceMeta.sourceLabel,
	};
}

function createEdogawaRaceExtra(race) {
	const sourceMeta = {
		source: EDOGAWA_SOURCE,
		sourceUrl: EDOGAWA_RACE_INDEX_URL,
		sourceLabel: "\u6c5f\u6238\u5ddd\u516c\u5f0f",
	};
	const entryTable = buildCommonEntryTableRows(race, sourceMeta);
	const motorSummary = buildCommonMotorSummaryRows(race, { ...sourceMeta, sourceUrl: EDOGAWA_MOTOR_DATA_URL });
	const racerCourseStats = buildCommonRacerCourseStatsRows(race, sourceMeta);
	const waterStrategy = buildEdogawaWaterStrategy(race, sourceMeta);

	return {
		raceNo: race.raceNo,
		status: entryTable.length ? "available" : "waiting",
		source: EDOGAWA_SOURCE,
		sourceType: "venue-official-site+boatrace-common-entry",
		entryTable,
		motorSummary,
		edogawaRacerCourseStats: racerCourseStats,
		edogawaWaterStrategy: waterStrategy,
		sourceStatus: {
			entryTable: entryTable.length ? "available" : "pending",
			officialBeforeInfo: "available",
			motorSummary: motorSummary.length ? "available" : "pending",
			edogawaRacerCourseStats: racerCourseStats.length ? "available" : "pending",
			edogawaWaterStrategy: "available",
			flowSpeed: waterStrategy.flowSpeed ? "available" : "pending",
		},
	};
}

async function createEdogawaVenue(feed, date) {
	const venue = findVenue(feed, EDOGAWA_VENUE_NAME);
	if (!venue) {
		return null;
	}

	const probes = await fetchVenueOfficialSiteProbes([
		["raceIndex", EDOGAWA_RACE_INDEX_URL],
		["scoreRate", EDOGAWA_SCORE_RATE_URL],
		["motorLottery", EDOGAWA_MOTOR_LOTTERY_URL],
		["motorData", EDOGAWA_MOTOR_DATA_URL],
		["boatData", EDOGAWA_BOAT_DATA_URL],
	]);
	const races = getRaceList(venue).map(createEdogawaRaceExtra);
	const sourceStatus = createVenueSourceStatusFromProbes(probes, {
		entryTable: races.some((race) => race.entryTable.length) ? "available" : "pending",
		officialBeforeInfo: races.some((race) => race.sourceStatus.officialBeforeInfo === "available") ? "available" : "pending",
		motorSummary: races.some((race) => race.motorSummary.length) ? "available" : "pending",
		scoreRanking: "pending",
		motorLotteryAndPrecheck: "pending",
		racerCourseStats: races.some((race) => race.edogawaRacerCourseStats.length) ? "available" : "pending",
		edogawaWaterStrategy: "available",
	});

	return {
		venueCode: String(venue.venueCode ?? "03").padStart(2, "0"),
		venueName: EDOGAWA_VENUE_NAME,
		source: EDOGAWA_SOURCE,
		sourceUrl: EDOGAWA_TOP_URL,
		isAvailable: races.some((race) => race.status === "available"),
		status: races.some((race) => race.status === "available") ? "available" : "waiting",
		officialTargetDate: date,
		officialDisplayMode: "today",
		officialSiteProbes: probes,
		sourceStatus,
		warnings: createVenueWarningsFromProbes(probes),
		races,
	};
}

function createGamagoriRaceExtra(race) {
	const sourceMeta = {
		source: GAMAGORI_SOURCE,
		sourceUrl: GAMAGORI_DATA_URL,
		sourceLabel: "\u84b2\u90e1\u516c\u5f0f",
	};
	const entryTable = buildCommonEntryTableRows(race, sourceMeta);
	const motorSummary = buildCommonMotorSummaryRows(race, sourceMeta);
	const courseStats = buildCommonRacerCourseStatsRows(race, sourceMeta);
	const originalExhibition = buildOfficialBeforeInfoExhibitionRows(race).map((row) => ({
		...row,
		source: GAMAGORI_SOURCE,
		sourceUrl: GAMAGORI_SP_TOP_URL,
		sourceLabel: "\u84b2\u90e1\u516c\u5f0f\u30fb\u5c55\u793a\u60c5\u5831",
	}));
	const startExhibition = buildOfficialBeforeInfoStartExhibitionRows(race, originalExhibition).map((row) => ({
		...row,
		source: GAMAGORI_SOURCE,
		sourceUrl: GAMAGORI_SP_TOP_URL,
		sourceLabel: "\u84b2\u90e1\u516c\u5f0f\u30fb\u30b9\u30bf\u30fc\u30c8\u5c55\u793a",
	}));

	return {
		raceNo: race.raceNo,
		status: entryTable.length ? "available" : "waiting",
		source: GAMAGORI_SOURCE,
		sourceType: "venue-official-site+boatrace-common-entry",
		entryTable,
		originalExhibition,
		startExhibition,
		motorSummary,
		gamagoriCourseStats: courseStats,
		sourceStatus: {
			entryTable: entryTable.length ? "available" : "pending",
			officialBeforeInfo: "available",
			startExhibition: startExhibition.length ? "available" : "pending",
			originalExhibition: originalExhibition.length ? "available" : "pending",
			motorSummary: motorSummary.length ? "available" : "pending",
			gamagoriCourseStats: courseStats.length ? "available" : "pending",
		},
	};
}

async function createGamagoriVenue(feed, date) {
	const venue = findVenue(feed, GAMAGORI_VENUE_NAME);
	if (!venue) {
		return null;
	}

	const probes = await fetchVenueOfficialSiteProbes([
		["spTop", GAMAGORI_SP_TOP_URL],
		["data", GAMAGORI_DATA_URL],
		["help", GAMAGORI_HELP_URL],
		["pdf", GAMAGORI_PDF_URL],
		["history", GAMAGORI_HISTORY_URL],
	]);
	const races = getRaceList(venue).map(createGamagoriRaceExtra);
	const sourceStatus = createVenueSourceStatusFromProbes(probes, {
		entryTable: races.some((race) => race.entryTable.length) ? "available" : "pending",
		officialBeforeInfo: races.some((race) => race.sourceStatus.officialBeforeInfo === "available") ? "available" : "pending",
		startExhibition: races.some((race) => race.startExhibition.length) ? "available" : "pending",
		originalExhibition: races.some((race) => race.originalExhibition.length) ? "available" : "pending",
		motorSummary: races.some((race) => race.motorSummary.length) ? "available" : "pending",
		courseSummary: races.some((race) => race.gamagoriCourseStats.length) ? "available" : "pending",
		demeRanking: "pending",
	});

	return {
		venueCode: String(venue.venueCode ?? "07").padStart(2, "0"),
		venueName: GAMAGORI_VENUE_NAME,
		source: GAMAGORI_SOURCE,
		sourceUrl: GAMAGORI_TOP_URL,
		isAvailable: races.some((race) => race.status === "available"),
		status: races.some((race) => race.status === "available") ? "available" : "waiting",
		officialTargetDate: date,
		officialDisplayMode: "today",
		officialSiteProbes: probes,
		sourceStatus,
		warnings: createVenueWarningsFromProbes(probes),
		races,
	};
}

function parseShimonosekiWaterSurfaceInfo(html) {
	const $ = load(html);
	const lines = readCleanLines($("body"));
	const bodyText = compactText(lines.join(" "));
	const featureIndex = lines.findIndex((line) => line.includes("\u6c34\u9762\u7279\u6027"));
	const recentIndex = lines.findIndex((line) => line.includes("\u6700\u8fd1\u306e\u30dc\u30fc\u30c8\u30ec\u30fc\u30b9\u5834\u30c7\u30fc\u30bf"));
	const courseIndex = lines.findIndex((line) => line.includes("\u9032\u5165\u30b3\u30fc\u30b9\u5225") || line.includes("\u30b3\u30fc\u30b9\u5225"));

	const featureSummary = featureIndex >= 0
		? compactText(lines.slice(featureIndex + 1, featureIndex + 5).filter((line) => !line.includes("\u30c7\u30fc\u30bf\u30d5\u30a1\u30a4\u30eb")).join(" "))
		: "";
	const courseSummary = courseIndex >= 0
		? compactText(lines.slice(courseIndex, courseIndex + 4).join(" "))
		: "";
	const surfaceSummary = featureSummary || compactText(bodyText.slice(0, 220));

	if (!surfaceSummary && !courseSummary && recentIndex < 0) {
		return null;
	}

	return {
		surfaceSummary,
		featureSummary,
		courseSummary,
		source: SHIMONOSEKI_SOURCE,
		sourceUrl: SHIMONOSEKI_WATER_SURFACE_URL,
		sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u6c34\u9762\u7279\u6027",
	};
}

function parseShimonosekiRaceNo(value) {
	const match = compactText(value).match(/(\d{1,2})/);
	const raceNo = match ? Number.parseInt(match[1], 10) : null;
	return raceNo && raceNo >= 1 && raceNo <= 12 ? raceNo : null;
}

function parseShimonosekiRaceList(html) {
	const $ = load(html);
	return $("table").toArray().map((table, index) => {
		const rows = $(table).find("tr").toArray();
		const raceNo = parseShimonosekiRaceNo(readCellText($, $(rows[0]).children("td,th").first())) ?? index + 1;
		const entries = rows.slice(1).map((row) => {
			const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
			return {
				frameNo: parseFrameNo(cells[0]) ?? null,
				playerName: cells[1] ?? "",
			};
		}).filter((row) => row.frameNo || row.playerName).slice(0, 6);
		return {
			raceNo,
			entries,
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_RACE_INDEX_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u30ec\u30fc\u30b9\u4e00\u89a7",
		};
	}).filter((row) => row.entries.length > 0);
}

function parseShimonosekiTimerank(html) {
	const $ = load(html);
	const rows = [];
	$("table").first().find("tr").slice(2).each((_, row) => {
		const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 7 || !/^\d+$/.test(cells[0])) {
			return;
		}
		const profile = cells[1].match(/^([^/]+)\/(\d{4})\/(.+?)([^\\s]+)$/);
		rows.push({
			rank: cells[0],
			className: profile?.[1] ?? "",
			registrationNo: profile?.[2] ?? "",
			branchAndName: cells[1],
			playerName: profile?.[4] ?? cells[1],
			motorNo: cells[2],
			motorSecondRate: cells[3],
			boatNo: cells[4],
			boatSecondRate: cells[5],
			preinspectionTime: cells[6],
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_TIMERANK_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u524d\u691c\u30bf\u30a4\u30e0",
		});
	});
	return rows;
}

function parseShimonosekiScoreRanking(html) {
	const $ = load(html);
	const rows = [];
	const trList = $("table").first().find("tr").toArray();
	for (let index = 2; index < trList.length; index += 2) {
		const cells = $(trList[index]).children("td,th").toArray().map((cell) => readCellText($, cell));
		const resultsCells = $(trList[index + 1]).children("td,th").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 6 || !/^\d+$/.test(cells[0])) {
			continue;
		}
		rows.push({
			rank: cells[0],
			profile: cells[1],
			scoreRate: cells[2],
			score: cells[3],
			deduction: cells[4],
			starts: cells[5],
			seriesResults: resultsCells[0] ?? "",
			condition: resultsCells[1] ?? "",
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_SCORE_RANK_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u5f97\u70b9\u7387\u30e9\u30f3\u30ad\u30f3\u30b0",
		});
	}
	return rows.slice(0, 30);
}

function parseShimonosekiRacerCourseStats(html) {
	const $ = load(html);
	const rows = [];
	$("table").first().find("tr").slice(1).each((_, row) => {
		const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 10 || !parseFrameNo(cells[0])) {
			return;
		}
		rows.push({
			frameNo: parseFrameNo(cells[0]),
			course: cells[1],
			entryRate: cells[2],
			averageStartTiming: cells[3],
			firstRate: cells[4],
			secondRate: cells[5],
			thirdRate: cells[6],
			fourthRate: cells[7],
			fifthRate: cells[8],
			sixthRate: cells[9],
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_RACER_COURSE_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u9032\u5165\u30b3\u30fc\u30b9\u5225\u9078\u624b\u6210\u7e3e",
		});
	});
	return rows;
}

function parseShimonosekiCurrentSeriesStats(html) {
	const $ = load(html);
	const tables = $("table").toArray();
	const courseRows = [];
	$(tables[0]).find("tr").slice(2).each((_, row) => {
		const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 8) {
			return;
		}
		courseRows.push({
			dayLabel: cells[0],
			course: cells[1],
			firstCount: cells[2],
			secondCount: cells[3],
			thirdCount: cells[4],
			fourthCount: cells[5],
			fifthCount: cells[6],
			sixthCount: cells[7],
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_CURRENT_SERIES_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u4eca\u7bc0\u30b3\u30fc\u30b9\u6210\u7e3e",
		});
	});
	const winningRows = [];
	$(tables[1]).find("tr").slice(1).each((_, row) => {
		const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 7) {
			return;
		}
		winningRows.push({
			dayLabel: cells[0],
			nige: cells[1],
			makuri: cells[2],
			sashi: cells[3],
			makuriSashi: cells[4],
			nuki: cells[5],
			megumare: cells[6],
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_CURRENT_SERIES_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u4eca\u7bc0\u6c7a\u307e\u308a\u624b",
		});
	});
	return { courseRows, winningRows };
}

function parseShimonosekiResultList(html) {
	const $ = load(html);
	return $("table").first().find("tr").slice(2).map((_, row) => {
		const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
		return {
			raceNo: parseShimonosekiRaceNo(cells[0]),
			trifecta: cells[1] ?? "",
			trifectaPayout: cells[2] ?? "",
			note: cells[3] ?? "",
			exacta: cells[4] ?? "",
			exactaPayout: cells[5] ?? "",
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_RESULT_LIST_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u30ec\u30fc\u30b9\u7d50\u679c",
		};
	}).get().filter((row) => row.raceNo || row.trifecta || row.exacta).slice(0, 12);
}

function parseShimonosekiPdfSources(html) {
	const $ = load(html);
	return $("a[href]").toArray().map((anchor) => {
		const href = $(anchor).attr("href") || "";
		if (!href.toLowerCase().includes(".pdf")) {
			return null;
		}
		return {
			label: readCellText($, anchor),
			sourceUrl: new URL(href, SHIMONOSEKI_TOP_URL).toString(),
			source: SHIMONOSEKI_SOURCE,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0fPDF\u30bd\u30fc\u30b9",
		};
	}).filter(Boolean);
}

function parseShimonosekiDataRanking(html, config) {
	const $ = load(html);
	const rows = [];
	$("table").first().find("tr").slice(config.skipRows ?? 1).each((_, row) => {
		const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
		if (cells.length < config.minCells) {
			return;
		}
		const item = config.map(cells);
		if (item) {
			rows.push({ ...item, source: SHIMONOSEKI_SOURCE, sourceUrl: config.sourceUrl, sourceLabel: config.sourceLabel });
		}
	});
	return rows.slice(0, config.limit ?? 60);
}

function parseShimonosekiDemeAndPayout(html) {
	const $ = load(html);
	const tables = $("table").toArray();
	const demeRanking = [];
	for (const table of tables.slice(0, 4)) {
		$(table).find("tr").slice(1).each((_, row) => {
			const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
			if (cells.length >= 4) {
				demeRanking.push({
					rank: cells[0],
					combination: cells[1],
					shareRate: cells[2],
					averagePayout: cells[3],
					source: SHIMONOSEKI_SOURCE,
					sourceUrl: SHIMONOSEKI_DEME_URL,
					sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u51fa\u76ee\u30c7\u30fc\u30bf",
				});
			}
		});
	}
	const highPayoutRanking = [];
	for (const table of tables.slice(4, 6)) {
		$(table).find("tr").slice(1).each((_, row) => {
			const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
			if (cells.length >= 11) {
				highPayoutRanking.push({
					rank: cells[0],
					payout: cells[1],
					date: cells[2],
					grade: cells[3],
					raceNo: cells[4],
					combination: cells[5],
					popularity: cells[6],
					firstName: cells[7],
					firstCourse: cells[8],
					secondName: cells[9],
					secondCourse: cells[10],
					thirdName: cells[11] ?? "",
					thirdCourse: cells[12] ?? "",
					source: SHIMONOSEKI_SOURCE,
					sourceUrl: SHIMONOSEKI_DEME_URL,
					sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u9ad8\u914d\u5f53\u30e9\u30f3\u30ad\u30f3\u30b0",
				});
			}
		});
	}
	return { demeRanking: demeRanking.slice(0, 40), highPayoutRanking: highPayoutRanking.slice(0, 20) };
}

function parseShimonosekiTideTable(html, date) {
	const $ = load(html);
	const targetDate = String(date ?? "").replaceAll("-", "/");
	const rows = [];
	$("table").each((_, table) => {
		$(table).find("tr").slice(2).each((__, row) => {
			const cells = $(row).children("td,th").toArray().map((cell) => readCellText($, cell));
			if (cells.length >= 5) {
				rows.push({
					date: cells[0],
					lowTideTime: cells[1],
					lowTideLevel: cells[2],
					highTideTime: cells[3],
					highTideLevel: cells[4],
					source: SHIMONOSEKI_SOURCE,
					sourceUrl: SHIMONOSEKI_TIDE_URL,
					sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u6f6e\u898b\u8868",
				});
			}
		});
	});
	return rows.find((row) => row.date === targetDate) ?? rows[0] ?? null;
}

function createShimonosekiRaceExtra(race) {
	const sourceMeta = {
		source: SHIMONOSEKI_SOURCE,
		sourceUrl: SHIMONOSEKI_RACE_INDEX_URL,
		sourceLabel: "\u4e0b\u95a2\u516c\u5f0f",
	};
	const entryTable = buildCommonEntryTableRows(race, sourceMeta);
	const motorSummary = buildCommonMotorSummaryRows(race, { ...sourceMeta, sourceUrl: SHIMONOSEKI_MOTOR_DATA_URL });
	const racerCourseStats = buildCommonRacerCourseStatsRows(race, sourceMeta);
	const officialBeforeInfo = buildOfficialBeforeInfoForRace(race);
	const originalExhibition = buildOfficialBeforeInfoExhibitionRows(race).map((row) => ({
		...row,
		source: SHIMONOSEKI_SOURCE,
		sourceUrl: SHIMONOSEKI_RACE_INDEX_URL,
		sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u76f4\u524d\u60c5\u5831",
	}));
	const startExhibition = buildOfficialBeforeInfoStartExhibitionRows(race, originalExhibition).map((row) => ({
		...row,
		source: SHIMONOSEKI_SOURCE,
		sourceUrl: SHIMONOSEKI_RACE_INDEX_URL,
		sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u30b9\u30bf\u30fc\u30c8\u5c55\u793a",
	}));
	const weatherCondition = normalizeVenueWeatherCondition(race?.weatherActual, {
		source: SHIMONOSEKI_SOURCE,
		sourceUrl: SHIMONOSEKI_RACE_INDEX_URL,
		sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u6c34\u9762\u6c17\u8c61",
	});

	return {
		raceNo: race.raceNo,
		status: entryTable.length || officialBeforeInfo.status === "available" ? "available" : "waiting",
		source: SHIMONOSEKI_SOURCE,
		sourceType: "venue-official-site+boatrace-common-entry",
		entryTable,
		officialBeforeInfo: {
			...officialBeforeInfo,
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_RACE_INDEX_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u76f4\u524d\u30c7\u30fc\u30bf",
			exhibitionRows: originalExhibition.length ? originalExhibition : officialBeforeInfo.exhibitionRows,
			startExhibition: startExhibition.length ? startExhibition : officialBeforeInfo.startExhibition,
			weatherCondition: weatherCondition ?? officialBeforeInfo.weatherCondition,
		},
		startExhibition,
		originalExhibition,
		motorSummary,
		shimonosekiRacerCourseStats: racerCourseStats,
		weatherCondition,
		sourceStatus: {
			entryTable: entryTable.length ? "available" : "pending",
			officialBeforeInfo: officialBeforeInfo.status === "available" ? "available" : "pending",
			startExhibition: startExhibition.length ? "available" : "pending",
			originalExhibition: originalExhibition.length ? "available" : "pending",
			motorSummary: motorSummary.length ? "available" : "pending",
			shimonosekiRacerCourseStats: racerCourseStats.length ? "available" : "pending",
			weatherCondition: weatherCondition ? "available" : "pending",
		},
	};
}

async function createShimonosekiVenue(feed, date) {
	const venue = findVenue(feed, SHIMONOSEKI_VENUE_NAME);
	if (!venue) {
		return null;
	}

	const sourceRequests = [
		["raceList", SHIMONOSEKI_RACE_INDEX_URL],
		["timerank", SHIMONOSEKI_TIMERANK_URL],
		["scoreRanking", SHIMONOSEKI_SCORE_RANK_URL],
		["racerCourseStats", SHIMONOSEKI_RACER_COURSE_URL],
		["currentSeries", SHIMONOSEKI_CURRENT_SERIES_URL],
		["resultList", SHIMONOSEKI_RESULT_LIST_URL],
		["pdfSources", SHIMONOSEKI_PDF_URL],
		["motorData", SHIMONOSEKI_MOTOR_DATA_URL],
		["boatData", SHIMONOSEKI_BOAT_DATA_URL],
		["demeRanking", SHIMONOSEKI_DEME_URL],
		["tideTable", SHIMONOSEKI_TIDE_URL],
		["waterSurface", SHIMONOSEKI_WATER_SURFACE_URL],
	];
	const [sourceResults, probes] = await Promise.allSettled([
		Promise.allSettled(sourceRequests.map(([, url]) => fetchHtml(url))),
		fetchVenueOfficialSiteProbes([
			["top", SHIMONOSEKI_TOP_URL],
			["spTop", SHIMONOSEKI_SP_TOP_URL],
			...sourceRequests,
		]),
	]);
	const htmlByKey = new Map();
	const sourceSettled = sourceResults.status === "fulfilled" ? sourceResults.value : [];
	sourceRequests.forEach(([key], index) => {
		const result = sourceSettled[index];
		if (result?.status === "fulfilled") {
			htmlByKey.set(key, result.value);
		}
	});
	const officialSiteProbes = probes.status === "fulfilled" ? probes.value : [];
	const currentSeriesStats = htmlByKey.has("currentSeries")
		? parseShimonosekiCurrentSeriesStats(htmlByKey.get("currentSeries"))
		: { courseRows: [], winningRows: [] };
	const demeAndPayout = htmlByKey.has("demeRanking")
		? parseShimonosekiDemeAndPayout(htmlByKey.get("demeRanking"))
		: { demeRanking: [], highPayoutRanking: [] };
	const commonData = {
		seriesIndex: {
			title: SHIMONOSEKI_VENUE_NAME,
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: SHIMONOSEKI_SP_TOP_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u30b7\u30ea\u30fc\u30ba\u30a4\u30f3\u30c7\u30c3\u30af\u30b9",
		},
		entryRacers: [],
		seriesOutlook: null,
		raceList: htmlByKey.has("raceList") ? parseShimonosekiRaceList(htmlByKey.get("raceList")) : [],
		resultList: htmlByKey.has("resultList") ? parseShimonosekiResultList(htmlByKey.get("resultList")) : [],
		pdfSources: htmlByKey.has("pdfSources") ? parseShimonosekiPdfSources(htmlByKey.get("pdfSources")) : [],
		motorLotteryAndPrecheck: htmlByKey.has("timerank") ? parseShimonosekiTimerank(htmlByKey.get("timerank")) : [],
		scoreRanking: htmlByKey.has("scoreRanking") ? parseShimonosekiScoreRanking(htmlByKey.get("scoreRanking")) : [],
		racerCourseStats: htmlByKey.has("racerCourseStats") ? parseShimonosekiRacerCourseStats(htmlByKey.get("racerCourseStats")) : [],
		currentSeriesCourseStats: currentSeriesStats.courseRows,
		currentSeriesWinningMethods: currentSeriesStats.winningRows,
		motorRanking: htmlByKey.has("motorData") ? parseShimonosekiDataRanking(htmlByKey.get("motorData"), {
			minCells: 7,
			sourceUrl: SHIMONOSEKI_MOTOR_DATA_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u30e2\u30fc\u30bf\u30fc\u30c7\u30fc\u30bf",
			map: (cells) => /^\d+$/.test(cells[0]) ? { rank: cells[0], previousRank: cells[1], motorNo: cells[2], secondRate: cells[3], winRate: cells[4], finalCount: cells[5], championshipCount: cells[6] } : null,
		}) : [],
		boatData: htmlByKey.has("boatData") ? parseShimonosekiDataRanking(htmlByKey.get("boatData"), {
			minCells: 9,
			sourceUrl: SHIMONOSEKI_BOAT_DATA_URL,
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u30dc\u30fc\u30c8\u30c7\u30fc\u30bf",
			map: (cells) => /^\d+$/.test(cells[0]) ? { boatNo: cells[0], secondRate: cells[1], winRate: cells[2], firstCount: cells[3], secondCount: cells[4], thirdCount: cells[5], starts: cells[6], finalCount: cells[7], championshipCount: cells[8] } : null,
		}) : [],
		demeRanking: demeAndPayout.demeRanking,
		highPayoutRanking: demeAndPayout.highPayoutRanking,
		waterSurface: htmlByKey.has("waterSurface") ? parseShimonosekiWaterSurfaceInfo(htmlByKey.get("waterSurface")) : null,
		tideTable: htmlByKey.has("tideTable") ? parseShimonosekiTideTable(htmlByKey.get("tideTable"), date) : null,
		strategyBookSource: {
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: "https://www.boatrace-shimonoseki.jp/sp/index.php?page=datafile-kouryaku_book",
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u653b\u7565\u30d6\u30c3\u30af",
		},
		strategyVideoSource: {
			source: SHIMONOSEKI_SOURCE,
			sourceUrl: "https://www.boatrace-shimonoseki.jp/sp/index.php?page=datafile-shimonoseki_video",
			sourceLabel: "\u4e0b\u95a2\u516c\u5f0f\u30fb\u653b\u7565\u52d5\u753b",
		},
	};
	const entryRacers = new Map();
	for (const row of commonData.raceList) {
		for (const entry of row.entries) {
			if (entry.playerName) {
				entryRacers.set(entry.playerName, entry);
			}
		}
	}
	commonData.entryRacers = Array.from(entryRacers.values()).slice(0, 60);
	const races = getRaceList(venue).map((race) => {
		const raceExtra = createShimonosekiRaceExtra(race);
		const resultSummary = commonData.resultList.find((row) => Number(row.raceNo) === Number(race.raceNo)) ?? null;
		return {
			...raceExtra,
			shimonosekiRacerCourseStats: commonData.racerCourseStats,
			resultSummary,
			sourceStatus: {
				...raceExtra.sourceStatus,
				previousRaceAndParts: "pending",
				resultSummary: resultSummary ? "available" : "pending",
			},
			warnings: [],
		};
	});
	const sourceStatus = createVenueSourceStatusFromProbes(officialSiteProbes, {
		entryTable: races.some((race) => race.entryTable.length) ? "available" : "pending",
		officialBeforeInfo: races.some((race) => race.sourceStatus.officialBeforeInfo === "available") ? "available" : "pending",
		startExhibition: races.some((race) => race.startExhibition.length) ? "available" : "pending",
		originalExhibition: races.some((race) => race.originalExhibition.length) ? "available" : "pending",
		motorSummary: races.some((race) => race.motorSummary.length) ? "available" : "pending",
		waterSurfaceInfo: commonData.waterSurface ? "available" : "pending",
		waterSurface: commonData.waterSurface ? "available" : "pending",
		weatherCondition: races.some((race) => race.weatherCondition) ? "available" : "pending",
		seriesIndex: commonData.seriesIndex ? "available" : "pending",
		entryRacers: commonData.entryRacers.length ? "available" : "pending",
		seriesOutlook: "pending",
		raceList: commonData.raceList.length ? "available" : "pending",
		resultList: commonData.resultList.length ? "available" : "pending",
		pdfSources: commonData.pdfSources.length ? "available" : "pending",
		motorLotteryAndPrecheck: commonData.motorLotteryAndPrecheck.length ? "available" : "pending",
		scoreRanking: commonData.scoreRanking.length ? "available" : "pending",
		racerCourseStats: commonData.racerCourseStats.length ? "available" : "pending",
		currentSeriesCourseStats: commonData.currentSeriesCourseStats.length ? "available" : "pending",
		currentSeriesWinningMethods: commonData.currentSeriesWinningMethods.length ? "available" : "pending",
		motorRanking: commonData.motorRanking.length ? "available" : "pending",
		motorData: commonData.motorRanking.length ? "available" : "pending",
		motorHistory: "not-supported",
		boatData: commonData.boatData.length ? "available" : "pending",
		boatHistory: "not-supported",
		demeRanking: commonData.demeRanking.length ? "available" : "pending",
		highPayoutRanking: commonData.highPayoutRanking.length ? "available" : "pending",
		tideTable: commonData.tideTable ? "available" : "pending",
		strategyBookSource: "available",
		strategyVideoSource: "available",
	});

	return {
		venueCode: String(venue.venueCode ?? "19").padStart(2, "0"),
		venueName: SHIMONOSEKI_VENUE_NAME,
		source: SHIMONOSEKI_SOURCE,
		sourceUrl: SHIMONOSEKI_TOP_URL,
		isAvailable: races.some((race) => race.status === "available"),
		status: races.some((race) => race.status === "available") ? "available" : "waiting",
		officialTargetDate: date,
		officialDisplayMode: "today",
		officialSiteProbes,
		sourceStatus,
		warnings: createVenueWarningsFromProbes(officialSiteProbes),
		waterSurfaceInfo: commonData.waterSurface,
		tideInfo: commonData.tideTable,
		...commonData,
		races,
	};
}

function mergeVenueWeatherCondition(baseWeather, overlayWeather) {
	const base = normalizeVenueWeatherCondition(baseWeather);
	const overlay = normalizeVenueWeatherCondition(overlayWeather);

	if (!base) {
		return overlay;
	}

	if (!overlay) {
		return base;
	}

	// Do not mix measurements or overwrite a known race snapshot with unclassified venue weather.
	if (base.weatherKind === "race-beforeinfo" && overlay.weatherKind !== "race-beforeinfo") return base;
	if (overlay.weatherKind === "result") return base;
	if (base.weatherKind === "race-beforeinfo" && overlay.weatherKind === "race-beforeinfo") return base;
	return overlay;
}

function buildOfficialBeforeInfoForRace(race) {
	const exhibitionRows = buildOfficialBeforeInfoExhibitionRows(race);
	const startExhibition = buildOfficialBeforeInfoStartExhibitionRows(race, exhibitionRows);
	const scoreQuickLook = buildOfficialBeforeInfoScoreQuickLookRows(race);
	const weatherActual = race?.weatherActual ?? null;
	const weatherCondition = normalizeVenueWeatherCondition(weatherActual, {
		source: BOATRACE_OFFICIAL_SOURCE,
		sourceLabel: "BOATRACE official weather",
	});
	const hasAny = exhibitionRows.length > 0 || startExhibition.length > 0 || scoreQuickLook.length > 0 || Boolean(weatherActual);

	return {
		status: hasAny ? "available" : "waiting",
		source: BOATRACE_OFFICIAL_SOURCE,
		exhibitionRows,
		startExhibition,
		scoreQuickLook,
		weatherActual,
		weatherCondition,
	};
}

function createOfficialBeforeInfoVenues(feed) {
	if (!feed || !Array.isArray(feed.venues)) {
		return [];
	}

	return feed.venues.map((venue) => {
		const races = getRaceList(venue).map((race) => {
			const officialBeforeInfo = buildOfficialBeforeInfoForRace(race);

			return {
				raceNo: race.raceNo,
				status: "available",
				source: BOATRACE_OFFICIAL_SOURCE,
				sourceType: "boatrace-official-beforeinfo",
				officialBeforeInfo,
				weatherCondition: officialBeforeInfo.weatherCondition,
			};
		});

		return {
			venueCode: String(venue.venueCode ?? ""),
			venueName: venue.venueName,
			source: BOATRACE_OFFICIAL_SOURCE,
			isAvailable: races.some((race) => race.officialBeforeInfo?.status === "available"),
			status: races.some((race) => race.officialBeforeInfo?.status === "available") ? "available" : "waiting-official-beforeinfo",
			note: "BOATRACE公式の直前情報・スタート展示・得点率早見を別枠で保持",
			races,
		};
	});
}

function mergeVenueRaceRecords(baseRaces, overlayRaces) {
	const raceMap = new Map((Array.isArray(baseRaces) ? baseRaces : []).map((race) => [Number(race?.raceNo), race]));

	for (const race of Array.isArray(overlayRaces) ? overlayRaces : []) {
		const raceNo = Number(race?.raceNo);
		if (!Number.isFinite(raceNo)) {
			continue;
		}

		const existing = raceMap.get(raceNo) ?? { raceNo };
		raceMap.set(raceNo, {
			...existing,
			...race,
			officialBeforeInfo: mergeOfficialBeforeInfo(existing.officialBeforeInfo, race?.officialBeforeInfo),
			weatherCondition: mergeVenueWeatherCondition(existing.weatherCondition, race?.weatherCondition),
		});
	}

	return Array.from(raceMap.values()).sort((left, right) => Number(left.raceNo) - Number(right.raceNo));
}

function mergeRowsByFrame(baseRows, overlayRows) {
	const rowMap = new Map();

	for (const row of Array.isArray(baseRows) ? baseRows : []) {
		const frameNo = readRaceFrameNo(row?.frameNo);
		if (frameNo) {
			rowMap.set(frameNo, row);
		}
	}

	for (const row of Array.isArray(overlayRows) ? overlayRows : []) {
		const frameNo = readRaceFrameNo(row?.frameNo);
		if (!frameNo) {
			continue;
		}

		const existing = rowMap.get(frameNo) ?? { frameNo };
		const merged = { ...existing };

		for (const [key, value] of Object.entries(row ?? {})) {
			if (value === undefined || value === null) {
				continue;
			}

			if (Array.isArray(value)) {
				merged[key] = value.length > 0 ? value : (Array.isArray(existing[key]) ? existing[key] : []);
				continue;
			}

			if (typeof value === "string") {
				merged[key] = value !== "" ? value : (typeof existing[key] === "string" ? existing[key] : "");
				continue;
			}

			merged[key] = value;
		}

		rowMap.set(frameNo, merged);
	}

	return Array.from(rowMap.values()).sort((left, right) => left.frameNo - right.frameNo);
}

function mergeOfficialBeforeInfo(baseInfo, overlayInfo) {
	if (!baseInfo) {
		return overlayInfo ?? null;
	}

	if (!overlayInfo) {
		return baseInfo;
	}

	return {
		...baseInfo,
		...overlayInfo,
		// Keep actual common feed and venue observations separate when the overlay is empty or forecast-only.
		exhibitionRows: mergeRowsByFrame(baseInfo.exhibitionRows, overlayInfo.exhibitionRows),
		startExhibition: mergeRowsByFrame(baseInfo.startExhibition, (overlayInfo.startExhibition ?? []).filter(row => row.startExhibitionKind !== "forecast")),
		scoreQuickLook: mergeRowsByFrame(baseInfo.scoreQuickLook, overlayInfo.scoreQuickLook),
		weatherActual: overlayInfo.weatherActual ?? baseInfo.weatherActual,
		weatherCondition: mergeVenueWeatherCondition(baseInfo.weatherCondition, overlayInfo.weatherCondition),
	};
}

function mergeVenueRecord(baseVenue, overlayVenue) {
	if (!baseVenue) {
		return overlayVenue;
	}

	if (!overlayVenue) {
		return baseVenue;
	}

	return {
		...baseVenue,
		...overlayVenue,
		races: mergeVenueRaceRecords(baseVenue.races, overlayVenue.races),
	};
}

function normalizeKaratsuCell(value) {
	return compactText(value)
		.replace(/[％%]/g, "%")
		.replace(/[－ー―−]/g, "-");
}

function normalizeKaratsuRacerName(value) {
	return compactText(value)
		.normalize("NFKC")
		.replace(/\s+/g, "");
}

function parseKaratsuIdentityCell(value) {
	const normalized = normalizeKaratsuCell(value);
	const match = normalized.match(/^(\d{4})\s*\/\s*([AB]\d)\s+(.+)$/i);

	if (!match) {
		return {
			registrationNo: "",
			className: "",
			racerName: normalized,
		};
	}

	return {
		registrationNo: match[1],
		className: match[2].toUpperCase(),
		racerName: compactText(match[3]),
	};
}

function isKaratsuNotPublished(html) {
	const text = compactText(html ?? "");
	return text.includes("更新までしばらくお待ちください") || text.includes("予選最終日までの表示");
}

function parseKaratsuBeforeInfo(html) {
	const $ = load(html);
	const heading = $("h1,h2,h3,h4,dt,div,p")
		.toArray()
		.map((element) => ({
			element,
			text: compactText($(element).text()),
		}))
		.find((item) => item.text.includes("水面気象状況"));
	const table = findTableByKeywords($, ["天候", "風向", "風速", "波高", "気温", "水温"]);

	if (!heading && !table) {
		return null;
	}

	let weather = "";
	let windDirection = "";
	let windLabel = "";
	let windSpeed = "";
	let waveHeight = "";
	let temperature = "";
	let waterTemperature = "";

	if (table) {
		$(table)
			.find("tr")
			.each((_, rowElement) => {
				const cells = $(rowElement).children("td,th").toArray();
				if (cells.length < 6) {
					return;
				}

				const firstCell = readCellText($, cells[0]);
				if (firstCell === "天候") {
					return;
				}

				weather = readCellText($, cells[0]);
				const windCell = readCellText($, cells[1]);
				const windMatch = windCell.match(/^(.+?)(?:\((.+)\))?$/);
				windDirection = compactText(windMatch?.[1] ?? windCell);
				windLabel = compactText(windMatch?.[2] ?? "");
				windSpeed = readCellText($, cells[2]);
				waveHeight = readCellText($, cells[3]);
				temperature = readCellText($, cells[4]);
				waterTemperature = readCellText($, cells[5]);
			});
	}

	const updatedAt = compactText(heading?.text ?? "").match(/(\d{1,2}[：:]\d{2})\s*現在/)
		? compactText(heading.text).match(/(\d{1,2}[：:]\d{2})\s*現在/)?.[1]?.replace("：", ":") ?? ""
		: "";
	const bodyText = compactText($("body").text());
	const stableBoardUsed = bodyText.includes("安定板") && bodyText.includes("使用") ? "使用" : "";

	return {
		officialBeforeInfo: {
			status: weather || windDirection || updatedAt ? "available" : "pending",
			source: KARATSU_SOURCE,
			weather,
			windDirection,
			windLabel,
			windSpeed,
			waveHeight,
			temperature,
			waterTemperature,
			stableBoardUsed,
			updatedAt,
		},
		weatherCondition: {
			weather,
			windDirection,
			windDirectionText: windDirection,
			windLabel,
			windSpeed,
			waveHeight,
			temperature,
			airTemperature: temperature,
			waterTemperature,
			observedAt: updatedAt,
			updatedAt,
			source: KARATSU_SOURCE,
			sourceLabel: "Karatsu official cyokuzen weather",
		},
	};
}

function parseKaratsuPreRacePrediction(html) {
	const lines = readCleanLines(load(html)("body"));
	const startIndex = lines.findIndex((line) => line.includes("記者予想（前日）"));
	if (startIndex < 0) {
		return null;
	}

	const endIndex = lines.findIndex((line, index) => index > startIndex && line.includes("JLCデータ予想"));
	const scopedLines = lines.slice(startIndex + 1, endIndex > startIndex ? endIndex : undefined);
	const confidenceLine = scopedLines.find((line) => /\d+%/.test(line)) ?? "";
	const confidence = confidenceLine.match(/(\d+%)/)?.[1] ?? "";
	const entryPrediction = scopedLines.find((line) => /[１２３４５６1-6].*\//.test(line) || /[１-６1-6]\s+[１-６1-6]\s+[１-６1-6]/.test(line)) ?? "";
	const focusIndex = scopedLines.findIndex((line) => line.includes("フォーカス"));
	const commentIndex = scopedLines.findIndex((line) => line.includes("コメント"));
	const focusBets = focusIndex >= 0
		? scopedLines
			.slice(focusIndex + 1, commentIndex > focusIndex ? commentIndex : focusIndex + 3)
			.map((line) => compactText(line.replace(/\s+/g, "")))
			.filter(Boolean)
		: [];
	const comment = commentIndex >= 0
		? compactText(scopedLines.slice(commentIndex + 1).join(" "))
		: compactText(scopedLines.filter((line) => !line.includes("進入") && !line.includes("自信度") && !line.includes("フォーカス") && !/^\d+%$/.test(line)).join(" "));

	const jlcStartIndex = endIndex;
	if (jlcStartIndex < 0) {
		return confidence || focusBets.length || comment || entryPrediction ? {
			entryPrediction,
			confidence,
			focusBets,
			comment,
			source: KARATSU_SOURCE,
		} : null;
	}

	const jlcEndIndex = lines.findIndex((line, index) => index > jlcStartIndex && (line.includes("左右にスワイプ") || line.includes("今節出場選手のマル得情報") || line === "OK"));
	const jlcLines = lines.slice(jlcStartIndex + 1, jlcEndIndex > jlcStartIndex ? jlcEndIndex : undefined);
	const jlcConfidence = (jlcLines.find((line) => /\d+%/.test(line)) ?? "").match(/(\d+%)/)?.[1] ?? "";
	const jlcEntryPrediction = jlcLines.find((line) => /[１２３４５６1-6].*[１２３４５６1-6]/.test(line)) ?? "";
	const jlcFocusIndex = jlcLines.findIndex((line) => line.includes("フォーカス"));
	const jlcFocusBets = jlcFocusIndex >= 0
		? jlcLines
			.slice(jlcFocusIndex + 1)
			.map((line) => compactText(line.replace(/\s+/g, "")))
			.filter((line) => line.includes("-") || /^[１２３４５６1-6]+$/.test(line))
		: [];

	if (!confidence && !focusBets.length && !comment && !entryPrediction && !jlcConfidence && !jlcFocusBets.length && !jlcEntryPrediction) {
		return null;
	}

	return {
		entryPrediction,
		confidence,
		focusBets,
		comment,
		jlcEntryPrediction,
		jlcConfidence,
		jlcFocusBets,
		source: KARATSU_SOURCE,
	};
}

function parseKaratsuTimerank(html) {
	const rows = readTokonameTableRows(html);
	return rows.flatMap((cells) => {
		if (cells.length < 10 || !/^\d+$/.test(cells[0] ?? "") || !/^\d{4}$/.test(cells[1] ?? "")) {
			return [];
		}

		return [{
			rank: cells[0] ?? "",
			registrationNo: cells[1] ?? "",
			racerName: cells[2] ?? "",
			className: cells[3] ?? "",
			motorNo: cells[4] ?? "",
			motorSecondRate: cells[5] ?? "",
			motorNature: cells[6] ?? "",
			boatNo: cells[7] ?? "",
			boatSecondRate: cells[8] ?? "",
			precheckTime: cells[9] ?? "",
			source: KARATSU_SOURCE,
		}];
	});
}

function parseKaratsuNationalRecent5(html) {
	const rows = readTokonameTableRows(html);
	const items = [];
	let current = null;

	for (const cells of rows) {
		if (cells.length >= 6 && /^\d+$/.test(cells[0] ?? "")) {
			const identity = parseKaratsuIdentityCell(cells[1]);
			current = {
				frameNo: Number.parseInt(cells[0], 10),
				registrationNo: identity.registrationNo,
				racerName: identity.racerName,
				className: identity.className,
				recentSeries: [],
				source: KARATSU_SOURCE,
			};
			items.push(current);
		}

		if (!current) {
			continue;
		}

		const offset = /^\d+$/.test(cells[0] ?? "") ? 2 : 0;
		const startDate = cells[offset] ?? "";
		if (!/^\d{4}\/\d{2}\/\d{2}/.test(startDate)) {
			continue;
		}

		current.recentSeries.push({
			startDate,
			venue: cells[offset + 1] ?? "",
			grade: cells[offset + 2] ?? "",
			results: cells[offset + 3] ?? "",
		});
	}

	return items.filter((item) => item.recentSeries.length > 0);
}

function parseKaratsuRacerCourseStats(html) {
	const rows = readTokonameTableRows(html);
	const items = [];
	let currentFrameNo = null;
	let currentRacerName = "";

	for (const cells of rows) {
		if (cells.length >= 10 && /^[1-6]$/.test(cells[0] ?? "")) {
			currentFrameNo = Number.parseInt(cells[0], 10);
			currentRacerName = cells[1] ?? "";
			items.push({
				frameNo: currentFrameNo,
				racerName: currentRacerName,
				course: cells[2] ?? "",
				entryRate: cells[3] ?? "",
				averageStartTiming: cells[4] ?? "",
				firstRate: cells[5] ?? "",
				secondRate: cells[6] ?? "",
				thirdRate: cells[7] ?? "",
				fourthRate: cells[8] ?? "",
				fifthRate: cells[9] ?? "",
				sixthRate: cells[10] ?? "",
				source: KARATSU_SOURCE,
			});
			continue;
		}

		if (currentFrameNo && cells.length >= 8 && /^[1-6]$/.test(cells[0] ?? "")) {
			items.push({
				frameNo: currentFrameNo,
				racerName: currentRacerName,
				course: cells[0] ?? "",
				entryRate: cells[1] ?? "",
				averageStartTiming: cells[2] ?? "",
				firstRate: cells[3] ?? "",
				secondRate: cells[4] ?? "",
				thirdRate: cells[5] ?? "",
				fourthRate: cells[6] ?? "",
				fifthRate: cells[7] ?? "",
				sixthRate: cells[8] ?? "",
				source: KARATSU_SOURCE,
			});
		}
	}

	return items;
}

function parseKaratsuCurrentSeriesCourseStats(html) {
	const rows = readTokonameTableRows(html);
	const items = [];
	let currentDayLabel = "";

	for (const cells of rows) {
		if (cells.length < 7) {
			continue;
		}

		const hasDayLabel = !/^[1-6]$/.test(cells[0] ?? "") && /^[1-6]$/.test(cells[1] ?? "");
		if (hasDayLabel) {
			currentDayLabel = cells[0] ?? "";
		}

		const offset = hasDayLabel ? 1 : 0;
		const course = cells[offset] ?? "";
		if (!/^[1-6]$/.test(course)) {
			continue;
		}

		items.push({
			dayLabel: currentDayLabel,
			course,
			firstCount: cells[offset + 1] ?? "",
			secondCount: cells[offset + 2] ?? "",
			thirdCount: cells[offset + 3] ?? "",
			fourthCount: cells[offset + 4] ?? "",
			fifthCount: cells[offset + 5] ?? "",
			sixthCount: cells[offset + 6] ?? "",
			source: KARATSU_SOURCE,
		});
	}

	return items;
}

function parseKaratsuCurrentSeriesWinningMethods(html) {
	const $ = load(html);
	const table = $("table")
		.toArray()
		.find((element) => compactText($(element).text()).includes("今節の決まり手"))
		?? $("table").toArray().find((element) => compactText($(element).text()).includes("逃げ") && compactText($(element).text()).includes("恵まれ"))
		?? null;

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 7) {
				return;
			}

			const dayLabel = readCellText($, cells[0]);
			if (!dayLabel || dayLabel === "決まり手") {
				return;
			}

			rows.push({
				dayLabel,
				nige: readCellText($, cells[1]),
				makuri: readCellText($, cells[2]),
				sashi: readCellText($, cells[3]),
				makuriSashi: readCellText($, cells[4]),
				nuki: readCellText($, cells[5]),
				megumare: readCellText($, cells[6]),
				source: KARATSU_SOURCE,
			});
		});

	return rows;
}

function parseKaratsuScoreRanking(html) {
	if (isKaratsuNotPublished(html)) {
		return {
			status: "not-published",
			rows: [],
			warning: "scoreRanking: not published after qualifying period",
		};
	}

	const rows = readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 8 || !/^\d+$/.test(cells[0] ?? "") || !/^\d{4}$/.test(cells[1] ?? "")) {
			return [];
		}

		return [{
			rank: cells[0] ?? "",
			registrationNo: cells[1] ?? "",
			racerName: cells[2] ?? "",
			className: cells[3] ?? "",
			scoreRate: cells[4] ?? "",
			score: cells[5] ?? "",
			penalty: cells[6] ?? "",
			starts: cells[7] ?? "",
			sectionResults: cells[8] ?? "",
			source: KARATSU_SOURCE,
		}];
	});

	return {
		status: rows.length > 0 ? "available" : "pending",
		rows,
		warning: rows.length === 0 ? "scoreRanking: pending next Karatsu meet or not available after event end" : "",
	};
}

function parseKaratsuEvaluationText(value) {
	const text = normalizeKaratsuCell(value);
	const out = text.match(/出足\s*：\s*([A-DＡ-Ｄ\-－]?)/)?.[1] ?? "";
	const stretch = text.match(/伸び足\s*：\s*([A-DＡ-Ｄ\-－]?)/)?.[1] ?? "";
	const nature = text.match(/素性\s*：\s*([A-DＡ-Ｄ\-－]?)/)?.[1] ?? "";
	return {
		motorOutEvaluation: normalizeKaratsuMotorGrade(out),
		motorStretchEvaluation: normalizeKaratsuMotorGrade(stretch),
		motorNatureEvaluation: normalizeKaratsuMotorGrade(nature),
		rawEvaluationLabels: text,
	};
}

function parseKaratsuAllRacerComments(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 3 || !/^\d{4}/.test(cells[0] ?? "")) {
			return [];
		}

		const identity = parseKaratsuIdentityCell(cells[0]);
		const evaluation = parseKaratsuEvaluationText(cells[1] ?? "");

		return [{
			registrationNo: identity.registrationNo,
			racerName: identity.racerName,
			className: identity.className,
			...evaluation,
			comment: cells[2] ?? "",
			source: KARATSU_SOURCE,
		}];
	});
}

function parseKaratsuMarutoku(html) {
	const $ = load(html);
	const sections = [];

	$("h3,h4")
		.each((_, headingElement) => {
			const category = compactText($(headingElement).text());
			if (!category || category.includes("今節出場選手のマル得情報") || category === "Information") {
				return;
			}

			let table = $(headingElement).nextAll("table").first();
			if (!table.length) {
				return;
			}

			const rows = [];
			table.find("tr").each((__, rowElement) => {
				const cells = $(rowElement).children("td,th").toArray().map((cell) => readCellText($, cell));
				if (cells.length < 4 || !/^\d{4}$/.test(cells[0] ?? "")) {
					return;
				}

				rows.push({
					category,
					registrationNo: cells[0] ?? "",
					racerName: cells[1] ?? "",
					className: cells[2] ?? "",
					branch: cells[3] ?? "",
					period: cells[4] ?? "",
					note: cells[5] ?? cells[4] ?? "",
					source: KARATSU_SOURCE,
				});
			});

			sections.push(...rows);
		});

	return sections;
}

function parseKaratsuMotorData(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 14 || !/^\d+$/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			motorNo: cells[0] ?? "",
			motorNature: cells[1] ?? "",
			calculationPeriod: cells[2] ?? "",
			sections: cells[3] ?? "",
			secondRate: cells[4] ?? "",
			winRate: cells[5] ?? "",
			accidentRate: cells[6] ?? "",
			firstCount: cells[7] ?? "",
			secondCount: cells[8] ?? "",
			thirdCount: cells[9] ?? "",
			starts: cells[10] ?? "",
			finalCount: cells[11] ?? "",
			championshipCount: cells[12] ?? "",
			bestTime: cells[13] ?? "",
			source: KARATSU_SOURCE,
		}];
	});
}

function parseKaratsuBoatData(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 12 || !/^\d+$/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			boatNo: cells[0] ?? "",
			calculationPeriod: cells[1] ?? "",
			sections: cells[2] ?? "",
			secondRate: cells[3] ?? "",
			winRate: cells[4] ?? "",
			accidentRate: cells[5] ?? "",
			firstCount: cells[6] ?? "",
			secondCount: cells[7] ?? "",
			thirdCount: cells[8] ?? "",
			starts: cells[9] ?? "",
			finalCount: cells[10] ?? "",
			championshipCount: cells[11] ?? "",
			source: KARATSU_SOURCE,
		}];
	});
}

function parseKaratsuResultList(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["レース", "2連勝単式", "3連勝単式"]);
	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 5) {
				return;
			}

			const raceLabel = readCellText($, cells[0]);
			const raceNo = raceLabel.match(/^(\d+)R$/)?.[1];
			if (!raceNo) {
				return;
			}

			rows.push({
				raceNo: Number.parseInt(raceNo, 10),
				trifecta: readCellText($, cells[1]),
				trifectaPayout: readCellText($, cells[2]),
				exacta: readCellText($, cells[3]),
				exactaPayout: readCellText($, cells[4]),
				note: readCellText($, cells[5]),
				source: KARATSU_SOURCE,
			});
		});

	return rows;
}

function parseKaratsuWaterSurface(html) {
	const $ = load(html);
	const bodyText = compactText($("body").text());
	if (!bodyText.includes("水面特性")) {
		return null;
	}

	const headings = $("h3,h4")
		.toArray()
		.map((element) => compactText($(element).text()))
		.filter((text) => text && !text.includes("最近3ヶ月") && !text.includes("季節別") && !text.includes("水面特性・進入コース別情報"));
	const paragraphTexts = $("p")
		.toArray()
		.map((element) => compactText($(element).text()))
		.filter(Boolean);
	const rawSummary = [
		...headings.slice(0, 6),
		...paragraphTexts.filter((text) => text.includes("唐津") || text.includes("向かい風") || text.includes("追い風") || text.includes("佐賀") || text.includes("1R") || text.includes("イン1着率")).slice(0, 6),
	].join(" / ");

	const surfaceSummary = paragraphTexts.find((text) => text.includes("唐津") && text.includes("年間では追い風")) ?? "";
	const featureSummary = paragraphTexts.find((text) => text.includes("佐賀支部") || text.includes("地元")) ?? "";
	const courseSummary = paragraphTexts.find((text) => text.includes("1R～4R") || text.includes("5R～12R")) ?? "";
	const pitPositionNote = bodyText.includes("ピット位置が変更") ? "2025年12月よりピット位置が変更" : "";
	const windCharacteristics = headings.find((text) => text.includes("風変化")) ?? "";
	const morningWindCharacteristics = surfaceSummary.includes("早朝特訓") ? "早朝特訓と前半レースは向かい風" : "";
	const laterRaceWindCharacteristics = surfaceSummary.includes("後半レースは追い風") ? "後半レースは追い風" : "";
	const localRacerNotes = featureSummary;
	const morningRaceProgrammingNotes = courseSummary;
	const insideRateMatch = courseSummary.match(/1R～4Rが(\d+)%.*5R～12Rが(\d+)%/);

	return {
		waterType: bodyText.includes("淡水") ? "淡水" : bodyText.includes("海水") ? "海水" : "",
		pitPositionNote,
		windCharacteristics,
		morningWindCharacteristics,
		laterRaceWindCharacteristics,
		pitToSecondMarkDistance: "",
		standbyTime: "",
		allowedTilt: "",
		localRacerNotes,
		morningRaceProgrammingNotes,
		earlyRaceInsideWinRate: insideRateMatch?.[1] ?? "",
		laterRaceInsideWinRate: insideRateMatch?.[2] ?? "",
		surfaceSummary,
		featureSummary,
		courseSummary,
		rawSummary,
		source: KARATSU_SOURCE,
	};
}

function createKaratsuRaceEntryTable(race, officialBeforeInfo) {
	const racerMap = new Map(
		(Array.isArray(race?.racers) ? race.racers : []).map((racer) => [Number(racer?.frameNo ?? racer?.frame ?? racer?.boatNumber), racer]),
	);
	const scoreRows = Array.isArray(officialBeforeInfo?.scoreQuickLook) ? officialBeforeInfo.scoreQuickLook : [];
	return scoreRows.map((row) => {
		const frameNo = Number(row?.frameNo);
		const racer = racerMap.get(frameNo) ?? {};
		return {
			frameNo,
			registrationNo: String(row?.registrationNo ?? ""),
			racerName: String(row?.playerName ?? racer?.name ?? ""),
			racerClass: String(row?.className ?? racer?.class ?? ""),
			branch: String(racer?.branch ?? ""),
			age: racer?.age ?? "",
			flyingCount: racer?.fCount ?? "",
			lateCount: racer?.lCount ?? "",
			averageStartTiming: String(row?.averageStart ?? racer?.averageStart ?? ""),
			nationalWinRate: String(row?.winRate ?? racer?.winRate ?? ""),
			nationalSecondRate: String(row?.secondRate ?? racer?.secondRate ?? ""),
			localWinRate: String(row?.localWinRate ?? ""),
			localSecondRate: String(row?.localSecondRate ?? ""),
			source: KARATSU_SOURCE,
		};
	});
}

function createKaratsuRaceMotorSummary(race, officialBeforeInfo, motorOverallComments, timerankRows, allRacerComments) {
	const scoreRows = Array.isArray(officialBeforeInfo?.scoreQuickLook) ? officialBeforeInfo.scoreQuickLook : [];
	const overallByFrame = new Map((Array.isArray(motorOverallComments) ? motorOverallComments : []).map((row) => [row.frameNo, row]));
	const timerankByRegistration = new Map((Array.isArray(timerankRows) ? timerankRows : []).map((row) => [row.registrationNo, row]));
	const commentByRegistration = new Map((Array.isArray(allRacerComments) ? allRacerComments : []).map((row) => [row.registrationNo, row]));
	const racerMap = new Map(
		(Array.isArray(race?.racers) ? race.racers : []).map((racer) => [Number(racer?.frameNo ?? racer?.frame ?? racer?.boatNumber), racer]),
	);

	return scoreRows.map((row) => {
		const frameNo = Number(row?.frameNo);
		const registrationNo = String(row?.registrationNo ?? "");
		const timerank = timerankByRegistration.get(registrationNo) ?? null;
		const overall = overallByFrame.get(frameNo) ?? null;
		const allComment = commentByRegistration.get(registrationNo) ?? null;
		const racer = racerMap.get(frameNo) ?? {};
		return {
			frameNo,
			registrationNo,
			racerName: String(row?.playerName ?? racer?.name ?? ""),
			motorNo: String(overall?.motorNo ?? timerank?.motorNo ?? row?.motorNo ?? racer?.motorNo ?? ""),
			motorSecondRate: String(timerank?.motorSecondRate ?? row?.motorSecondRate ?? racer?.motorSecondRate ?? ""),
			boatNo: String(timerank?.boatNo ?? racer?.boatNo ?? racer?.boatMotorNo ?? ""),
			boatSecondRate: String(timerank?.boatSecondRate ?? racer?.boatSecondRate ?? ""),
			motorOutEvaluation: String(allComment?.motorOutEvaluation ?? ""),
			motorStretchEvaluation: String(allComment?.motorStretchEvaluation ?? ""),
			motorNatureEvaluation: String(allComment?.motorNatureEvaluation ?? timerank?.motorNature ?? overall?.motorGrade ?? ""),
			rawEvaluationLabels: String(allComment?.rawEvaluationLabels ?? ""),
			previousUser: String(overall?.previousUser ?? ""),
			recentResults: String(overall?.recentResults ?? ""),
			comment: String(overall?.comment ?? ""),
			source: KARATSU_SOURCE,
		};
	});
}

function createKaratsuRaceSourceStatus({ officialBeforeInfo, preRacePrediction, originalExhibition, venuePrediction, racerComments, startExhibition, motorSummary, motorOverallComments, abilityIndex, resultList, entryTable, nationalRecent5, racerCourseStats }) {
	const pendingNextMeet = "pending-next-meet";
	return {
		entry: entryTable.length ? "available" : "parse-empty",
		preRacePrediction: preRacePrediction ? "available" : pendingNextMeet,
		beforeInfo: officialBeforeInfo ? "available" : pendingNextMeet,
		startExhibition: startExhibition.length ? "available" : pendingNextMeet,
		originalExhibition: originalExhibition.length ? "available" : pendingNextMeet,
		nationalRecent5: nationalRecent5.length ? "available" : pendingNextMeet,
		racerCourseStats: racerCourseStats.length ? "available" : pendingNextMeet,
		racerComments: racerComments.length ? "available" : pendingNextMeet,
		venuePrediction: venuePrediction ? "available" : pendingNextMeet,
		motorBoat: motorSummary.length ? "available" : pendingNextMeet,
		motorOverallComments: motorOverallComments.length ? "available" : pendingNextMeet,
		abilityIndex: abilityIndex.length ? "available" : pendingNextMeet,
		resultList: resultList.length ? "available" : pendingNextMeet,
		frameLast10: "not-supported",
		previousRaceAndParts: "not-supported",
		sectionResults: "not-supported",
		scoreQuickLook: "not-supported",
	};
}

function createKaratsuWarnings(sourceStatus, settledMap, extraWarnings = []) {
	const warnings = [];
	for (const [label, result] of Object.entries(settledMap)) {
		if (result?.status === "rejected") {
			warnings.push(`${label}: ${result.reason?.message ?? "fetch failed"}`);
		}
	}
	for (const [label, status] of Object.entries(sourceStatus)) {
		if (status === "pending") {
			warnings.push(`${label}: pending next Karatsu meet or not available after event end`);
		}
		if (status === "pending-next-meet") {
			warnings.push(`${label}: pending next Karatsu meet or not available after event end`);
		}
		if (status === "parse-empty") {
			warnings.push(`${label}: parser returned empty rows`);
		}
		if (status === "not-supported") {
			warnings.push(`${label}: not implemented for karatsu yet`);
		}
		if (status === "not-published") {
			warnings.push(`${label}: not published after qualifying period`);
		}
	}
	return [...warnings, ...extraWarnings.filter(Boolean)];
}

async function fetchHtml(url, captureHistory) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0 (compatible; KURARI-DATALAVO/1.0; +https://example.com)",
			"accept-language": "ja,en;q=0.8",
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	const html = await response.text();
	if (typeof captureHistory === "function") captureHistory(historyResponseEvidence(url, response.url, getJstTimestamp()));
	return html;
}

async function fetchTokonameHtml(url) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0 (compatible; KURARI-DATALAVO/1.0; +https://example.com)",
			"accept-language": "ja,en;q=0.8",
			referer: TOKONAME_TOP_URL,
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	return response.text();
}

async function fetchTsuHtml(url) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0",
			"accept-language": "ja,en;q=0.8",
			"referer": "https://www.boatrace-tsu.com/sp/index.php?page=yosou-yosou",
			"x-requested-with": "XMLHttpRequest",
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	return response.text();
}

async function fetchAshiyaHtml(url, { cookie = "", referer = "https://www.boatrace-ashiya.com/sp/index.php?page=yosou-yosou" } = {}) {
	const headers = {
		"user-agent": "Mozilla/5.0",
		"accept-language": "ja,en;q=0.8",
		referer,
		"x-requested-with": "XMLHttpRequest",
	};

	if (cookie) {
		headers.cookie = cookie;
	}

	const response = await fetch(url, {
		headers,
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	const getSetCookie = typeof response.headers.getSetCookie === "function"
		? response.headers.getSetCookie.bind(response.headers)
		: null;

	return {
		text: await response.text(),
		cookie: getSetCookie ? getSetCookie().map((value) => value.split(";")[0]).filter(Boolean).join("; ") : "",
	};
}

async function fetchKiryuHtml(url) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0",
			"accept-language": "ja,en;q=0.8",
			referer: KIRYU_YOSOU_BASE_URL,
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	return response.text();
}

async function fetchTsuPageHtml(url) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0",
			"accept-language": "ja,en;q=0.8",
			referer: "https://www.boatrace-tsu.com/sp/index.php",
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	return response.text();
}

async function fetchHamanakoHtml(url, captureHistory) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0",
			"accept-language": "ja,en;q=0.8",
			referer: "https://www.boatrace-hamanako.jp/",
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	const html=await response.text();
	if(typeof captureHistory==='function') captureHistory(historyResponseEvidence(url,response.url,getJstTimestamp()));
	return html;
}

async function fetchTodaXml(url, captureHistory) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0",
			"accept-language": "ja,en;q=0.8",
			referer: TODA_BASE_URL,
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	const xml=await response.text();
	if(typeof captureHistory==="function"){
		const ev=historyResponseEvidence(url,response.url,getJstTimestamp());
		const m=new URL(url).pathname.match(/^\/xml\/kaisai\/(\d{8})\/race_table_10race_(\d{2})\.xml$/u);
		if(ev&&m)captureHistory({...ev,date:m[1],raceNo:Number(m[2])});
	}
	return xml;
}

function toTamagawaDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toBiwakoDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toTsuDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toAshiyaDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toKiryuDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toWakamatsuDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toFukuokaDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toTokuyamaYosouUrl({ date, raceNo, type }) {
	return `https://www.boatrace-tokuyama.jp/modules/yosou/${type}.php?day=${toTokuyamaDay(date)}&race=${Number(raceNo)}&if=1`;
}

function toKojimaRaceNo(raceNo) {
	return String(Number(raceNo) || "").padStart(2, "0");
}

function toBiwakoRaceInfoUrl({ date, raceNo, kind = 2 }) {
	return `https://www.boatrace-biwako.jp/modules/yosou/cyokuzen.php?day=${toBiwakoDay(date)}&race=${Number(raceNo)}&if=1&kind=${Number(kind)}`;
}

function toBiwakoYosouTabUrl({ date, raceNo, type }) {
	return `https://www.boatrace-biwako.jp/modules/yosou/${type}.php?day=${toBiwakoDay(date)}&race=${Number(raceNo)}&if=1`;
}

function toTamagawaYosouUrl({ day, raceNo, type }) {
	return `https://www.boatrace-tamagawa.com/modules/yosou/${type}.php?day=${day}&race=${Number(raceNo)}&jo=05&if=1`;
}

function toTsuRaceTabUrl({ date, raceNo, req, run = 0 }) {
	return `https://www.boatrace-tsu.com/sp/ajax/ajax_yosou.php?targetday=${toTsuDay(date)}&race=${Number(raceNo)}&req=${req}&run=${Number(run)}`;
}

function toAshiyaRaceTabUrl({ date, raceNo, req, run = 0 }) {
	return `https://www.boatrace-ashiya.com/sp/ajax/ajax_yosou.php?targetday=${toAshiyaDay(date)}&race=${Number(raceNo)}&req=${req}&run=${Number(run)}`;
}

function toKiryuYosouUrl({ date, raceNo, type }) {
	return `${KIRYU_YOSOU_BASE_URL}${type}.php?day=${toKiryuDay(date)}&race=${Number(raceNo)}&if=1`;
}

function toKiryuMotorHistoryUrl(motorNo) {
	return `https://www.kiryu-kyotei.com/modules/datafile/?page=index_motor_hist&motor_no=${encodeURIComponent(String(motorNo))}`;
}

function toWakamatsuRaceTabUrl({ date, raceNo, type, kind = null }) {
	const url = new URL(`https://www.wmb.jp/modules/yosou/group-${type}.php`);
	url.searchParams.set("day", toWakamatsuDay(date));
	url.searchParams.set("race", String(Number(raceNo)));
	url.searchParams.set("if", "1");
	if (kind !== null && kind !== undefined) {
		url.searchParams.set("kind", String(Number(kind)));
	}
	return url.toString();
}

function toWakamatsuMotorUrl(motorNo) {
	return `https://info.wmb.jp/pc/motor.php?no=${String(motorNo ?? "").padStart(2, "0")}`;
}

function toFukuokaRaceTabUrl({ date, raceNo, type }) {
	const url = new URL(`https://www.boatrace-fukuoka.com/modules/yosou/${type}.php`);
	url.searchParams.set("day", toFukuokaDay(date));
	url.searchParams.set("race", String(Number(raceNo)));
	url.searchParams.set("if", "1");
	url.searchParams.set("nowmode", "1");
	return url.toString();
}

function toFukuokaScoreRankingUrl() {
	return "https://www.boatrace-fukuoka.com/modules/raceinfo/?page=index_tokuten";
}

function toKojimaRaceTabUrl({ raceNo, type, mobile = false }) {
	const device = mobile ? "sp" : "pc";
	return `https://www.kojimaboat.jp/asp/kyogi/16/${device}/${type}${toKojimaRaceNo(raceNo)}.htm`;
}

function toKojimaScoreRankingUrl() {
	return "https://www.kojimaboat.jp/asp/htmlmade/kojima/rank/rank.htm";
}

function toKojimaCourseUrl() {
	return "https://www.kojimaboat.jp/asp/htmlmade/kojima/course/course.htm";
}

function toKojimaMotorInfoUrl() {
	return "https://www.kojimaboat.jp/01motor/01motor.htm";
}

function toMikuniRaceCourseUrl(raceNo) {
	const url = new URL("https://www.boatrace-mikuni.jp/modules/raceinfo/");
	url.searchParams.set("page", "index_racecourse");
	url.searchParams.set("race", String(Number(raceNo)));
	return url.toString();
}

function toMikuniMotorHistoryUrl(motorNo) {
	const url = new URL("https://www.boatrace-mikuni.jp/modules/datafile/");
	url.searchParams.set("page", "index_motor_hist");
	url.searchParams.set("motor_no", String(motorNo ?? ""));
	url.searchParams.set("select", "7");
	return url.toString();
}

function toMikuniksRaceUrl(raceNo) {
	return new URL(String(Number(raceNo)), MIKUNIKS_RACES_BASE_URL).toString();
}

async function fetchFukuokaHtml(url, captureHistory) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0",
			"accept-language": "ja,en;q=0.8",
			"referer": "https://www.boatrace-fukuoka.com/modules/yosou/",
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	const html = await response.text();
	if (typeof captureHistory === "function") captureHistory(historyResponseEvidence(url, response.url, getJstTimestamp()));
	return html;
}

async function fetchKojimaHtml(url) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0",
			"accept-language": "ja,en;q=0.8",
			"referer": "https://www.kojimaboat.jp/",
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	return response.text();
}

function findTableByKeywords($, keywords) {
	return $("table")
		.toArray()
		.find((table) => {
			const text = compactText($(table).text()).replaceAll(" ", "");
			return keywords.every((keyword) => text.includes(compactText(keyword).replaceAll(" ", "")));
		}) ?? null;
}

function parseTamagawaIdentity($, cell) {
	const lines = $(cell)
		.find("li")
		.toArray()
		.map((item) => readCellText($, item))
		.filter(Boolean);

	if (lines.length >= 3) {
		const [className = "", registerNo = ""] = String(lines[0] ?? "").split("/").map((value) => compactText(value));
		return {
			className,
			registerNo,
			playerName: compactText(lines[1]),
			profile: compactText(lines[2]),
		};
	}

	const text = compactText($(cell).text());
	const match = text.match(/^([AB][12])\/(\d+)\s+(.+?)\s+([^\s].*)$/);

	return {
		className: match?.[1] ?? "",
		registerNo: match?.[2] ?? "",
		playerName: compactText(match?.[3] ?? ""),
		profile: compactText(match?.[4] ?? ""),
	};
}

function parseBiwakoIdentity($, cell) {
	const registrationNo = readCellText($, $(cell).find(".com-toban").first());
	const profile = readCellText($, $(cell).find(".com-subinfo").first());
	const className = compactText(String(profile).split("/")[0] ?? "");

	return {
		registrationNo,
		registerNo: registrationNo,
		playerName: readCellText($, $(cell).find(".com-rname").first()),
		profile,
		className,
	};
}

function parseBiwakoStartLaneOffset(value) {
	const matched = String(value ?? "").match(/left:([\-\d.]+)px/);
	const laneOffset = Number.parseFloat(matched?.[1] ?? "NaN");
	return Number.isFinite(laneOffset) ? laneOffset : null;
}

function parseTsuIdentity($, cell) {
	const lines = $(cell)
		.find("li")
		.toArray()
		.map((item) => readCellText($, item))
		.filter(Boolean);

	if (lines.length >= 2) {
		const profile = compactText(lines[1]);
		const [registrationNo = "", branch = "", age = "", className = ""] = profile.split("/").map((value) => compactText(value));

		return {
			registrationNo,
			registerNo: registrationNo,
			playerName: compactText(lines[0]),
			profile,
			className,
			branch,
			age,
		};
	}

	return {
		registrationNo: "",
		registerNo: "",
		playerName: "",
		profile: "",
		className: "",
		branch: "",
		age: "",
	};
}

function parseTsuPlayersInfoMap(html) {
	const $ = load(html);
	const table = $(".players_info_tbl").first().get(0);

	if (!table) {
		return new Map();
	}

	const rows = new Map();
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 7) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			rows.set(frameNo, {
				frameNo,
				registrationNo: readCellText($, cells[1]),
				registerNo: readCellText($, cells[1]),
				playerName: readCellText($, cells[2]),
				className: readCellText($, cells[3]),
				branch: readCellText($, cells[4]),
				birthPlace: readCellText($, cells[5]),
				age: readCellText($, cells[6]),
				profile: [readCellText($, cells[1]), readCellText($, cells[4]), readCellText($, cells[6]), readCellText($, cells[3])].filter(Boolean).join("/"),
			});
		});

	return rows;
}

function parseTsuBeforeInfo(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["展示評価", "前走成績", "部品交換"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = trList[1] ? $(trList[1]).children("td,th").toArray() : [];

			if (firstCells.length < 6) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[1]));
			if (!frameNo) {
				return;
			}

			const identity = parseTsuIdentity($, firstCells[2]);

			rows.push({
				frameNo,
				...identity,
				exhibitionEvaluation: readCellText($, firstCells[0]),
				weight: readCellText($, firstCells[3]),
				weightAdjustment: readCellText($, firstCells[4]),
				tilt: readCellText($, firstCells[5]),
				previousRaceNo: readCellText($, firstCells[6]),
				previousRaceCourse: readCellText($, firstCells[7]),
				previousRaceStartTiming: readCellText($, firstCells[8]),
				previousRaceFinishOrder: readCellText($, firstCells[9]),
				partsExchange: readCellText($, secondCells[0]),
				source: TSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTsuStartExhibition(html) {
	const $ = load(html);
	const table = $("table.tenji").first().get(0) ?? findTableByKeywords($, ["展示タイム", "今節", "スタート展示"]);

	if (!table) {
		return [];
	}

	const visualRows = [];
	$(table)
		.find("td.com-yosou-suimen .suimen_div")
		.each((index, element) => {
			const imageSrc = $(element).find("img.boat").attr("src") ?? "";
			const frameNo = Number.parseInt(imageSrc.match(/img_boat-0?([1-6])\.png/)?.[1] ?? "", 10);
			if (!Number.isFinite(frameNo)) {
				return;
			}

			const leftValue = Number.parseFloat((($(element).find("img.boat").attr("style") ?? "").match(/left:([\-\d.]+)%/)?.[1]) ?? "NaN");
			visualRows.push({
				course: index + 1,
				frameNo,
				startTiming: compactText($(element).find(".st_area").text()),
				startLaneOffset: Number.isFinite(leftValue) ? leftValue : null,
			});
		});

	const visualMap = new Map(visualRows.map((row) => [row.frameNo, row]));
	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 4) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTsuIdentity($, cells[1]);
			const visual = visualMap.get(frameNo) ?? { course: null, startTiming: "", startLaneOffset: null };

			rows.push({
				course: visual.course,
				frameNo,
				playerName: identity.playerName,
				className: identity.className,
				registerNo: identity.registerNo,
				exhibitionTime: readCellText($, cells[2]),
				currentAverageStart: readCellText($, cells[3]),
				startTiming: visual.startTiming,
				startOrder: visual.course == null ? "" : String(visual.course),
				startLaneOffset: visual.startLaneOffset,
				source: TSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.course - right.course);
}

function parseTsuOriginalExhibition(html) {
	const $ = load(html);
	const table = $(".tbl_oriten").first().get(0) ?? findTableByKeywords($, ["一周", "まわり", "直線"]);

	if (!table) {
		return [];
	}

	const identityMap = parseTsuPlayersInfoMap(html);
	const rows = [];
	$(table)
		.find("tbody tr")
		.each((rowIndex, rowElement) => {
			if (rowIndex % 2 !== 0) {
				return;
			}

			const firstCells = $(rowElement).children("td,th").toArray();
			const secondCells = $(rowElement).next("tr").children("td,th").toArray();
			if (firstCells.length < 7) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = identityMap.get(frameNo) ?? { frameNo };
			rows.push({
				frameNo,
				registrationNo: identity.registrationNo ?? "",
				registerNo: identity.registerNo ?? "",
				playerName: identity.playerName ?? "",
				profile: identity.profile ?? "",
				className: identity.className ?? "",
				weight: readCellText($, firstCells[1]),
				weightAdjustment: readCellText($, secondCells[0]),
				tilt: readCellText($, firstCells[2]),
				exhibitionTime: readCellText($, firstCells[3]),
				oneLapTime: readCellText($, firstCells[4]),
				lapTime: readCellText($, firstCells[4]),
				oneRoundTime: readCellText($, firstCells[4]),
				turnTime: readCellText($, firstCells[5]),
				mawariashi: readCellText($, firstCells[5]),
				straightTime: readCellText($, firstCells[6]),
				exhibitionEvaluation: "",
				memo: "津公式 オリジナル展示から取得",
				source: TSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTsuRacerComments(html) {
	const $ = load(html);
	const table = $(".tbl_comment").first().get(0) ?? findTableByKeywords($, ["選手コメント", "過去コメント"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 3) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTsuIdentity($, cells[1]);
			rows.push({
				frameNo,
				registerNo: identity.registerNo,
				className: identity.className,
				playerName: identity.playerName,
				profile: identity.profile,
				comment: readCellText($, $(cells[2]).find(".z_comment").first() || cells[2]),
				motorComment: "",
				source: TSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTsuSeriesResults(html) {
	const $ = load(html);
	const table = $(".category-setsukan table").first().get(0) ?? findTableByKeywords($, ["初日", "ST", "着"]);

	if (!table) {
		return [];
	}

	const identityMap = parseTsuPlayersInfoMap(html);
	const dayLabels = $(table)
		.find("thead tr")
		.first()
		.children("th")
		.toArray()
		.slice(2)
		.flatMap((cell) => {
			const label = readCellText($, cell);
			const spanCount = Number.parseInt($(cell).attr("colspan") ?? "1", 10);
			if (!label) {
				return [];
			}
			const repeatCount = Number.isFinite(spanCount) && spanCount > 0 ? spanCount : 1;
			return Array.from({ length: repeatCount }, () => label);
		})
		.slice(0, 12);

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			if (firstCells.length < 4) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = identityMap.get(frameNo) ?? { registerNo: "", className: "", playerName: "", profile: "" };
			const labeledRows = trList.map((rowElement, rowIndex) => {
				const cells = $(rowElement).children("td,th").toArray();
				const values = (rowIndex === 0 ? cells.slice(1) : cells).map((cell) => readCellText($, cell));
				return {
					label: values[0] ?? "",
					values: values.slice(1, 13),
				};
			});
			const rowMap = new Map(labeledRows.map((item) => [item.label, item.values]));

			rows.push({
				frameNo,
				className: identity.className ?? "",
				registerNo: identity.registerNo ?? "",
				playerName: identity.playerName ?? "",
				profile: identity.profile ?? "",
				raceNumbers: rowMap.get("R") ?? [],
				courses: rowMap.get("進") ?? [],
				startTimings: rowMap.get("ST") ?? [],
				finishOrders: rowMap.get("着") ?? [],
				dayLabels,
				source: TSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTsuRecent3(html, { local = false } = {}) {
	const $ = load(html);
	const selector = local ? ".tbl_touchi" : ".tbl_zenkoku";
	const table = $(selector).first().get(0) ?? findTableByKeywords($, local ? ["近況成績", "前節", "2節前", "3節前"] : ["全国成績", "前節", "2節前", "3節前"]);

	if (!table) {
		return [];
	}

	const identityMap = parseTsuPlayersInfoMap(html);
	const labels = ["1節前", "2節前", "3節前"];
	const rows = [];
	const trList = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex + 1 < trList.length; rowIndex += 2) {
		const mainCells = $(trList[rowIndex]).children("td,th").toArray();
		const subCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		if (mainCells.length < 4 || subCells.length < 3) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, mainCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = identityMap.get(frameNo) ?? { registerNo: "", className: "", playerName: "", profile: "" };
		const histories = mainCells.slice(1, 4).map((cell, historyIndex) => {
			const cellScope = $(cell);
			const grade = readCellText($, cellScope.find(".item_grade").first());
			const venueName = local ? "津" : readCellText($, cellScope.find(".item_jo_name").first());
			const dateRange = readCellText($, cellScope.find(".item_date").first());
			const resultCell = subCells[historyIndex] ?? null;

			return {
				label: labels[historyIndex] ?? `${historyIndex + 1}節前`,
				venueName,
				grade,
				dateRange,
				results: readCellText($, resultCell),
			};
		});

		rows.push({
			frameNo,
			className: identity.className ?? "",
			registerNo: identity.registerNo ?? "",
			playerName: identity.playerName ?? "",
			profile: identity.profile ?? "",
			histories,
			source: TSU_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTsuNationalRecent3(html) {
	return parseTsuRecent3(html, { local: false });
}

function parseTsuLocalRecent3(html) {
	return parseTsuRecent3(html, { local: true });
}

function parseTsuFramePast10(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["枠番別データ", "平均ST"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = trList[1] ? $(trList[1]).children("td,th").toArray() : [];
			if (firstCells.length < 14) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			rows.push({
				frameNo,
				courseHistory: firstCells.slice(2, 12).map((cell) => readCellText($, cell)).slice(0, 10),
				finishHistory: secondCells.slice(1, 11).map((cell) => readCellText($, cell)).slice(0, 10),
				startTimingHistory: [],
				frameWinRate: readCellText($, firstCells[12]),
				frameAverageStart: readCellText($, firstCells[13]),
				frameStartOrder: readCellText($, secondCells[11]),
				source: TSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTsuScoreRateGuide(html) {
	const $ = load(html);
	const table = $(".category-tokuten table").first().get(0) ?? findTableByKeywords($, ["得点率", "1着", "6着"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 10) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			rows.push({
				frameNo,
				registrationNo: "",
				playerName: "",
				className: "",
				averageStart: "",
				winRate: "",
				secondRate: "",
				localWinRate: "",
				localSecondRate: "",
				motorNo: "",
				motorSecondRate: "",
				scoreRate: readCellText($, cells[1]),
				scoreRank: readCellText($, cells[2]),
				scoreAfterFirst: readCellText($, cells[3]),
				scoreAfterSecond: readCellText($, cells[4]),
				scoreAfterThird: readCellText($, cells[5]),
				scoreAfterFourth: readCellText($, cells[6]),
				scoreAfterFifth: readCellText($, cells[7]),
				scoreAfterSixth: readCellText($, cells[8]),
				scoreBorderMemo: readCellText($, cells[9]),
				source: TSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function readTsuCellOwnText($, cell) {
	const clone = $(cell).clone();
	clone.children("div, table").remove();
	return compactText(clone.text());
}

function parseTsuHistoryEntries($, container) {
	const entries = [];
	$(container)
		.find("table.tbl_history tbody")
		.each((_, tbody) => {
			const trList = $(tbody).children("tr").toArray();
			const title = readCellText($, $(trList[0]).children("td,th").first());
			const detailCells = trList[1] ? $(trList[1]).children("td,th").toArray() : [];
			const results = readCellText($, $(trList[2]).children("td,th").first());
			const dateRange = readCellText($, detailCells[0]);
			const racerName = readCellText($, detailCells[1]);

			if (!title && !dateRange && !racerName && !results) {
				return;
			}

			entries.push({
				title,
				dateRange,
				racerName,
				playerName: racerName,
				results,
			});
		});

	return entries;
}

function readTsuPowerMark($, cell) {
	const imageSrc = $(cell).find("img").first().attr("src") ?? "";
	return imageSrc.match(/ico_mark(\d+)/)?.[1] ?? "";
}

function parseTsuMotorBoat(html, motorStats = new Map(), boatStats = new Map()) {
	const $ = load(html);
	const table = $(".tbl_motor_boat").first();
	if (!table.length) {
		return { motorSummary: [], tsuMotorData: [], tsuBoatData: [], tsuMotorHistory: [] };
	}

	const motorSummary = [];
	const tsuMotorData = [];
	const tsuBoatData = [];
	const tsuMotorHistory = [];

	table
		.children("tbody")
		.first()
		.children("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 7) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[1]));
			if (!frameNo) {
				return;
			}

			const identity = parseTsuIdentity($, cells[2]);
			const motorCell = cells[3];
			const boatCell = cells[6];
			const motorNo = readCellText($, $(motorCell).find("a.js-lightbox-btn").first());
			const boatNo = readCellText($, $(boatCell).find("a.js-lightbox-btn").first());
			const motorSecondRate = readTsuCellOwnText($, motorCell);
			const boatSecondRate = readTsuCellOwnText($, boatCell);
			const motorStat = motorStats.get(motorNo) ?? {};
			const boatStat = boatStats.get(boatNo) ?? {};
			const motorHistoryEntries = parseTsuHistoryEntries($, motorCell);
			const boatHistoryEntries = parseTsuHistoryEntries($, boatCell);
			const previousMotor = motorHistoryEntries[0] ?? {};
			const motorGrade = [readTsuPowerMark($, cells[4]), readTsuPowerMark($, cells[5])].filter(Boolean).join("/");
			const base = {
				frameNo,
				registerNo: identity.registerNo,
				registrationNo: identity.registrationNo,
				playerName: identity.playerName,
				className: identity.className,
				profile: identity.profile,
				source: TSU_SOURCE,
			};

			if (motorNo) {
				motorSummary.push({
					...base,
					motorNo,
					previousUser: previousMotor.racerName ?? "",
					recentResults: previousMotor.results ?? "",
					motorGrade,
					comment: "",
					source: TSU_SOURCE,
				});
				tsuMotorData.push({
					...base,
					motorNo,
					motorSecondRate: motorSecondRate || motorStat.motorSecondRate || "",
					motorWinRate: motorStat.motorWinRate || "",
					firstCount: motorStat.firstCount || "",
					secondCount: motorStat.secondCount || "",
					thirdCount: motorStat.thirdCount || "",
					starts: motorStat.starts || "",
					finalCount: motorStat.finalCount || "",
					championCount: motorStat.championCount || "",
					motorGrade,
					previousUser: previousMotor.racerName ?? "",
					recentResults: previousMotor.results ?? "",
					historyEntries: motorHistoryEntries,
					source: TSU_SOURCE,
				});
				tsuMotorHistory.push({
					...base,
					motorNo,
					motorSecondRate: motorSecondRate || motorStat.motorSecondRate || "",
					motorWinRate: motorStat.motorWinRate || "",
					boatNo,
					boatSecondRate: boatSecondRate || boatStat.boatSecondRate || "",
					boatWinRate: boatStat.boatWinRate || "",
					previousUser: previousMotor.racerName ?? "",
					recentResults: previousMotor.results ?? "",
					motorGrade,
					historyEntries: motorHistoryEntries,
					boatHistoryEntries,
					source: TSU_SOURCE,
				});
			}

			if (boatNo) {
				tsuBoatData.push({
					...base,
					boatNo,
					boatSecondRate: boatSecondRate || boatStat.boatSecondRate || "",
					boatWinRate: boatStat.boatWinRate || "",
					firstCount: boatStat.firstCount || "",
					secondCount: boatStat.secondCount || "",
					thirdCount: boatStat.thirdCount || "",
					starts: boatStat.starts || "",
					finalCount: boatStat.finalCount || "",
					championCount: boatStat.championCount || "",
					historyEntries: boatHistoryEntries,
					source: TSU_SOURCE,
				});
			}
		});

	return {
		motorSummary: motorSummary.sort((left, right) => left.frameNo - right.frameNo),
		tsuMotorData: tsuMotorData.sort((left, right) => left.frameNo - right.frameNo),
		tsuBoatData: tsuBoatData.sort((left, right) => left.frameNo - right.frameNo),
		tsuMotorHistory: tsuMotorHistory.sort((left, right) => left.frameNo - right.frameNo),
	};
}

function parseTsuDatafileStats(html, { noKey, secondRateKey, winRateKey }) {
	const $ = load(html);
	const rows = new Map();
	$("table")
		.first()
		.children("tbody")
		.first()
		.children("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 9) {
				return;
			}

			const no = readCellText($, $(cells[0]).find("a.js-lightbox-btn").first());
			if (!no) {
				return;
			}

			rows.set(no, {
				[noKey]: no,
				[secondRateKey]: readTsuCellOwnText($, cells[1]),
				[winRateKey]: readTsuCellOwnText($, cells[2]),
				firstCount: readTsuCellOwnText($, cells[3]),
				secondCount: readTsuCellOwnText($, cells[4]),
				thirdCount: readTsuCellOwnText($, cells[5]),
				starts: readTsuCellOwnText($, cells[6]),
				finalCount: readTsuCellOwnText($, cells[7]),
				championCount: readTsuCellOwnText($, cells[8]),
				source: TSU_SOURCE,
			});
		});

	return rows;
}

function parseTsuCourseRateTable($, table) {
	return $(table)
		.find("tr")
		.toArray()
		.flatMap((rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			const courseNo = parseEmbeddedFrameNo(readCellText($, cells[0]));
			if (!courseNo || cells.length < 7) {
				return [];
			}

			return [{
				courseNo,
				firstRate: readCellText($, cells[1]),
				secondRate: readCellText($, cells[2]),
				thirdRate: readCellText($, cells[3]),
				fourthRate: readCellText($, cells[4]),
				fifthRate: readCellText($, cells[5]),
				sixthRate: readCellText($, cells[6]),
			}];
		});
}

function parseTsuDecisionRateTable($, table) {
	return $(table)
		.find("tr")
		.toArray()
		.flatMap((rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			const courseNo = parseEmbeddedFrameNo(readCellText($, cells[0]));
			if (!courseNo || cells.length < 7) {
				return [];
			}

			return [{
				courseNo,
				escapeRate: readCellText($, cells[1]),
				frontRunRate: readCellText($, cells[1]),
				makuriRate: readCellText($, cells[2]),
				sashiRate: readCellText($, cells[3]),
				makuriSashiRate: readCellText($, cells[4]),
				overtakeRate: readCellText($, cells[5]),
				luckyRate: readCellText($, cells[6]),
			}];
		});
}

function parseTsuWaterSurfaceInfo(html) {
	const $ = load(html);
	const surfaceText = compactText($(".suimen_tokusei_area").first().text());
	const courseRates = parseTsuCourseRateTable($, $(".cbetsu_table").first());
	const decisionRates = parseTsuDecisionRateTable($, $(".cbetsu_table").eq(1));
	const boatCourseRates = parseTsuCourseRateTable($, $(".wbetsu_table").first());
	const decisionByCourse = new Map(decisionRates.map((row) => [row.courseNo, row]));
	const courseResults = courseRates.map((row) => ({
		...row,
		decisionRates: decisionByCourse.get(row.courseNo) ?? null,
		source: TSU_SOURCE,
	}));
	const topCourse = courseRates
		.map((row) => ({ courseNo: row.courseNo, firstRate: Number.parseFloat(row.firstRate) }))
		.filter((row) => Number.isFinite(row.firstRate))
		.sort((left, right) => right.firstRate - left.firstRate)[0];

	if (!surfaceText && !courseResults.length && !boatCourseRates.length) {
		return { waterSurfaceInfo: null, tsuCourseResults: [] };
	}

	return {
		waterSurfaceInfo: {
			surfaceSummary: surfaceText,
			featureSummary: surfaceText,
			courseSummary: [
				courseResults.length ? `Course finish rates ${courseResults.length} rows` : "",
				decisionRates.length ? `Decision rates ${decisionRates.length} rows` : "",
				topCourse ? `Top first-place course: ${topCourse.courseNo} course ${topCourse.firstRate}%` : "",
				boatCourseRates.length ? `Frame-course rates ${boatCourseRates.length} rows` : "",
			].filter(Boolean).join(" / "),
			courseResults,
			boatCourseRates,
			source: TSU_SOURCE,
		},
		tsuCourseResults: courseResults,
	};
}

function parseWakamatsuIdentity($, cell) {
	const lines = $(cell)
		.find("li")
		.toArray()
		.map((item) => readCellText($, item))
		.filter(Boolean);

	if (lines.length >= 3) {
		const head = compactText(lines[0]);
		const match = head.match(/^([AB][12])\s*(\d+)$/);
		return {
			className: match?.[1] ?? "",
			registrationNo: match?.[2] ?? "",
			registerNo: match?.[2] ?? "",
			playerName: compactText(lines[1]),
			profile: compactText(lines[2]),
		};
	}

	return {
		className: "",
		registrationNo: "",
		registerNo: "",
		playerName: "",
		profile: "",
	};
}

function parseTokuyamaIdentity($, cell) {
	const lines = $(cell)
		.find("li")
		.toArray()
		.map((item) => readCellText($, item))
		.filter(Boolean);

	if (lines.length >= 3) {
		const head = compactText(lines[0]);
		const match = head.match(/^([AB][12])\/?(\d+)$/);
		return {
			className: match?.[1] ?? "",
			registrationNo: match?.[2] ?? "",
			registerNo: match?.[2] ?? "",
			playerName: compactText(lines[1]),
			profile: compactText(lines[2]),
		};
	}

	return {
		className: "",
		registrationNo: "",
		registerNo: "",
		playerName: "",
		profile: "",
	};
}

function parseTokuyamaMotorMark($, cell) {
	const src = $(cell).find("img").attr("src") ?? "";

	if (src.includes("ico-mark-01")) {
		return "◎";
	}

	if (src.includes("ico-mark-02")) {
		return "○";
	}

	if (src.includes("ico-mark-03")) {
		return "△";
	}

	return readCellText($, cell).replace(/^.*[:：]/, "").trim();
}

function parseWakamatsuEntryTable(html) {
	const $ = load(html);
	const table = $(".category-syussou table").first().get(0) ?? findTableByKeywords($, ["平均 ST", "モーター", "ボート"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			if (firstCells.length < 13) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[2]));
			if (!frameNo) {
				return;
			}

			const identity = parseWakamatsuIdentity($, firstCells[3]);
			const national = readCellSegments($, firstCells[6]);
			const local = readCellSegments($, firstCells[7]);
			const motor = readCellSegments($, firstCells[8]);
			const boat = readCellSegments($, firstCells[9]);
			const commentTexts = $(firstCells[10])
				.find(".comment_text")
				.toArray()
				.map((element) => readCellText($, element))
				.filter(Boolean);
			const motorEvaluationLines = trList
				.map((rowElement) => readCellText($, $(rowElement).children("td,th").filter(".col11").first()))
				.filter(Boolean);
			const motorLink = $(firstCells[8]).find("a[data-url]").first().attr("data-url") ?? "";
			const boatLink = $(firstCells[9]).find("a[data-url]").first().attr("data-url") ?? "";

			rows.push({
				frameNo,
				...identity,
				fl: readCellText($, firstCells[4]),
				averageStart: readCellText($, firstCells[5]),
				nationalWinRate: national[0] ?? "",
				nationalSecondRate: national[1] ?? "",
				localWinRate: local[0] ?? "",
				localSecondRate: local[1] ?? "",
				motorNo: motor[0] ?? "",
				motorSecondRate: motor[1] ?? "",
				boatNo: boat[0] ?? "",
				boatSecondRate: boat[1] ?? "",
				comment: commentTexts.join(" / "),
				motorEvaluation: motorEvaluationLines.join(" / "),
				motorEvaluationLines,
				earlyGuide: readCellText($, firstCells[12]),
				motorDetailUrl: motorLink ? new URL(motorLink, "https://www.wmb.jp/").toString() : "",
				boatHistoryUrl: boatLink ? new URL(boatLink, "https://www.wmb.jp/").toString() : "",
				source: WAKAMATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseWakamatsuRacerComments(html) {
	return parseWakamatsuEntryTable(html)
		.map((row) => ({
			frameNo: row.frameNo,
			registerNo: row.registerNo,
			className: row.className,
			playerName: row.playerName,
			profile: row.profile,
			comment: row.comment,
			motorComment: row.motorEvaluation,
			source: WAKAMATSU_SOURCE,
		}))
		.filter((row) => row.comment || row.motorComment);
}

function parseWakamatsuBeforeInfo(html) {
	const $ = load(html);
	const table = $(".category-cyokuzen table").first().get(0) ?? findTableByKeywords($, ["展示タイム", "前走成績", "部品交換"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = trList[1] ? $(trList[1]).children("td,th").toArray() : [];
			if (firstCells.length < 9) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseWakamatsuIdentity($, firstCells[1]);
			const weightSegments = readCellSegments($, firstCells[3]);

			rows.push({
				frameNo,
				...identity,
				exhibitionTime: readCellText($, firstCells[2]),
				weight: weightSegments[0] ?? "",
				weightAdjustment: weightSegments[1] ?? "",
				tilt: readCellText($, firstCells[4]),
				previousRaceNo: readCellText($, firstCells[5]),
				previousRaceCourse: readCellText($, firstCells[6]),
				previousRaceStartTiming: readCellText($, firstCells[7]),
				previousRaceFinishOrder: readCellText($, firstCells[8]),
				previousRaceInfo: firstCells.slice(5, 9).map((cell) => readCellText($, cell)).filter(Boolean).join(" / "),
				partsExchange: readCellText($, secondCells[0]),
				source: WAKAMATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseWakamatsuWeatherActual(html) {
	const $ = load(html);
	const table = $(".tbl_suimen").first().get(0);
	if (!table) {
		return null;
	}

	const bodyRows = $(table).find("tbody tr").toArray();
	if (bodyRows.length < 2) {
		return null;
	}

	const firstValues = $(bodyRows[0]).children("td,th").toArray().map((cell) => readCellText($, cell));
	const secondValues = $(bodyRows[1]).children("td,th").toArray().map((cell) => readCellText($, cell));
	const directionClass = $(".sumimen_direction_block .direction").first().attr("class") ?? "";
	const directionCode = directionClass.match(/sumimen_direction(\d+)/)?.[1] ?? "";

	if (!firstValues.length && !secondValues.length) {
		return null;
	}

	return {
		weather: firstValues[0] ?? "",
		windDirectionText: firstValues[1] ?? "",
		windSpeed: firstValues[2] ?? "",
		waveHeight: secondValues[0] ?? "",
		airTemperature: secondValues[1] ?? "",
		waterTemperature: secondValues[2] ?? "",
		windDirectionCode: directionCode,
		source: WAKAMATSU_SOURCE,
	};
}

function parseWakamatsuTideInfo(html, date) {
	const $ = load(html);
	const lines = readCleanLines($("body"));
	const targetDate = String(date ?? "").replaceAll("-", "/");
	const targetDateShort = targetDate.replace(/\/0/g, "/");

	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index];
		const text = compactText(line);
		const normalizedText = text.replace(/\/0/g, "/");

		if (!text.startsWith(targetDate) && !normalizedText.startsWith(targetDateShort)) {
			continue;
		}

		const match = text.match(/^(\d{4}\/\d{1,2}\/\d{1,2})\s+(\d{1,2}:\d{2})\s+([+-]?\d+(?:\.\d+)?m)\s+(\d{1,2}:\d{2})\s+([+-]?\d+(?:\.\d+)?m)$/);

		if (match) {
			return {
				date: match[1],
				dayLabel: "",
				lowTideTime: match[2],
				lowTideLevel: match[3],
				highTideTime: match[4],
				highTideLevel: match[5],
				tideType: "",
				source: WAKAMATSU_SOURCE,
			};
		}

		const lowTideTime = compactText(lines[index + 1] ?? "");
		const lowTideLevel = compactText(lines[index + 2] ?? "");
		const highTideTime = compactText(lines[index + 3] ?? "");
		const highTideLevel = compactText(lines[index + 4] ?? "");

		if (
			/^\d{1,2}:\d{2}$/.test(lowTideTime) &&
			/^[+-]?\d+(?:\.\d+)?m$/.test(lowTideLevel) &&
			/^\d{1,2}:\d{2}$/.test(highTideTime) &&
			/^[+-]?\d+(?:\.\d+)?m$/.test(highTideLevel)
		) {
			return {
				date: text,
				dayLabel: "",
				lowTideTime,
				lowTideLevel,
				highTideTime,
				highTideLevel,
				tideType: "",
				source: WAKAMATSU_SOURCE,
			};
		}
	}

	return null;
}

function parseWakamatsuWaterSurfaceInfo(html) {
	const $ = load(html);
	const lines = readCleanLines($("body")).map((line) => compactText(line));
	const surfaceIndex = lines.findIndex((line, index) =>
		line === "水質" && lines[index + 1] === "流れ・水位変化" && lines[index + 2] === "チルト",
	);
	const surfaceSummary = surfaceIndex >= 0
		? [
				lines[surfaceIndex + 3] ? `水質 ${lines[surfaceIndex + 3]}` : "",
				lines[surfaceIndex + 4] ? `流れ・水位変化 ${lines[surfaceIndex + 4]}` : "",
				lines[surfaceIndex + 5] ? `チルト ${lines[surfaceIndex + 5]}` : "",
			].filter(Boolean).join(" / ")
		: "";

	const featureHeadingIndex = lines.findIndex((line, index) =>
		line === "水面特性" && lines[index + 1] === "レースの特徴",
	);
	const featureSummary = featureHeadingIndex >= 0 ? lines[featureHeadingIndex + 2] ?? "" : "";
	const courseSummary = featureHeadingIndex >= 0 ? lines[featureHeadingIndex + 3] ?? "" : "";

	if (!surfaceSummary && !featureSummary && !courseSummary) {
		return null;
	}

	return {
		surfaceSummary,
		featureSummary,
		courseSummary,
		source: WAKAMATSU_SOURCE,
	};
}

function parseWakamatsuStartExhibition(html) {
	const $ = load(html);
	const table = $(".category-tenji table").first().get(0) ?? findTableByKeywords($, ["スタート展示", "今節平均", "スタート順"]);

	if (!table) {
		return [];
	}

	const startVisualMap = new Map();
	$(table)
		.find("td.com-yosou-suimen .suimen_div")
		.each((_, element) => {
			const imageSrc = $(element).find("img.boat").attr("src") ?? "";
			const frameNo = Number.parseInt(imageSrc.match(/img_boat_([1-6])\.png/)?.[1] ?? "", 10);
			const leftValue = Number.parseFloat((($(element).find("img.boat").attr("style") ?? "").match(/left:([\-\d.]+)%/)?.[1]) ?? "NaN");

			if (!Number.isFinite(frameNo)) {
				return;
			}

			startVisualMap.set(frameNo, {
				startType: readCellText($, $(element).find(".sd_area").first()),
				startTiming: readCellText($, $(element).find(".st_area").first()),
				startLaneOffset: Number.isFinite(leftValue) ? leftValue : null,
			});
		});

	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 5) {
				return;
			}

			const course = parseFrameNo(readCellText($, cells[0]));
			const frameNo = parseFrameNo(readCellText($, cells[1]));
			if (!course || !frameNo) {
				return;
			}

			const identity = parseWakamatsuIdentity($, cells[2]);
			const visual = startVisualMap.get(frameNo) ?? { startType: "", startTiming: "", startLaneOffset: null };

			rows.push({
				course,
				frameNo,
				playerName: identity.playerName,
				className: identity.className,
				registerNo: identity.registerNo,
				currentAverageStart: readCellText($, cells[3]),
				startOrder: readCellText($, cells[4]),
				startType: visual.startType,
				startTiming: visual.startTiming,
				startLaneOffset: visual.startLaneOffset,
				source: WAKAMATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.course - right.course);
}

function parseWakamatsuOriginalExhibition(html) {
	const $ = load(html);
	const table = $(".category-oriten table").first().get(0) ?? findTableByKeywords($, ["一周", "まわり足", "直線"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const bodyRows = $(table).find("tbody tr").toArray();
	for (let rowIndex = 0; rowIndex + 1 < bodyRows.length; rowIndex += 2) {
		const firstCells = $(bodyRows[rowIndex]).children("td,th").toArray();
		const secondCells = $(bodyRows[rowIndex + 1]).children("td,th").toArray();
		if (firstCells.length < 8) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = parseWakamatsuIdentity($, firstCells[1]);
		rows.push({
			frameNo,
			...identity,
			weight: readCellText($, firstCells[2]),
			weightAdjustment: readCellText($, secondCells[0]),
			tilt: readCellText($, firstCells[3]),
			exhibitionTime: readCellText($, firstCells[4]),
			oneLapTime: readCellText($, firstCells[5]),
			turnTime: readCellText($, firstCells[6]),
			straightTime: readCellText($, firstCells[7]),
			exhibitionEvaluation: "",
			memo: "若松公式 オリジナル展示データから取得",
			source: WAKAMATSU_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseWakamatsuSeriesResults(html) {
	const $ = load(html);
	const table = $(".category-setsukan table").first().get(0) ?? findTableByKeywords($, ["初日", "ST", "着"]);

	if (!table) {
		return [];
	}

	const dayLabels = $(table)
		.find("thead .nichime")
		.toArray()
		.flatMap((cell) => {
			const label = readCellText($, cell);
			const spanCount = Number.parseInt($(cell).attr("colspan") ?? "1", 10);
			if (!label) {
				return [];
			}
			const repeatCount = Number.isFinite(spanCount) && spanCount > 0 ? spanCount : 1;
			return Array.from({ length: repeatCount }, () => label);
		})
		.slice(0, 16);

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			if (firstCells.length < 5) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseWakamatsuIdentity($, firstCells[1]);
			const labeledRows = trList.map((rowElement, rowIndex) => {
				const cells = $(rowElement).children("td,th").toArray();
				const values = (rowIndex === 0 ? cells.slice(2) : cells).map((cell) => readCellText($, cell));
				return {
					label: values[0] ?? "",
					values: values.slice(1, 17),
				};
			});
			const rowMap = new Map(labeledRows.map((item) => [item.label, item.values]));

			rows.push({
				frameNo,
				className: identity.className,
				registerNo: identity.registerNo,
				playerName: identity.playerName,
				profile: identity.profile,
				raceNumbers: rowMap.get("R") ?? [],
				courses: rowMap.get("進") ?? [],
				startTimings: rowMap.get("ST") ?? [],
				startOrders: rowMap.get("S順") ?? [],
				finishOrders: rowMap.get("着") ?? [],
				dayLabels,
				source: WAKAMATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

export function parseWakamatsuCourseStats(html) {
	const $ = load(html);
	const table = $(".category-racecourse table").first().get(0) ?? findTableByKeywords($, ["進入コース", "進入回数", "平均ST"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			if (firstCells.length < 8) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseWakamatsuIdentity($, firstCells[1]);
			const courseRows = trList
				.map((rowElement) => {
					const cells = $(rowElement).children("td,th").toArray();
					const values = cells.length >= 8 ? cells.slice(2) : cells;
					return {
						courseNo: parseFrameNo(readCellText($, values[0])) ?? null,
						entryCount: readCellText($, values[1]),
						averageStart: readCellText($, values[2]),
						firstCount: readCellText($, values[3]),
						secondCount: readCellText($, values[4]),
						thirdCount: readCellText($, values[5]),
					};
				})
				.filter((row) => row.courseNo);

			rows.push({
				frameNo,
				className: identity.className,
				registerNo: identity.registerNo,
				playerName: identity.playerName,
				profile: identity.profile,
				courseRows,
				source: WAKAMATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseWakamatsuRecent3(html, { local = false } = {}) {
	const $ = load(html);
	const selector = local ? ".category-touchi table" : ".category-zenkoku table";
	const table = $(selector).first().get(0) ?? findTableByKeywords($, ["前節", "2節前", "3節前"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tbody tr").toArray();
	const labels = ["1節前", "2節前", "3節前"];

	for (let rowIndex = 0; rowIndex + 1 < trList.length; rowIndex += 2) {
		const mainCells = $(trList[rowIndex]).children("td,th").toArray();
		const subCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		if (mainCells.length < 5 || subCells.length < 3) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, mainCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = parseWakamatsuIdentity($, mainCells[1]);
		const histories = mainCells.slice(2, 5).map((cell, historyIndex) => {
			const cellScope = $(cell);
			return {
				label: labels[historyIndex] ?? `${historyIndex + 1}節前`,
				venueName: local ? WAKAMATSU_VENUE_NAME : readCellText($, cellScope.find(".item_jo_name").first()),
				grade: readCellText($, cellScope.find(".item_grade").first()),
				dateRange: readCellText($, cellScope.find(".item_date").first()),
				results: readCellText($, subCells[historyIndex]),
			};
		});

		rows.push({
			frameNo,
			className: identity.className,
			registerNo: identity.registerNo,
			playerName: identity.playerName,
			profile: identity.profile,
			histories,
			source: WAKAMATSU_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

export function parseWakamatsuNationalRecent3(html) {
	return parseWakamatsuRecent3(html, { local: false });
}

export function parseWakamatsuLocalRecent3(html) {
	return parseWakamatsuRecent3(html, { local: true });
}

export function parseWakamatsuFramePast10(html) {
	const $ = load(html);
	const table = $(".category-waku10 table").first().get(0) ?? findTableByKeywords($, ["枠番別データ", "平均ST"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = trList[1] ? $(trList[1]).children("td,th").toArray() : [];
			if (firstCells.length < 16) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			rows.push({
				frameNo,
				...parseWakamatsuIdentity($, firstCells[1]),
				courseHistory: firstCells.slice(3, 13).map((cell) => readPastCourseCell($, cell)).slice(0, 10),
				finishHistory: secondCells.slice(1, 11).map((cell) => readCellText($, cell)).slice(0, 10),
				startTimingHistory: [],
				frameWinRate: readCellText($, firstCells[13]),
				frameAverageStart: readCellText($, firstCells[14]),
				frameStartOrder: readCellText($, firstCells[15]),
				source: WAKAMATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseWakamatsuScoreRateGuide(html) {
	const $ = load(html);
	const table = $(".category-tokuhayami table").first().get(0) ?? findTableByKeywords($, ["得点率", "1着", "6着"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 9) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = cells.length >= 11 ? parseWakamatsuIdentity($, cells[1]) : { registrationNo: "", playerName: "", className: "" };
			const offset = cells.length >= 11 ? 2 : 1;

			rows.push({
				frameNo,
				registrationNo: identity.registrationNo ?? "",
				playerName: identity.playerName ?? "",
				className: identity.className ?? "",
				averageStart: "",
				winRate: "",
				secondRate: "",
				localWinRate: "",
				localSecondRate: "",
				motorNo: "",
				motorSecondRate: "",
				scoreRate: readCellText($, cells[offset]),
				scoreRank: readCellText($, cells[offset + 1]),
				scoreAfterFirst: readCellText($, cells[offset + 2]),
				scoreAfterSecond: readCellText($, cells[offset + 3]),
				scoreAfterThird: readCellText($, cells[offset + 4]),
				scoreAfterFourth: readCellText($, cells[offset + 5]),
				scoreAfterFifth: readCellText($, cells[offset + 6]),
				scoreAfterSixth: readCellText($, cells[offset + 7]),
				scoreBorderMemo: readCellText($, cells[offset + 8]),
				source: WAKAMATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseWakamatsuMotorHistory(html, entryRow) {
	const $ = load(html);
	const summaryCells = $("#MotorSeiseki tr").eq(1).children("td,th").toArray();
	const sectionEntries = [];

	$(".motor_p")
		.toArray()
		.forEach((section) => {
			const sectionScope = $(section);
			const seriesTitle = readCellText($, sectionScope.find("h4").first());
			if (!seriesTitle) {
				return;
			}

			const usedText = readCellText($, sectionScope.find(".text-center").first());
			if (usedText.includes("使用されていません")) {
				sectionEntries.push({
					seriesTitle,
					registerNo: "",
					playerName: "",
					results: [],
					note: usedText,
				});
				return;
			}

			const racerText = compactText(sectionScope.find(".msenshu .senshuwaku").text());
			const racerMatch = racerText.match(/(\d+)\/(.+)$/);
			const results = [];
			sectionScope
				.find("table.motor_table tr")
				.slice(1)
				.each((_, rowElement) => {
					const cells = $(rowElement).children("td,th").toArray();
					if (cells.length < 9) {
						return;
					}

					results.push({
						dayLabel: readCellText($, cells[0]),
						raceNo: readCellText($, cells[1]),
						raceName: readCellText($, cells[2]),
						frameNo: readCellText($, cells[3]),
						finishOrder: readCellText($, cells[4]),
						course: readCellText($, cells[5]),
						startTiming: readCellText($, cells[6]),
						winningMove: readCellText($, cells[7]),
						maintenance: readCellText($, cells[8]),
					});
				});

			sectionEntries.push({
				seriesTitle,
				registerNo: racerMatch?.[1] ?? "",
				playerName: compactText(racerMatch?.[2] ?? ""),
				results,
				note: "",
			});
		});

	const firstUsed = sectionEntries.find((entry) => entry.playerName || entry.results.length > 0) ?? { playerName: "", results: [] };
	const bestResults = summaryCells.map((cell) => readCellText($, cell));

	return {
		motorSummary: {
			frameNo: entryRow.frameNo,
			motorNo: entryRow.motorNo,
			previousUser: firstUsed.playerName,
			recentResults: firstUsed.results.slice(0, 3).map((result) => [result.dayLabel, result.raceNo, result.finishOrder].filter(Boolean).join(" ")).filter(Boolean).join(" / "),
			motorGrade: bestResults[1] ?? "",
			comment: `勝率 ${bestResults[0] ?? "-"} / 2連率 ${bestResults[1] ?? "-"} / 優出 ${bestResults[9] ?? "-"} / 優勝 ${bestResults[10] ?? "-"}`,
			source: WAKAMATSU_SOURCE,
		},
		motorHistory: {
			frameNo: entryRow.frameNo,
			className: entryRow.className,
			registerNo: entryRow.registerNo,
			playerName: entryRow.playerName,
			profile: entryRow.profile,
			motorNo: entryRow.motorNo,
			motorWinRate: bestResults[0] ?? "",
			motorSecondRate: bestResults[1] ?? "",
			firstCount: bestResults[2] ?? "",
			secondCount: bestResults[3] ?? "",
			thirdCount: bestResults[4] ?? "",
			fourthCount: bestResults[5] ?? "",
			fifthCount: bestResults[6] ?? "",
			sixthCount: bestResults[7] ?? "",
			starts: bestResults[8] ?? "",
			finals: bestResults[9] ?? "",
			championships: bestResults[10] ?? "",
			bestExhibitionTime: bestResults[11] ?? "",
			bestOneLapTime: bestResults[12] ?? "",
			bestStraightTime: bestResults[13] ?? "",
			bestTurnTime: bestResults[14] ?? "",
			bestTime: bestResults[15] ?? "",
			historyEntries: sectionEntries,
			source: WAKAMATSU_SOURCE,
		},
	};
}

function parseTokuyamaOriginalExhibition(html) {
	const $ = load(html);
	const table = $("table.c_table.group.cyokuzen").first().get(0) ?? findTableByKeywords($, ["展示タイム", "一周", "まわり足"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const bodyRows = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex + 1 < bodyRows.length; rowIndex += 2) {
		const firstRow = $(bodyRows[rowIndex]);
		const secondRow = $(bodyRows[rowIndex + 1]);
		const frameNo = parseFrameNo(readCellText($, firstRow.find("td.waku,th.waku").first()));

		if (!frameNo) {
			continue;
		}

		const identity = parseTokuyamaIdentity($, firstRow.find("td.com-racer-data, td[class*='tei_sub_color']").first());
		const partsExchange = readCellText($, secondRow.find("td.col-buhin").first());
		const previousRaceInfo = [
			readCellText($, firstRow.find("td.col13").first()),
			readCellText($, firstRow.find("td.col14").first()),
			readCellText($, firstRow.find("td.col15").first()),
			readCellText($, firstRow.find("td.col16").first()),
		].filter(Boolean).join(" / ");

		rows.push({
			frameNo,
			...identity,
			weight: readCellText($, firstRow.find("td.col5").first()),
			weightAdjustment: readCellText($, firstRow.find("td.col6").first()),
			motorNo: readCellText($, firstRow.find("td.col7").first()),
			motorSecondRate: readCellText($, firstRow.find("td.col8").first()),
			tilt: readCellText($, firstRow.find("td.col9").first()),
			exhibitionTime: readCellText($, firstRow.find("td.col10").first()),
			oneLapTime: readCellText($, firstRow.find("td.col11").first()),
			turnTime: readCellText($, firstRow.find("td.col12").first()),
			straightTime: "",
			exhibitionEvaluation: readCellText($, firstRow.find("td.col1").first()),
			memo: [
				partsExchange ? `部品交換 ${partsExchange}` : "",
				previousRaceInfo ? `前走 ${previousRaceInfo}` : "",
			].filter(Boolean).join(" / "),
			source: TOKUYAMA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTokuyamaMotorSummary(html) {
	const $ = load(html);
	const table = $("table.c_table.motor_history").first().get(0) ?? findTableByKeywords($, ["モーター履歴", "使用選手", "節間成績"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const bodyRows = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex + 2 < bodyRows.length; rowIndex += 3) {
		const firstRow = $(bodyRows[rowIndex]);
		const secondRow = $(bodyRows[rowIndex + 1]);
		const thirdRow = $(bodyRows[rowIndex + 2]);
		const frameNo = parseFrameNo(readCellText($, firstRow.find("td.col1,th.col1").first()));

		if (!frameNo) {
			continue;
		}

		const identity = parseTokuyamaIdentity($, firstRow.find("td.col2").first());
		const motorSegments = readCellSegments($, firstRow.find("td.col3").first());
		const historyEntries = [firstRow, secondRow, thirdRow]
			.map((row) => ({
				label: readCellText($, row.find("td.col6").first()),
				playerName: readCellText($, row.find("td.col7").first()),
				results: readCellText($, row.find("td.col8").first()),
			}))
			.filter((item) => item.label || item.playerName || item.results);
		const motorGrade = [
			`出${parseTokuyamaMotorMark($, firstRow.find("td[class^='col4']").first()) || "-"}`,
			`伸${parseTokuyamaMotorMark($, secondRow.find("td[class^='col4']").first()) || "-"}`,
			`回${parseTokuyamaMotorMark($, thirdRow.find("td[class^='col4']").first()) || "-"}`,
		].join(" / ");

		rows.push({
			frameNo,
			...identity,
			motorNo: motorSegments[0] ?? "",
			motorSecondRate: motorSegments[1] ?? "",
			previousUser: historyEntries[0]?.playerName ?? "",
			recentResults: historyEntries[0]?.results ?? "",
			motorGrade,
			comment: historyEntries
				.map((item) => [item.label, item.playerName, item.results].filter(Boolean).join(" "))
				.filter(Boolean)
				.join(" / "),
			source: TOKUYAMA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTokuyamaAbilityIndex(html) {
	const $ = load(html);
	const table = $("table.c_table").first().get(0) ?? findTableByKeywords($, ["能力指数", "枠相性", "ST力"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 5) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			rows.push({
				frameNo,
				abilityValue: readCellText($, cells[2]),
				frameCompatibility: readCellText($, cells[3]),
				startPower: readCellText($, cells[4]),
				source: TOKUYAMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

export function parseTokuyamaFramePast10(html) {
	const $ = load(html);
	const table = $("table.c_table.group").first().get(0) ?? findTableByKeywords($, ["枠番別データ", "平均ST", "前走"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.children("tbody")
		.each((_, bodyElement) => {
			const trList = $(bodyElement).children("tr").toArray();
			if (trList.length < 2) {
				return;
			}

			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = $(trList[1]).children("td,th").toArray();
			if (firstCells.length < 16 || secondCells.length < 11) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTokuyamaIdentity($, firstCells[1]);
			rows.push({
				frameNo,
				className: identity.className,
				registrationNo: identity.registrationNo,
				registerNo: identity.registerNo,
				playerName: identity.playerName,
				profile: identity.profile,
				courseHistory: firstCells.slice(3, 13).map((cell) => readCellText($, cell)).slice(0, 10),
				finishHistory: secondCells.slice(1, 11).map((cell) => readCellText($, cell)).slice(0, 10),
				startTimingHistory: [],
				frameWinRate: readCellText($, firstCells[13]),
				frameAverageStart: readCellText($, firstCells[14]),
				frameStartOrder: readCellText($, firstCells[15]),
				source: TOKUYAMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTokuyamaScoreRateGuide(html) {
	const $ = load(html);
	const table = $("table.c_table").first().get(0) ?? findTableByKeywords($, ["得点率", "順位", "1着", "6着"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 11) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTokuyamaIdentity($, cells[1]);
			rows.push({
				frameNo,
				registrationNo: identity.registrationNo,
				registerNo: identity.registerNo,
				playerName: identity.playerName,
				className: identity.className,
				scoreRate: readCellText($, cells[2]),
				source: TOKUYAMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTokuyamaSectionResults(html) {
	const $ = load(html);
	const table = $("table.c_table").first().get(0) ?? findTableByKeywords($, ["ST", "着"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex + 3 < trList.length; rowIndex += 4) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		const secondCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		const thirdCells = $(trList[rowIndex + 2]).children("td,th").toArray();
		const fourthCells = $(trList[rowIndex + 3]).children("td,th").toArray();
		const frameNo = parseFrameNo(readCellText($, firstCells[0]));

		if (!frameNo) {
			continue;
		}

		const raceNumbers = firstCells.slice(3).map((cell) => readCellText($, cell)).slice(0, 12);
		const courses = secondCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12);
		const startTimings = thirdCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12);
		const finishOrders = fourthCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12);
		const sectionResults = raceNumbers
			.map((raceNo, index) => ({
				raceNo,
				course: courses[index] ?? "",
				startTiming: startTimings[index] ?? "",
				finishOrder: finishOrders[index] ?? "",
			}))
			.filter((item) => item.raceNo && item.raceNo !== "-")
			.map((item) => `${item.raceNo}R ${item.course && item.course !== "-" ? `${item.course}コース` : ""} ${item.startTiming && item.startTiming !== "-" ? `ST${item.startTiming}` : ""} ${item.finishOrder && item.finishOrder !== "-" ? `${item.finishOrder}着` : ""}`.replace(/\s+/g, " ").trim())
			.join(" / ");

		rows.push({
			frameNo,
			sectionResults,
			source: TOKUYAMA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTokuyamaTideInfo(html, date) {
	const $ = load(html);
	const table = findTableByKeywords($, ["日付", "干潮", "満潮"]);

	if (!table) {
		return null;
	}

	const targetDate = String(date ?? "").replaceAll("-", "/");
	let matchedRow = null;

	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			if (matchedRow) {
				return;
			}

			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 5) {
				return;
			}

			const rowDate = readCellText($, cells[0]);
			if (rowDate !== targetDate) {
				return;
			}

			matchedRow = {
				date: rowDate,
				lowTideTime: readCellText($, cells[1]),
				lowTideLevel: readCellText($, cells[2]),
				highTideTime: readCellText($, cells[3]),
				highTideLevel: readCellText($, cells[4]),
			};
		});

	if (!matchedRow) {
		return null;
	}

	return {
		...matchedRow,
		dayLabel: "",
		tideType: "",
		source: TOKUYAMA_SOURCE,
	};
}

function parseTokuyamaWaterSurfaceInfo(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["水質", "干満の差", "チルト角度", "水面特性"]);

	if (!table) {
		return null;
	}

	const valueMap = new Map();
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 2) {
				return;
			}

			valueMap.set(readCellText($, cells[0]), readCellText($, cells[1]));
		});

	const surfaceSummary = [
		valueMap.get("水質") ? `水質 ${valueMap.get("水質")}` : "",
		valueMap.get("干満の差") ? `干満の差 ${valueMap.get("干満の差")}` : "",
		valueMap.get("チルト角度") ? `チルト角度 ${valueMap.get("チルト角度")}` : "",
	].filter(Boolean).join(" / ");
	const featureSummary = compactText(valueMap.get("水面特性") ?? "");
	const courseSummary = compactText(valueMap.get("レース特徴") ?? "");

	if (!surfaceSummary && !featureSummary && !courseSummary) {
		return null;
	}

	return {
		surfaceSummary,
		featureSummary,
		courseSummary,
		source: TOKUYAMA_SOURCE,
	};
}

async function fetchTokuyamaRaceExtra({ date, raceNo }) {
	let frameEvidence;
	const settled = await Promise.allSettled([
		fetchHtml(toTokuyamaYosouUrl({ date, raceNo, type: "tenji" })),
		fetchHtml(toTokuyamaYosouUrl({ date, raceNo, type: "motor_history" })),
		fetchHtml(toTokuyamaYosouUrl({ date, raceNo, type: "capability_index" })),
		fetchHtml(toTokuyamaYosouUrl({ date, raceNo, type: "waku10" }),ev=>{frameEvidence=ev;}),
		fetchHtml(toTokuyamaYosouUrl({ date, raceNo, type: "tokuhayami" })),
		fetchHtml(toTokuyamaYosouUrl({ date, raceNo, type: "setsukan" })),
	]);
	const tenjiHtml = settled[0]?.status === "fulfilled" ? settled[0].value : "";
	const motorHistoryHtml = settled[1]?.status === "fulfilled" ? settled[1].value : "";
	const capabilityHtml = settled[2]?.status === "fulfilled" ? settled[2].value : "";
	const framePast10Html = settled[3]?.status === "fulfilled" ? settled[3].value : "";
	const scoreHtml = settled[4]?.status === "fulfilled" ? settled[4].value : "";
	const sectionHtml = settled[5]?.status === "fulfilled" ? settled[5].value : "";
	const originalExhibition = tenjiHtml ? parseTokuyamaOriginalExhibition(tenjiHtml) : [];
	const motorSummary = motorHistoryHtml ? parseTokuyamaMotorSummary(motorHistoryHtml) : [];
	const abilityIndex = capabilityHtml ? parseTokuyamaAbilityIndex(capabilityHtml) : [];
	const tokuyamaFramePast10 = framePast10Html ? attachHistoryEvidence(parseTokuyamaFramePast10(framePast10Html),frameEvidence) : [];
	const sectionResultsByFrame = new Map(
		(sectionHtml ? parseTokuyamaSectionResults(sectionHtml) : []).map((row) => [row.frameNo, row.sectionResults]),
	);
	const scoreQuickLook = scoreHtml
		? parseTokuyamaScoreRateGuide(scoreHtml).map((row) => ({
			...row,
			sectionResults: sectionResultsByFrame.get(row.frameNo) ?? "",
		}))
		: [];
	const officialBeforeInfo = scoreQuickLook.length > 0
		? {
			status: "available",
			source: TOKUYAMA_SOURCE,
			scoreQuickLook,
		}
		: null;

	console.log(
		`[venue-extras] tokuyama ${raceNo}R: exhibition ${originalExhibition.length} / motor ${motorSummary.length} / ability ${abilityIndex.length} / frame10 ${tokuyamaFramePast10.length} / score ${scoreQuickLook.length}`,
	);

	if (!originalExhibition.length && !motorSummary.length && !abilityIndex.length && !tokuyamaFramePast10.length && !scoreQuickLook.length) {
		return {
			raceNo,
			status: "waiting",
			source: TOKUYAMA_SOURCE,
			sourceType: "official-venue-yosou-tabs",
			originalExhibition: [],
			motorSummary: [],
			abilityIndex: [],
			tokuyamaFramePast10: [],
		};
	}

	return {
		raceNo,
		status: "available",
		source: TOKUYAMA_SOURCE,
		sourceType: "official-venue-yosou-tabs",
		officialBeforeInfo,
		originalExhibition,
		motorSummary,
		abilityIndex,
		tokuyamaFramePast10,
	};
}

async function createTokuyamaVenue(feed, date) {
	const tokuyamaVenue = findVenue(feed, TOKUYAMA_VENUE_NAME);

	if (!tokuyamaVenue) {
		console.log("[venue-extras] tokuyama: not held today");
		return null;
	}

	try {
		const races = getRaceList(tokuyamaVenue);
		const [tideHtml, waterSurfaceHtml] = await Promise.all([
			fetchHtml(TOKUYAMA_TIDE_URL).catch(() => ""),
			fetchHtml(TOKUYAMA_WATER_SURFACE_URL).catch(() => ""),
		]);
		const tideInfo = tideHtml ? parseTokuyamaTideInfo(tideHtml, date) : null;
		const waterSurfaceInfo = waterSurfaceHtml ? parseTokuyamaWaterSurfaceInfo(waterSurfaceHtml) : null;
		const raceExtras = [];

		for (const race of races) {
			raceExtras.push(await fetchTokuyamaRaceExtra({ date, raceNo: race.raceNo }));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;
		console.log(
			`[venue-extras] tokuyama: ${availableRaceCount}/${raceExtras.length} races${tideInfo ? " + tide" : ""}${waterSurfaceInfo ? " + water surface" : ""}`,
		);

		return {
			venueCode: String(tokuyamaVenue.venueCode ?? "18"),
			venueName: TOKUYAMA_VENUE_NAME,
			source: TOKUYAMA_SOURCE,
			isAvailable: availableRaceCount > 0 || Boolean(tideInfo || waterSurfaceInfo),
			status: availableRaceCount > 0 || tideInfo || waterSurfaceInfo ? "available" : "waiting-tokuyama-data",
			note: "徳山公式HPの展示情報・モーター履歴・能力指数・得点率早見・潮見表・水面特性を取得",
			tideInfo,
			waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] tokuyama failed: ${error.message}`);

		return {
			venueCode: String(tokuyamaVenue.venueCode ?? "18"),
			venueName: TOKUYAMA_VENUE_NAME,
			source: TOKUYAMA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `徳山公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

function parseBiwakoPartsExchangeMap(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["部品交換", "展示タイム", "体重"]);

	if (!table) {
		return new Map();
	}

	const rowMap = new Map();

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const rows = $(tbody).find("tr").toArray();
			const firstCells = $(rows[0]).children("td,th").toArray();
			const partsCell = rows[2] ? $(rows[2]).children("td,th").first() : null;
			const frameNo = parseFrameNo(readCellText($, firstCells[0]));

			if (!frameNo) {
				return;
			}

			rowMap.set(frameNo, readCellText($, partsCell));
		});

	return rowMap;
}

function parseBiwakoBeforeInfo(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["展示タイム", "体重", "チルト", "部品交換"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = trList[1] ? $(trList[1]).children("td,th").toArray() : [];
			const partsCell = trList[2] ? $(trList[2]).children("td,th").first() : null;

			if (firstCells.length < 7) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseBiwakoIdentity($, firstCells[1]);

			rows.push({
				frameNo,
				registrationNo: identity.registrationNo,
				registerNo: identity.registrationNo,
				playerName: identity.playerName,
				className: identity.className,
				profile: identity.profile,
				exhibitionTime: readCellText($, firstCells[2]),
				weight: readCellText($, firstCells[3]),
				adjustmentWeight: readCellText($, secondCells[0]),
				liner: readCellText($, firstCells[4]),
				transom: readCellText($, firstCells[5]),
				tilt: readCellText($, firstCells[6]),
				previousRaceNo: readCellText($, firstCells[7]),
				previousCourse: readCellText($, firstCells[8]),
				previousStartTiming: readCellText($, firstCells[9]),
				previousFinish: readCellText($, firstCells[10]),
				partsExchange: readCellText($, partsCell),
				source: BIWAKO_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseBiwakoOriginalExhibition(html) {
	const $ = load(html);
	const table =
		$(".cyokuzen.oriten table")
			.toArray()
			.find((element) => {
				const sectionText = compactText($(element).closest(".yosou, .cyokuzen, body").text()).replaceAll(" ", "");
				return sectionText.includes("オリジナル展示") && sectionText.includes("一周") && sectionText.includes("まわり足") && sectionText.includes("直線");
			}) ?? findTableByKeywords($, ["一周", "まわり足", "直線"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex < trList.length; rowIndex += 2) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		const secondCells = trList[rowIndex + 1] ? $(trList[rowIndex + 1]).children("td,th").toArray() : [];

		if (firstCells.length < 8) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = parseBiwakoIdentity($, firstCells[1]);

		rows.push({
			frameNo,
			registrationNo: identity.registrationNo,
			playerName: identity.playerName,
			profile: identity.profile,
			weight: readCellText($, firstCells[2]),
			weightAdjustment: readCellText($, secondCells[0]),
			tilt: readCellText($, firstCells[3]),
			exhibitionTime: readCellText($, firstCells[4]),
			oneLapTime: readCellText($, firstCells[5]),
			turnTime: readCellText($, firstCells[6]),
			straightTime: readCellText($, firstCells[7]),
			exhibitionEvaluation: "",
			memo: "びわこ公式 オリジナル展示から取得",
			source: BIWAKO_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseBiwakoStartExhibition(html) {
	const $ = load(html);
	const table = $(".cyokuzen.st table").first().get(0) ?? findTableByKeywords($, ["スタート順", "ST"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody tr")
		.each((rowIndex, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();

			if (cells.length < 8) {
				return;
			}

			const course = parseFrameNo(readCellText($, cells[0])) ?? rowIndex + 1;
			const frameNo = parseFrameNo(readCellText($, cells[1]));
			if (!frameNo) {
				return;
			}

			const identity = parseBiwakoIdentity($, cells[2]);
			const laneOffset = parseBiwakoStartLaneOffset($(cells[5]).find(".stTen").attr("style"));

			rows.push({
				course,
				frameNo,
				playerName: identity.playerName,
				className: identity.className,
				registerNo: identity.registerNo,
				currentAverageStart: readCellText($, cells[3]),
				style: "",
				startTiming: readCellText($, cells[7]),
				startOrder: readCellText($, cells[4]),
				startLaneOffset: laneOffset,
				source: BIWAKO_SOURCE,
			});
		});

	return rows.sort((left, right) => left.course - right.course);
}

function parseBiwakoFramePast10(html) {
	const $ = load(html);
	const table = $(".category-waku10 table").first().get(0) ?? findTableByKeywords($, ["枠番別データ", "平均ST", "スタート順"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = trList[1] ? $(trList[1]).children("td,th").toArray() : [];

			if (firstCells.length < 16) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseBiwakoIdentity($, firstCells[1]);

			rows.push({
				frameNo,
				className: identity.className,
				registerNo: identity.registerNo,
				playerName: identity.playerName,
				profile: identity.profile,
				courseHistory: firstCells.slice(3, 13).map((cell) => readCellText($, cell)).slice(0, 10),
				finishHistory: secondCells.slice(1, 11).map((cell) => readCellText($, cell)).slice(0, 10),
				startTimingHistory: [],
				frameWinRate: readCellText($, firstCells[13]),
				frameAverageStart: readCellText($, firstCells[14]),
				frameStartOrder: readCellText($, firstCells[15]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseBiwakoScoreRateGuide(html) {
	const $ = load(html);
	const table = $(".category-tokuten table").first().get(0) ?? findTableByKeywords($, ["得点", "1着", "6着"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();

			if (cells.length < 11) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseBiwakoIdentity($, cells[1]);

			rows.push({
				frameNo,
				registrationNo: identity.registrationNo,
				playerName: identity.playerName,
				className: identity.className,
				averageStart: "",
				winRate: "",
				secondRate: "",
				localWinRate: "",
				localSecondRate: "",
				motorNo: "",
				motorSecondRate: "",
				scoreRate: readCellText($, cells[2]),
				scoreRank: readCellText($, cells[3]),
				scoreAfterFirst: readCellText($, cells[4]),
				scoreAfterSecond: readCellText($, cells[5]),
				scoreAfterThird: readCellText($, cells[6]),
				scoreAfterFourth: readCellText($, cells[7]),
				scoreAfterFifth: readCellText($, cells[8]),
				scoreAfterSixth: readCellText($, cells[9]),
				scoreBorder: readCellText($, cells[10]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseBiwakoSeriesResults(html) {
	const $ = load(html);
	const table = $(".category-setsukan table").first().get(0) ?? findTableByKeywords($, ["節間成績", "初日", "ST", "着"]);

	if (!table) {
		return [];
	}

	const dayLabels = $(table)
		.find("thead tr")
		.eq(1)
		.children("th")
		.toArray()
		.slice(1)
		.flatMap((cell) => {
			const label = readCellText($, cell);
			const spanCount = Number.parseInt($(cell).attr("colspan") ?? "1", 10);
			if (!label) {
				return [];
			}

			const repeatCount = Number.isFinite(spanCount) && spanCount > 0 ? spanCount : 1;
			return Array.from({ length: repeatCount }, () => label);
		})
		.slice(0, 12);

	const rows = [];
	const tbodyRows = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex + 3 < tbodyRows.length; rowIndex += 4) {
		const firstCells = $(tbodyRows[rowIndex]).children("td,th").toArray();
		const secondCells = $(tbodyRows[rowIndex + 1]).children("td,th").toArray();
		const thirdCells = $(tbodyRows[rowIndex + 2]).children("td,th").toArray();
		const fourthCells = $(tbodyRows[rowIndex + 3]).children("td,th").toArray();

		if (firstCells.length < 5) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = parseBiwakoIdentity($, firstCells[1]);

		rows.push({
			frameNo,
			className: identity.className,
			registerNo: identity.registerNo,
			playerName: identity.playerName,
			profile: identity.profile,
			raceNumbers: firstCells.slice(3).map((cell) => readCellText($, cell)).slice(0, 12),
			courses: secondCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12),
			startTimings: thirdCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12),
			finishOrders: fourthCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12),
			dayLabels,
			source: BIWAKO_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseBiwakoTimerank(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["前検タイム", "モーター", "ボート"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 8) {
				return;
			}

			const rank = readCellText($, cells[0]);
			const registrationNo = readCellText($, cells[1]);
			if (!/^\d+$/.test(rank) || !/^\d{4}$/.test(registrationNo)) {
				return;
			}

			rows.push({
				rank,
				registrationNo,
				playerName: readCellText($, cells[2]),
				motorNo: readCellText($, cells[3]),
				motorSecondRate: readCellText($, cells[4]),
				boatNo: readCellText($, cells[5]),
				boatSecondRate: readCellText($, cells[6]),
				precheckTime: readCellText($, cells[7]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows;
}

function parseBiwakoMotorRanking(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["モーター番号", "2連対率", "勝率"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 7) {
				return;
			}

			const rank = readCellText($, cells[0]);
			const motorNo = readCellText($, cells[2]);
			if (!/^\d+$/.test(rank) || !/^\d+$/.test(motorNo)) {
				return;
			}

			rows.push({
				rank,
				previousRank: readCellText($, cells[1]).replace(/[()]/g, ""),
				motorNo,
				motorSecondRate: readCellText($, cells[3]),
				motorWinRate: readCellText($, cells[4]),
				motorFinalCount: readCellText($, cells[5]),
				motorChampionshipCount: readCellText($, cells[6]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows;
}

function parseBiwakoBoatData(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["ボート番号", "2連対率", "事故率"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 12) {
				return;
			}

			const boatNo = readCellText($, cells[0]);
			if (!/^\d+$/.test(boatNo)) {
				return;
			}

			rows.push({
				boatNo,
				calculationPeriod: readCellText($, cells[1]),
				sections: readCellText($, cells[2]),
				boatSecondRate: readCellText($, cells[3]),
				boatWinRate: readCellText($, cells[4]),
				boatAccidentRate: readCellText($, cells[5]),
				firstCount: readCellText($, cells[6]),
				secondCount: readCellText($, cells[7]),
				thirdCount: readCellText($, cells[8]),
				boatStarts: readCellText($, cells[9]),
				boatFinalCount: readCellText($, cells[10]),
				boatChampionshipCount: readCellText($, cells[11]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows;
}

function parseBiwakoScoreRanking(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["順位", "登録番号", "得点率", "節間成績"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 7) {
				return;
			}

			const rank = readCellText($, cells[0]);
			const registrationNo = readCellText($, cells[1]);
			if (!/^\d+$/.test(rank) || !/^\d{4}$/.test(registrationNo)) {
				return;
			}

			rows.push({
				rank,
				registrationNo,
				playerName: readCellText($, cells[2]),
				scoreRate: readCellText($, cells[3]),
				score: readCellText($, cells[4]),
				penalty: readCellText($, cells[5]),
				starts: readCellText($, cells[6]),
				sectionResults: readCellText($, cells[7]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows;
}

function parseBiwakoRacerCourseStats(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["進入率", "平均ST", "1着率", "6着率"]);

	if (!table) {
		return [];
	}

	const rows = [];
	let currentFrameNo = null;
	let currentPlayerName = "";

	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length === 11) {
				currentFrameNo = parseFrameNo(readCellText($, cells[0]));
				currentPlayerName = readCellText($, cells[1]);
				if (!currentFrameNo) {
					return;
				}
				rows.push({
					frameNo: currentFrameNo,
					playerName: currentPlayerName,
					course: readCellText($, cells[2]),
					entryRate: readCellText($, cells[3]),
					averageStartTiming: readCellText($, cells[4]),
					firstRate: readCellText($, cells[5]),
					secondRate: readCellText($, cells[6]),
					thirdRate: readCellText($, cells[7]),
					fourthRate: readCellText($, cells[8]),
					fifthRate: readCellText($, cells[9]),
					sixthRate: readCellText($, cells[10]),
					source: BIWAKO_SOURCE,
				});
				return;
			}

			if (cells.length === 9 && currentFrameNo) {
				rows.push({
					frameNo: currentFrameNo,
					playerName: currentPlayerName,
					course: readCellText($, cells[0]),
					entryRate: readCellText($, cells[1]),
					averageStartTiming: readCellText($, cells[2]),
					firstRate: readCellText($, cells[3]),
					secondRate: readCellText($, cells[4]),
					thirdRate: readCellText($, cells[5]),
					fourthRate: readCellText($, cells[6]),
					fifthRate: readCellText($, cells[7]),
					sixthRate: readCellText($, cells[8]),
					source: BIWAKO_SOURCE,
				});
			}
		});

	return rows;
}

function parseBiwakoCurrentSeriesCourseStats(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["開催", "コース", "着"]);

	if (!table) {
		return [];
	}

	const rows = [];
	let currentDayLabel = "";

	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 7) {
				return;
			}

			const hasDay = cells.length >= 8;
			const offset = hasDay ? 1 : 0;
			if (hasDay) {
				currentDayLabel = readCellText($, cells[0]);
			}

			const course = readCellText($, cells[offset]);
			if (!/^[1-6]$/.test(course)) {
				return;
			}

			rows.push({
				dayLabel: currentDayLabel,
				course,
				firstCount: readCellText($, cells[offset + 1]),
				secondCount: readCellText($, cells[offset + 2]),
				thirdCount: readCellText($, cells[offset + 3]),
				fourthCount: readCellText($, cells[offset + 4]),
				fifthCount: readCellText($, cells[offset + 5]),
				sixthCount: readCellText($, cells[offset + 6]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows;
}

function parseBiwakoCurrentSeriesWinningMethods(html) {
	const $ = load(html);
	const table = $("table").toArray().find((element) => compactText($(element).text()).includes("決まり手")) ?? null;

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 7) {
				return;
			}

			const dayLabel = readCellText($, cells[0]);
			if (!dayLabel || dayLabel === "決まり手") {
				return;
			}

			rows.push({
				dayLabel,
				nige: readCellText($, cells[1]),
				makuri: readCellText($, cells[2]),
				sashi: readCellText($, cells[3]),
				makuriSashi: readCellText($, cells[4]),
				nuki: readCellText($, cells[5]),
				megumare: readCellText($, cells[6]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows;
}

function parseBiwakoWaterSurface(html) {
	const $ = load(html);
	const overviewTable = findTableByKeywords($, ["水質", "チルト角度"]);
	const featureTable = findTableByKeywords($, ["水面特性", "レースの特徴"]);

	const readTwoColumnValue = (table, label) => {
		if (!table) {
			return "";
		}

		let value = "";
		$(table)
			.find("tr")
			.each((_, rowElement) => {
				const cells = $(rowElement).children("td,th").toArray();
				if (cells.length < 2 || readCellText($, cells[0]) !== label) {
					return;
				}

				value = cells.slice(1).map((cell) => readCellText($, cell)).filter(Boolean).join(" / ");
			});
		return value;
	};

	const waterType = readTwoColumnValue(overviewTable, "水質");
	const waterLevelChange = readTwoColumnValue(overviewTable, "流れ・水位変化");
	const allowedTiltAngles = readTwoColumnValue(overviewTable, "チルト角度");
	const characteristics = readTwoColumnValue(featureTable, "水面特性");
	const raceCharacteristics = readTwoColumnValue(featureTable, "レースの特徴");

	if (!waterType && !waterLevelChange && !allowedTiltAngles && !characteristics && !raceCharacteristics) {
		return null;
	}

	return {
		waterType,
		waterLevelChange,
		allowedTiltAngles,
		characteristics,
		raceCharacteristics,
		surfaceSummary: [waterType ? `水質 ${waterType}` : "", waterLevelChange ? `水位変化 ${waterLevelChange}` : ""].filter(Boolean).join(" / "),
		featureSummary: characteristics,
		courseSummary: raceCharacteristics,
		source: BIWAKO_SOURCE,
	};
}

function parseBiwakoResultList(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["レース", "2連勝単式", "3連勝単式"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 5) {
				return;
			}

			const raceLabel = readCellText($, cells[0]);
			const raceNoMatch = raceLabel.match(/^(\d+)R$/);
			if (!raceNoMatch) {
				return;
			}

			rows.push({
				raceNo: Number(raceNoMatch[1]),
				exacta: readCellText($, cells[1]),
				exactaPayout: readCellText($, cells[2]),
				trifecta: readCellText($, cells[3]),
				trifectaPayout: readCellText($, cells[4]),
				note: readCellText($, cells[5]),
				source: BIWAKO_SOURCE,
			});
		});

	return rows;
}

function getBiwakoRaceEntries(race) {
	const racers = Array.isArray(race?.racers) ? race.racers : [];
	return racers
		.map((racer) => ({
			frameNo: Number(racer.frameNo ?? racer.frame ?? racer.boatNumber),
			registrationNo: compactText(racer.registrationNo ?? racer.registerNo ?? racer.racerId),
			playerName: compactText(racer.playerName ?? racer.name ?? racer.boatRacerName),
			className: compactText(racer.class ?? racer.grade ?? racer.className),
			motorNo: compactText(racer.motorNo ?? racer.motorNumber),
			motorSecondRate: compactText(racer.motorSecondRate ?? racer.motorTwoRate),
			boatNo: compactText(racer.boatNo ?? racer.boatMotorNo ?? racer.boatEquipmentNo),
			boatSecondRate: compactText(racer.boatSecondRate ?? racer.boatTwoRate),
		}))
		.filter((row) => row.frameNo >= 1 && row.frameNo <= 6);
}

function findBiwakoByEntry(rows, entry, key) {
	return rows.find((row) =>
		(entry.registrationNo && row.registrationNo === entry.registrationNo) ||
		(entry[key] && row[key] === entry[key]) ||
		(entry.playerName && row.playerName === entry.playerName)
	) ?? null;
}

function createBiwakoMotorSummary(race, timerankRows, motorRows, boatRows) {
	return getBiwakoRaceEntries(race).map((entry) => {
		const timerank = findBiwakoByEntry(timerankRows, entry, "registrationNo");
		const motorNo = timerank?.motorNo || entry.motorNo;
		const boatNo = timerank?.boatNo || entry.boatNo;
		const motor = motorRows.find((row) => row.motorNo === motorNo) ?? null;
		const boat = boatRows.find((row) => row.boatNo === boatNo) ?? null;

		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			className: entry.className,
			motorNo,
			motorSecondRate: motor?.motorSecondRate || timerank?.motorSecondRate || entry.motorSecondRate,
			motorWinRate: motor?.motorWinRate || "",
			motorFinalCount: motor?.motorFinalCount || "",
			motorChampionshipCount: motor?.motorChampionshipCount || "",
			previousRank: motor?.previousRank || "",
			boatNo,
			boatSecondRate: boat?.boatSecondRate || timerank?.boatSecondRate || entry.boatSecondRate,
			boatWinRate: boat?.boatWinRate || "",
			boatAccidentRate: boat?.boatAccidentRate || "",
			boatStarts: boat?.boatStarts || "",
			boatFinalCount: boat?.boatFinalCount || "",
			boatChampionshipCount: boat?.boatChampionshipCount || "",
			precheckTime: timerank?.precheckTime || "",
			comment: [
				`M${motorNo || "-"} 2連率 ${motor?.motorSecondRate || timerank?.motorSecondRate || entry.motorSecondRate || "-"}`,
				motor?.motorWinRate ? `勝率 ${motor.motorWinRate}` : "",
				`B${boatNo || "-"} 2連率 ${boat?.boatSecondRate || timerank?.boatSecondRate || entry.boatSecondRate || "-"}`,
				timerank?.precheckTime ? `前検 ${timerank.precheckTime}` : "",
			].filter(Boolean).join(" / "),
			source: BIWAKO_SOURCE,
		};
	});
}

function createBiwakoRaceScoreRows(race, scoreRows, timerankRows) {
	return getBiwakoRaceEntries(race).map((entry) => {
		const scoreRow = findBiwakoByEntry(scoreRows, entry, "registrationNo");
		const timerank = findBiwakoByEntry(timerankRows, entry, "registrationNo");
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			className: entry.className,
			motorNo: timerank?.motorNo || entry.motorNo,
			motorSecondRate: timerank?.motorSecondRate || entry.motorSecondRate,
			boatNo: timerank?.boatNo || entry.boatNo,
			boatSecondRate: timerank?.boatSecondRate || entry.boatSecondRate,
			scoreRate: scoreRow?.scoreRate || "",
			scoreRank: scoreRow?.rank || "",
			score: scoreRow?.score || "",
			penalty: scoreRow?.penalty || "",
			starts: scoreRow?.starts || "",
			sectionResults: scoreRow?.sectionResults || "",
			source: scoreRow ? BIWAKO_SOURCE : BOATRACE_OFFICIAL_SOURCE,
		};
	});
}

function createBiwakoRaceCourseStats(race, courseRows) {
	const entries = getBiwakoRaceEntries(race);
	const allowedFrames = new Set(entries.map((entry) => entry.frameNo));
	return courseRows
		.filter((row) => allowedFrames.has(row.frameNo))
		.map((row) => ({
			...row,
			registrationNo: entries.find((entry) => entry.frameNo === row.frameNo)?.registrationNo || "",
			playerName: entries.find((entry) => entry.frameNo === row.frameNo)?.playerName || row.playerName,
		}));
}

function parseTamagawaEntryTable(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["平均 ST", "モーター", "ボート"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td").toArray();

			if (cells.length < 10) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[1]));
			if (!frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, cells[2]);
			if (!identity.playerName) {
				return;
			}

			const national = readCellSegments($, cells[5]);
			const local = readCellSegments($, cells[6]);
			const motor = readCellSegments($, cells[7]);
			const boat = readCellSegments($, cells[8]);

			rows.push({
				frameNo,
				...identity,
				mark: $(cells[0]).find("img").attr("alt") ? compactText($(cells[0]).find("img").attr("alt")) : readCellText($, cells[0]),
				fl: readCellText($, cells[3]),
				averageStart: readCellText($, cells[4]),
				nationalWinRate: national[0] ?? "",
				nationalSecondRate: national[1] ?? "",
				localWinRate: local[0] ?? "",
				localSecondRate: local[1] ?? "",
				motorNo: motor[0] ?? "",
				motorSecondRate: motor[1] ?? "",
				boatNo: boat[0] ?? "",
				boatSecondRate: boat[1] ?? "",
				earlyGuide: readCellText($, cells[9]),
				source: TAMAGAWA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTamagawaBeforeInfo(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["前走成績", "部品交換"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td").toArray();
			if (firstCells.length < 7) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, firstCells[1]);
			if (!identity.playerName) {
				return;
			}

			const partsExchange = trList[1] ? readCellText($, $(trList[1]).children("td").first()) : "";

			rows.push({
				frameNo,
				...identity,
				weight: readCellText($, firstCells[2]),
				weightAdjustment: readCellText($, firstCells[3]),
				motorNo: readCellText($, firstCells[4]),
				motorSecondRate: readCellText($, firstCells[5]),
				tilt: readCellText($, firstCells[6]),
				previousRaceInfo: firstCells.slice(7).map((cell) => readCellText($, cell)).filter(Boolean).join(" / "),
				partsExchange,
				source: TAMAGAWA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTamagawaStartExhibition(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["スタート展示", "展示タイム", "今節平均ST"]);

	if (!table) {
		return [];
	}

	const startVisualMap = new Map();
	$(table)
		.find("td.com-yosou-suimen .suimen_div")
		.each((_, element) => {
			const imageSrc = $(element).find("img.boat").attr("src") ?? "";
			const frameNo = Number.parseInt(imageSrc.match(/img_boat_0?([1-6])\.png/)?.[1] ?? "", 10);
			const leftValue = Number.parseFloat(($(element).find("img.boat").attr("style") ?? "").match(/left:([\-\d.]+)%/)?.[1] ?? "NaN");

			if (!Number.isFinite(frameNo)) {
				return;
			}

			startVisualMap.set(frameNo, {
				startTiming: compactText($(element).find(".st_area").text()),
				startLaneOffset: Number.isFinite(leftValue) ? leftValue : null,
			});
		});

	const rows = [];

	const bodyRows = $(table).find("tbody tr").toArray();
	for (let rowIndex = 0; rowIndex + 1 < bodyRows.length; rowIndex += 2) {
		const firstCells = $(bodyRows[rowIndex]).children("td").toArray();
			if (firstCells.length < 5) {
				continue;
			}

			const course = parseFrameNo(readCellText($, firstCells[0]));
			const frameNo = parseFrameNo(readCellText($, firstCells[1]));
			if (!course || !frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, firstCells[2]);
			const visual = startVisualMap.get(frameNo) ?? { startTiming: "", startLaneOffset: null };

			rows.push({
				course,
				frameNo,
				playerName: identity.playerName,
				className: identity.className,
				registerNo: identity.registerNo,
				exhibitionTime: readCellText($, firstCells[3]),
				currentAverageStart: readCellText($, firstCells[4]),
				startTiming: visual.startTiming,
				startOrder: readCellText($, $(bodyRows[rowIndex + 1]).children("td").first()),
				startLaneOffset: visual.startLaneOffset,
				source: TAMAGAWA_SOURCE,
			});
	}

	return rows.sort((left, right) => left.course - right.course);
}

function parseTamagawaOriginalExhibition(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["オリジナル展示データ", "一周", "直線"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td").toArray();

			if (cells.length < 9) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, cells[1]);
			if (!identity.playerName) {
				return;
			}

			rows.push({
				frameNo,
				...identity,
				weight: readCellText($, cells[2]),
				weightAdjustment: readCellText($, cells[3]),
				tilt: readCellText($, cells[4]),
				exhibitionTime: readCellText($, cells[5]),
				oneLapTime: readCellText($, cells[6]),
				turnTime: readCellText($, cells[7]),
				straightTime: readCellText($, cells[8]),
				exhibitionEvaluation: "",
				memo: "多摩川公式 オリジナル展示データから取得",
				source: TAMAGAWA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function readTamagawaMotorHistorySummary($, cell) {
	const values = $(cell)
		.find("span.yusyo")
		.toArray()
		.map((element) => readCellText($, element))
		.filter(Boolean);

	if (values.length > 0) {
		return values;
	}

	return readCellSegments($, cell);
}


function parseTamagawaMotorHistory(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["モーター履歴", "使用選手", "節間成績"]);

	if (!table) {
		return {
			motorSummary: [],
			tamagawaMotorHistory: [],
		};
	}

	const motorSummary = [];
	const tamagawaMotorHistory = [];

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td").toArray();

			if (firstCells.length < 7) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, firstCells[1]);
			const motor = readCellSegments($, firstCells[2]);
			const summary = readTamagawaMotorHistorySummary($, firstCells[3]);
			const historyEntries = [];

			trList.forEach((rowElement, rowIndex) => {
				const cells = $(rowElement).children("td").toArray();
				const offset = rowIndex === 0 ? 4 : 0;
				const label = readCellText($, cells[offset]);
				const playerName = readCellText($, cells[offset + 1]);
				const results = readCellText($, cells[offset + 2]);

				if (!label && !playerName && !results) {
					return;
				}

				historyEntries.push({
					label,
					playerName,
					results,
				});
			});

			const headHistory = historyEntries.find((item) => item.playerName || item.results) ?? { label: "", playerName: "", results: "" };
			motorSummary.push({
				frameNo,
				motorNo: motor[0] ?? "",
				previousUser: headHistory.playerName,
				recentResults: headHistory.results,
				motorGrade: motor[1] ?? "",
				comment: `2連率 ${motor[1] ?? "-"} / 優出 ${summary[0] ?? "-"} / 優勝 ${summary[1] ?? "-"}`,
				source: TAMAGAWA_SOURCE,
			});

			tamagawaMotorHistory.push({
				frameNo,
				...identity,
				motorNo: motor[0] ?? "",
				motorSecondRate: motor[1] ?? "",
				finals: summary[0] ?? "",
				championships: summary[1] ?? "",
				historyEntries,
				source: TAMAGAWA_SOURCE,
			});
		});

	return {
		motorSummary: motorSummary.sort((left, right) => left.frameNo - right.frameNo),
		tamagawaMotorHistory: tamagawaMotorHistory.sort((left, right) => left.frameNo - right.frameNo),
	};
}

function parseTamagawaAbilityIndex(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["能力値", "枠番相性", "スタート力"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td").toArray();

			if (cells.length < 5) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			rows.push({
				frameNo,
				abilityValue: readCellText($, cells[2]),
				frameCompatibility: readCellText($, cells[3]),
				startPower: readCellText($, cells[4]),
				source: TAMAGAWA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTamagawaSeriesResults(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["節間成績", "初日", "ST", "着"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td").toArray();
			if (firstCells.length < 4) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, firstCells[1]);
			const labeledRows = trList.map((rowElement, rowIndex) => {
				const cells = $(rowElement).children("td").toArray();
				const values = (rowIndex === 0 ? cells.slice(2) : cells).map((cell) => readCellText($, cell));
				return {
					label: values[0] ?? "",
					values: values.slice(1),
				};
			});
			const rowMap = new Map(labeledRows.map((item) => [item.label, item.values]));

			rows.push({
				frameNo,
				...identity,
				raceNumbers: rowMap.get("R") ?? [],
				courses: rowMap.get("進") ?? [],
				startTimings: rowMap.get("ST") ?? [],
				finishOrders: rowMap.get("着") ?? [],
				source: TAMAGAWA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTamagawaFramePast10(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["枠番別データ", "平均ST", "スタート順"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			const firstCells = $(trList[0]).children("td").toArray();
			const secondCells = trList[1] ? $(trList[1]).children("td").toArray() : [];
			if (firstCells.length < 6) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, firstCells[1]);
			const courseValues = firstCells.slice(2).map((cell) => readCellText($, cell));
			const finishValues = secondCells.map((cell) => readCellText($, cell));

			rows.push({
				frameNo,
				...identity,
				courseHistory: courseValues.slice(1, 11),
				finishHistory: finishValues.slice(1, 11),
				frameWinRate: courseValues[11] ?? "",
				frameAverageStart: courseValues[12] ?? "",
				frameStartOrder: courseValues[13] ?? "",
				source: TAMAGAWA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTamagawaScoreRateGuide(html) {
	const $ = load(html);
	const table = findTableByKeywords($, ["得点率", "平均ST"]);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const firstRow = $(tbody).find("tr").first();
			const cells = firstRow.children("td").toArray();
			if (cells.length < 8) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseTamagawaIdentity($, cells[1]);
			const motor = readCleanLines($(cells[6]));

			rows.push({
				frameNo,
				registrationNo: identity.registerNo,
				playerName: identity.playerName,
				className: identity.className,
				averageStart: readCellText($, cells[3]),
				winRate: readCellText($, cells[4]),
				secondRate: readCellText($, cells[5]),
				localWinRate: readCellText($, cells[5]),
				localSecondRate: readCellText($, cells[5]),
				motorNo: motor[0] ?? "",
				motorSecondRate: motor[1] ?? "",
				source: TAMAGAWA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTamagawaOddsResult(html) {
	const $ = load(html);
	const resultTable = findTableByKeywords($, ["選手名", "タイム", "着"]);
	const payoutTables = $("table")
		.toArray()
		.filter((table) => {
			const text = compactText($(table).text());
			return text.includes("払戻金") && text.includes("人気") && text.includes("組番");
		});

	const finishers = [];
	if (resultTable) {
		$(resultTable)
			.find("tbody tr")
			.each((_, rowElement) => {
				const cells = $(rowElement).children("th, td").toArray();
				if (cells.length < 4) {
					return;
				}

				const rank = readCellText($, cells[0]);
				const frameNo = parseFrameNo(readCellText($, cells[1]));
				const playerName = readCellText($, cells[2]);
				const raceTime = readCellText($, cells[3]);

				if (!rank || !frameNo || !playerName) {
					return;
				}

				finishers.push({
					rank,
					frameNo,
					playerName,
					raceTime,
				});
			});
	}

	const payouts = [];
	for (const table of payoutTables) {
		$(table)
			.find("tbody tr")
			.each((_, rowElement) => {
				const cells = $(rowElement).children("th, td").toArray();
				if (cells.length < 3) {
					return;
				}

				const betType = readCellText($, cells[0]);
				const combination = readCellText($, cells[1]);
				const payout = readCellText($, cells[2]);
				const popularity = readCellText($, cells[3]);

				if (!betType || (!combination && !payout)) {
					return;
				}

				payouts.push({
					betType,
					combination,
					payout,
					popularity,
				});
			});
	}

	if (!finishers.length && !payouts.length) {
		return null;
	}

	return {
		finishers,
		payouts,
		source: TAMAGAWA_SOURCE,
	};
}

async function fetchTamagawaRaceExtra({ day, raceNo }) {
	const urls = {
		syussou: toTamagawaYosouUrl({ day, raceNo, type: "syussou" }),
		cyokuzen: toTamagawaYosouUrl({ day, raceNo, type: "cyokuzen" }),
		tenji: toTamagawaYosouUrl({ day, raceNo, type: "tenji" }),
		oriten: toTamagawaYosouUrl({ day, raceNo, type: "oriten" }),
		motorHistory: toTamagawaYosouUrl({ day, raceNo, type: "motor_history" }),
		nouryoku: toTamagawaYosouUrl({ day, raceNo, type: "nouryoku" }),
		setsukan: toTamagawaYosouUrl({ day, raceNo, type: "setsukan" }),
		waku10: toTamagawaYosouUrl({ day, raceNo, type: "waku10" }),
		tokuhayami: toTamagawaYosouUrl({ day, raceNo, type: "tokuhayami" }),
		oddsResult: toTamagawaYosouUrl({ day, raceNo, type: "group-odds-result" }),
	};

	const entries = Object.entries(urls);
	const settled = await Promise.allSettled(entries.map(([, url]) => fetchHtml(url)));
	const htmlByKey = Object.fromEntries(
		entries.map(([key], index) => [key, settled[index]?.status === "fulfilled" ? settled[index].value : ""]),
	);

	const tamagawaEntryTable = parseTamagawaEntryTable(htmlByKey.syussou);
	const tamagawaBeforeInfo = parseTamagawaBeforeInfo(htmlByKey.cyokuzen);
	const startExhibition = parseTamagawaStartExhibition(htmlByKey.tenji);
	const originalExhibition = parseTamagawaOriginalExhibition(htmlByKey.oriten);
	const { motorSummary, tamagawaMotorHistory } = parseTamagawaMotorHistory(htmlByKey.motorHistory);
	const abilityIndex = parseTamagawaAbilityIndex(htmlByKey.nouryoku);
	const tamagawaSeriesResults = parseTamagawaSeriesResults(htmlByKey.setsukan);
	const tamagawaFramePast10 = parseTamagawaFramePast10(htmlByKey.waku10);
	const tamagawaScoreRateGuide = parseTamagawaScoreRateGuide(htmlByKey.tokuhayami);
	const tamagawaOddsResult = parseTamagawaOddsResult(htmlByKey.oddsResult);

	const hasAny =
		tamagawaEntryTable.length > 0 ||
		tamagawaBeforeInfo.length > 0 ||
		startExhibition.length > 0 ||
		originalExhibition.length > 0 ||
		motorSummary.length > 0 ||
		abilityIndex.length > 0 ||
		tamagawaSeriesResults.length > 0 ||
		tamagawaFramePast10.length > 0 ||
		tamagawaScoreRateGuide.length > 0 ||
		Boolean(tamagawaOddsResult);

	console.log(
		`[venue-extras] tamagawa ${raceNo}R: entry ${tamagawaEntryTable.length} / cyokuzen ${tamagawaBeforeInfo.length} / start ${startExhibition.length} / exhibition ${originalExhibition.length} / motor ${motorSummary.length} / ability ${abilityIndex.length} / series ${tamagawaSeriesResults.length} / frame10 ${tamagawaFramePast10.length}${tamagawaScoreRateGuide.length ? ` / score ${tamagawaScoreRateGuide.length}` : ""}${tamagawaOddsResult ? " / odds-result" : ""}`,
	);

	return {
		raceNo,
		status: hasAny ? "available" : "waiting",
		source: TAMAGAWA_SOURCE,
		sourceType: "official-venue-yosou-tabs",
		tamagawaEntryTable,
		tamagawaBeforeInfo,
		startExhibition,
		originalExhibition,
		motorSummary,
		abilityIndex,
		tamagawaMotorHistory,
		tamagawaSeriesResults,
		tamagawaFramePast10,
		tamagawaScoreRateGuide,
		tamagawaOddsResult,
	};
}

async function createTamagawaVenue(feed, date) {
	const tamagawaVenue = findVenue(feed, TAMAGAWA_VENUE_NAME);

	if (!tamagawaVenue) {
		console.log("[venue-extras] tamagawa: not held today");
		return null;
	}

	try {
		const day = toTamagawaDay(date);
		const races = getRaceList(tamagawaVenue);
		const raceExtras = [];

		for (const race of races) {
			raceExtras.push(await fetchTamagawaRaceExtra({ day, raceNo: race.raceNo }));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;

		return {
			venueCode: String(tamagawaVenue.venueCode ?? "05"),
			venueName: TAMAGAWA_VENUE_NAME,
			source: TAMAGAWA_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-tamagawa-data",
			note: "多摩川公式HPの出走表・直前情報・スタート展示・オリジナル展示・診断指数などを追加保持",
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] tamagawa failed: ${error.message}`);

		return {
			venueCode: String(tamagawaVenue.venueCode ?? "05"),
			venueName: TAMAGAWA_VENUE_NAME,
			source: TAMAGAWA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `多摩川公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

async function fetchTsuRaceExtra({ date, race, raceNo, motorStats = new Map(), boatStats = new Map(), waterSurfaceInfo = null, tsuCourseResults = [] }) {
	const settled = await Promise.allSettled([
		fetchTsuHtml(toTsuRaceTabUrl({ date, raceNo, req: "cyokuzen", run: 0 })),
		fetchTsuHtml(toTsuRaceTabUrl({ date, raceNo, req: "sttenji", run: 0 })),
		fetchTsuHtml(toTsuRaceTabUrl({ date, raceNo, req: "sttenji", run: 1 })),
		fetchTsuHtml(toTsuRaceTabUrl({ date, raceNo, req: "waku10", run: 0 })),
		fetchTsuHtml(toTsuRaceTabUrl({ date, raceNo, req: "tokuhayami", run: 0 })),
		fetchTsuHtml(toTsuRaceTabUrl({ date, raceNo, req: "syussou", run: 0 })),
	]);

	const beforeHtml = settled[0]?.status === "fulfilled" ? settled[0].value : "";
	const startHtml = settled[1]?.status === "fulfilled" ? settled[1].value : "";
	const originalHtml = settled[2]?.status === "fulfilled" ? settled[2].value : startHtml;
	const frame10Html = settled[3]?.status === "fulfilled" ? settled[3].value : "";
	const scoreHtml = settled[4]?.status === "fulfilled" ? settled[4].value : "";
	const syussouHtml = settled[5]?.status === "fulfilled" ? settled[5].value : "";

	const tsuBeforeInfo = parseTsuBeforeInfo(beforeHtml);
	const startExhibition = parseTsuStartExhibition(startHtml);
	const originalExhibition = parseTsuOriginalExhibition(originalHtml);
	const tsuFramePast10 = parseTsuFramePast10(frame10Html);
	const tsuRacerComments = parseTsuRacerComments(syussouHtml);
	const tsuSeriesResults = parseTsuSeriesResults(syussouHtml);
	const tsuNationalRecent3 = parseTsuNationalRecent3(syussouHtml);
	const tsuLocalRecent3 = parseTsuLocalRecent3(syussouHtml);
	const racerComments = tsuRacerComments;
	const tsuScoreRateGuide = parseTsuScoreRateGuide(scoreHtml);
	const {
		motorSummary,
		tsuMotorData,
		tsuBoatData,
		tsuMotorHistory,
	} = parseTsuMotorBoat(syussouHtml, motorStats, boatStats);
	const motorByFrame = new Map(tsuMotorData.map((row) => [row.frameNo, row]));
	const boatByFrame = new Map(tsuBoatData.map((row) => [row.frameNo, row]));
	const mergedTsuBeforeInfo = tsuBeforeInfo.map((row) => {
		const motor = motorByFrame.get(row.frameNo) ?? {};
		const boat = boatByFrame.get(row.frameNo) ?? {};
		return {
			...row,
			motorNo: motor.motorNo ?? "",
			motorSecondRate: motor.motorSecondRate ?? "",
			motorWinRate: motor.motorWinRate ?? "",
			boatNo: boat.boatNo ?? "",
			boatSecondRate: boat.boatSecondRate ?? "",
			boatWinRate: boat.boatWinRate ?? "",
		};
	});
	const mergedOriginalExhibition = originalExhibition.map((row) => {
		const motor = motorByFrame.get(row.frameNo) ?? {};
		const boat = boatByFrame.get(row.frameNo) ?? {};
		return {
			...row,
			motorNo: motor.motorNo ?? "",
			motorSecondRate: motor.motorSecondRate ?? "",
			motorWinRate: motor.motorWinRate ?? "",
			boatNo: boat.boatNo ?? "",
			boatSecondRate: boat.boatSecondRate ?? "",
			boatWinRate: boat.boatWinRate ?? "",
		};
	});
	const mergedScoreRateGuide = tsuScoreRateGuide.map((row) => {
		const motor = motorByFrame.get(row.frameNo) ?? {};
		const before = mergedTsuBeforeInfo.find((item) => item.frameNo === row.frameNo) ?? {};
		return {
			...row,
			registrationNo: before.registrationNo ?? row.registrationNo ?? "",
			registerNo: before.registerNo ?? row.registerNo ?? "",
			playerName: before.playerName ?? row.playerName ?? "",
			className: before.className ?? row.className ?? "",
			motorNo: motor.motorNo ?? row.motorNo ?? "",
			motorSecondRate: motor.motorSecondRate ?? row.motorSecondRate ?? "",
			motorWinRate: motor.motorWinRate ?? "",
		};
	});
	const startExhibitionRows = startExhibition.length
		? startExhibition
		: buildOfficialBeforeInfoStartExhibitionRows(race, mergedTsuBeforeInfo);
	const officialBeforeInfo = mergedTsuBeforeInfo.length || startExhibitionRows.length || mergedScoreRateGuide.length
		? {
				status: "available",
				source: TSU_SOURCE,
				exhibitionRows: mergedTsuBeforeInfo,
				scoreQuickLook: mergedScoreRateGuide,
				...(startExhibitionRows.length ? { startExhibition: startExhibitionRows } : {}),
			}
		: null;

	console.log(
		`[venue-extras] tsu ${raceNo}R: before ${mergedTsuBeforeInfo.length} / exhibition ${mergedOriginalExhibition.length} / start ${startExhibitionRows.length} / frame10 ${tsuFramePast10.length} / comments ${tsuRacerComments.length} / series ${tsuSeriesResults.length} / national3 ${tsuNationalRecent3.length} / local3 ${tsuLocalRecent3.length} / score ${mergedScoreRateGuide.length} / motor ${motorSummary.length} / boat ${tsuBoatData.length} / course ${tsuCourseResults.length}`,
	);

	if (!mergedTsuBeforeInfo.length && !startExhibition.length && !mergedOriginalExhibition.length && !tsuFramePast10.length && !tsuRacerComments.length && !tsuSeriesResults.length && !tsuNationalRecent3.length && !tsuLocalRecent3.length && !mergedScoreRateGuide.length && !motorSummary.length && !tsuBoatData.length) {
		return {
			raceNo,
			status: "waiting",
			source: TSU_SOURCE,
			sourceType: "official-venue-yosou-tabs",
			officialBeforeInfo,
			weatherCondition: null,
			waterSurfaceInfo,
			beforeInfo: [],
			tsuBeforeInfo: [],
			...(startExhibitionRows.length ? { startExhibition: startExhibitionRows } : {}),
			...(mergedOriginalExhibition.length ? { originalExhibition: mergedOriginalExhibition } : {}),
			motorSummary: [],
			tsuMotorData: [],
			tsuBoatData: [],
			tsuMotorHistory: [],
			tsuCourseResults,
			tsuFramePast10: [],
			frameLast10: [],
			tsuRacerComments: [],
			racerComments: [],
			tsuSeriesResults: [],
			sectionResults: [],
			tsuNationalRecent3: [],
			nationalRecent3: [],
			tsuLocalRecent3: [],
			localRecent3: [],
			tsuScoreRateGuide: [],
			scoreRateGuide: [],
		};
	}

	return {
		raceNo,
		status: "available",
		source: TSU_SOURCE,
		sourceType: "official-venue-yosou-tabs",
		officialBeforeInfo,
		waterSurfaceInfo,
		beforeInfo: mergedTsuBeforeInfo,
		tsuBeforeInfo: mergedTsuBeforeInfo,
		...(startExhibitionRows.length ? { startExhibition: startExhibitionRows } : {}),
		...(mergedOriginalExhibition.length ? { originalExhibition: mergedOriginalExhibition } : {}),
		motorSummary,
		tsuMotorData,
		tsuBoatData,
		tsuMotorHistory,
		tsuCourseResults,
		tsuFramePast10,
		frameLast10: tsuFramePast10,
		tsuRacerComments,
		racerComments,
		tsuSeriesResults,
		sectionResults: tsuSeriesResults,
		tsuNationalRecent3,
		nationalRecent3: tsuNationalRecent3,
		tsuLocalRecent3,
		localRecent3: tsuLocalRecent3,
		tsuScoreRateGuide: mergedScoreRateGuide,
		scoreRateGuide: mergedScoreRateGuide,
	};
}

async function createTsuVenue(feed, date) {
	const tsuVenue = findVenue(feed, TSU_VENUE_NAME);

	if (!tsuVenue) {
		console.log("[venue-extras] tsu: not held today");
		return null;
	}

	try {
		const races = getRaceList(tsuVenue);
		const raceExtras = [];
		const [motorDataHtml, boatDataHtml, waterSurfaceHtml] = await Promise.all([
			fetchTsuPageHtml(TSU_MOTOR_DATA_URL).catch((error) => {
				console.warn(`[venue-extras] tsu motor data failed: ${error.message}`);
				return "";
			}),
			fetchTsuPageHtml(TSU_BOAT_DATA_URL).catch((error) => {
				console.warn(`[venue-extras] tsu boat data failed: ${error.message}`);
				return "";
			}),
			fetchTsuPageHtml(TSU_WATER_SURFACE_URL).catch((error) => {
				console.warn(`[venue-extras] tsu water surface failed: ${error.message}`);
				return "";
			}),
		]);
		const motorStats = motorDataHtml
			? parseTsuDatafileStats(motorDataHtml, { noKey: "motorNo", secondRateKey: "motorSecondRate", winRateKey: "motorWinRate" })
			: new Map();
		const boatStats = boatDataHtml
			? parseTsuDatafileStats(boatDataHtml, { noKey: "boatNo", secondRateKey: "boatSecondRate", winRateKey: "boatWinRate" })
			: new Map();
		const { waterSurfaceInfo, tsuCourseResults } = waterSurfaceHtml
			? parseTsuWaterSurfaceInfo(waterSurfaceHtml)
			: { waterSurfaceInfo: null, tsuCourseResults: [] };

		for (const race of races) {
			raceExtras.push(await fetchTsuRaceExtra({ date, race, raceNo: race.raceNo, motorStats, boatStats, waterSurfaceInfo, tsuCourseResults }));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;

		return {
			venueCode: String(tsuVenue.venueCode ?? "09"),
			venueName: TSU_VENUE_NAME,
			source: TSU_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-tsu-data",
			waterSurfaceInfo,
			tsuCourseResults,
			note: "津公式HPの直前情報・展示情報・枠番別過去10走・得点率早見を取得",
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] tsu failed: ${error.message}`);

		return {
			venueCode: String(tsuVenue.venueCode ?? "09"),
			venueName: TSU_VENUE_NAME,
			source: TSU_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `津公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

function normalizeMikuniPlayerName(value) {
	return compactText(value).replace(/\s+/g, "");
}

function getRaceRacerRows(race) {
	return Array.isArray(race?.racers) ? race.racers : [];
}

function getRacerFrameNo(racer) {
	return readRaceFrameNo(racer?.frameNo ?? racer?.frame ?? racer?.lane ?? racer?.boatNumber);
}

function getRacerRegistrationNo(racer) {
	return readRaceString(racer?.registrationNo ?? racer?.racerId ?? racer?.registerNo);
}

function getRacerPlayerName(racer) {
	return readRaceString(racer?.playerName ?? racer?.name ?? racer?.boatRacerName);
}

function findMikuniRowForRacer(rows, racer) {
	const registrationNo = getRacerRegistrationNo(racer);
	const playerName = normalizeMikuniPlayerName(getRacerPlayerName(racer));

	return rows.find((row) =>
		(registrationNo && row.registrationNo === registrationNo) ||
		(playerName && normalizeMikuniPlayerName(row.playerName) === playerName)
	) ?? null;
}

function parseMikuniScoreRateGuide(html) {
	const $ = load(html);
	const rows = [];
	const table = findTableByKeywords($, ["得点率", "節間成績"]);

	if (!table) {
		return rows;
	}

	$(table).find("tr").each((_, tr) => {
		const cells = $(tr).children("th, td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 10 || !/^\d+$/.test(cells[0])) {
			return;
		}

		rows.push({
			rank: cells[0],
			className: cells[1],
			registrationNo: cells[2],
			playerName: cells[3],
			branch: cells[4],
			scoreRate: cells[5],
			score: cells[6],
			deduction: cells[7],
			starts: cells[8],
			sectionResults: cells[9],
			remarks: cells.slice(10).filter(Boolean).join(" / "),
			source: MIKUNI_SOURCE,
		});
	});

	return rows;
}

function parseMikuniTimerank(html) {
	const $ = load(html);
	const rows = [];
	const table = findTableByKeywords($, ["前検タイム", "モーター"]);

	if (!table) {
		return rows;
	}

	$(table).find("tr").each((_, tr) => {
		const cells = $(tr).children("th, td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 9 || !/^[AB]\d$/.test(cells[0])) {
			return;
		}

		rows.push({
			className: cells[0],
			registrationNo: cells[1],
			playerName: cells[2],
			branch: cells[3],
			motorNo: cells[4],
			motorSecondRate: cells[5],
			boatNo: cells[6],
			boatSecondRate: cells[7],
			preinspectionTime: cells[8],
			source: MIKUNI_SOURCE,
		});
	});

	return rows;
}

function parseMikuniMotorData(html) {
	const $ = load(html);
	const rows = [];
	const table = findTableByKeywords($, ["モーター番号", "2連対率", "優勝回数"]);

	if (!table) {
		return rows;
	}

	$(table).find("tr").each((_, tr) => {
		const cells = $(tr).children("th, td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 7 || !/^\d+$/.test(cells[0])) {
			return;
		}

		const link = $(tr).find("a[href*='motor_hist']").first().attr("href");
		const motorNo = cells[2];

		rows.push({
			rank: cells[0],
			previousRank: cells[1],
			motorNo,
			motorSecondRate: cells[3],
			motorWinRate: cells[4],
			finals: cells[5],
			championships: cells[6],
			detailUrl: link ? new URL(link, MIKUNI_MOTOR_DATA_URL).toString() : toMikuniMotorHistoryUrl(motorNo),
			source: MIKUNI_SOURCE,
		});
	});

	return rows;
}

function parseMikuniMotorHistory(html) {
	const $ = load(html);
	const rows = [];
	const table = findTableByKeywords($, ["開催期間", "使用選手", "節間成績"]);

	if (!table) {
		return rows;
	}

	$(table).find("tr").each((_, tr) => {
		const cells = $(tr).children("th, td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 4 || !/\d{4}\//.test(cells[0])) {
			return;
		}

		rows.push({
			dateRange: cells[0],
			title: cells[1],
			racerName: cells[2],
			results: cells[3],
			source: MIKUNI_SOURCE,
		});
	});

	return rows;
}

function parseMikuniCourseResults(html, race) {
	const $ = load(html);
	const table = findTableByKeywords($, ["進入率", "平均ST", "1着率"]);
	const rowsByFrame = new Map();
	let currentFrameNo = null;
	let currentPlayerName = "";

	if (!table) {
		return [];
	}

	$(table).find("tr").each((_, tr) => {
		const cells = $(tr).children("th, td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 9 || cells[0] === "枠") {
			return;
		}

		let courseOffset = 0;
		const frameNo = parseFrameNo(cells[0]);
		if (frameNo && cells.length >= 11) {
			currentFrameNo = frameNo;
			currentPlayerName = cells[1];
			courseOffset = 2;
		} else if (currentFrameNo) {
			courseOffset = 0;
		} else {
			return;
		}

		const courseNo = readRaceFrameNo(cells[courseOffset]);
		if (!currentFrameNo || !courseNo) {
			return;
		}

		const existing = rowsByFrame.get(currentFrameNo) ?? {
			frameNo: currentFrameNo,
			playerName: currentPlayerName,
			courseRows: [],
			source: MIKUNI_SOURCE,
		};

		existing.courseRows.push({
			courseNo,
			entryRate: cells[courseOffset + 1],
			averageStart: cells[courseOffset + 2],
			firstRate: cells[courseOffset + 3],
			secondRate: cells[courseOffset + 4],
			thirdRate: cells[courseOffset + 5],
			fourthRate: cells[courseOffset + 6],
			fifthRate: cells[courseOffset + 7],
			sixthRate: cells[courseOffset + 8],
		});

		rowsByFrame.set(currentFrameNo, existing);
	});

	const racerByFrame = new Map(getRaceRacerRows(race).map((racer) => [getRacerFrameNo(racer), racer]));

	return Array.from(rowsByFrame.values()).map((row) => {
		const racer = racerByFrame.get(row.frameNo);

		return {
			...row,
			className: readRaceString(racer?.class ?? racer?.grade ?? racer?.rank),
			registrationNo: getRacerRegistrationNo(racer),
			playerName: row.playerName || getRacerPlayerName(racer) || `枠${row.frameNo}`,
		};
	}).sort((left, right) => left.frameNo - right.frameNo);
}

function parseMikuniWaterSurfaceInfo(html) {
	const $ = load(html);
	const tables = $("table").toArray();
	const overviewText = tables[0] ? compactText($(tables[0]).text()) : "";
	const courseText = tables[1] ? compactText($(tables[1]).text()) : "";
	const entryText = tables[2] ? compactText($(tables[2]).text()) : "";

	if (!overviewText && !courseText && !entryText) {
		return null;
	}

	return {
		surfaceSummary: overviewText,
		featureSummary: courseText,
		courseSummary: entryText,
		source: MIKUNI_SOURCE,
	};
}

function parseMikuniOriginalPlayerCell(value) {
	const normalized = compactText(value);
	const match = normalized.match(/^(.*?)\s+([^\s/]+)\/(\d+)\s+([AB]\d)$/);

	if (!match) {
		return {
			playerName: normalized,
			branch: "",
			className: "",
		};
	}

	return {
		playerName: compactText(match[1]),
		branch: compactText(match[2]),
		className: compactText(match[4]),
	};
}

function parseMikuniOriginalExhibition(html, raceNo) {
	const $ = load(html);
	const table = findTableByKeywords($, ["半周", "まわり足", "直線", "選手名"]);
	const slitImageSrc = $("img[alt*='スタート展示']").first().attr("src");
	const slitImageUrl = slitImageSrc ? new URL(slitImageSrc, toMikuniksRaceUrl(raceNo)).toString() : "";

	if (!table) {
		return [];
	}

	const rows = [];

	$(table).find("tr").each((_, tr) => {
		const cells = $(tr).children("th, td").toArray().map((cell) => readCellText($, cell));
		const frameNo = parseFrameNo(cells[0]) ?? parseFrameNo(cells[1]);

		if (!frameNo || cells.length < 12) {
			return;
		}

		const player = parseMikuniOriginalPlayerCell(cells[2]);
		const registrationNo = cells[7];
		const motorNo = cells[11];
		const noteParts = ["三国オリジナルデータ", slitImageUrl ? "スリット画像あり" : ""].filter(Boolean);

		rows.push({
			frameNo,
			playerName: player.playerName,
			className: player.className,
			branch: player.branch,
			registrationNo,
			motorNo,
			halfLapTime: cells[3],
			turnTime: cells[4],
			straightTime: cells[5],
			weight: cells[6],
			note: noteParts.join(" / "),
			slitImageUrl,
			source: toMikuniksRaceUrl(raceNo),
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function createMikuniOriginalExhibitionForRace(race, originalRows) {
	const racerByFrame = new Map(getRaceRacerRows(race).map((racer) => [getRacerFrameNo(racer), racer]));

	return originalRows.map((row) => {
		const racer = racerByFrame.get(row.frameNo);
		const motorNo = row.motorNo || readRaceString(racer?.motorNo ?? racer?.motorNumber);

		return {
			frameNo: row.frameNo,
			playerName: row.playerName || getRacerPlayerName(racer),
			className: row.className || readRaceString(racer?.class ?? racer?.grade ?? racer?.rank),
			registerNo: row.registrationNo || getRacerRegistrationNo(racer),
			weight: row.weight || "",
			motorNo,
			oneLapTime: row.halfLapTime || "",
			turnTime: row.turnTime || "",
			straightTime: row.straightTime || "",
			exhibitionEvaluation: "三国オリジナルデータ",
			memo: row.note || "",
			slitImageUrl: row.slitImageUrl || "",
			source: row.source || MIKUNIKS_SOURCE,
		};
	});
}

function createMikuniScoreRowsForRace(race, scoreRows) {
	return getRaceRacerRows(race)
		.map((racer) => {
			const frameNo = getRacerFrameNo(racer);
			if (!frameNo) {
				return null;
			}

			const score = findMikuniRowForRacer(scoreRows, racer);

			return {
				frameNo,
				registrationNo: getRacerRegistrationNo(racer),
				playerName: score?.playerName || getRacerPlayerName(racer),
				className: score?.className || readRaceString(racer?.class ?? racer?.grade ?? racer?.rank),
				branch: score?.branch || readRaceString(racer?.branch ?? racer?.hometown),
				averageStart: readRaceString(racer?.averageStart ?? racer?.averageSt ?? racer?.avgSt ?? racer?.st),
				winRate: readRaceString(racer?.winRate ?? racer?.winningRate),
				secondRate: readRaceString(racer?.secondRate ?? racer?.twoRate ?? racer?.quinellaRate),
				localWinRate: readRaceString(racer?.localWinRate),
				localSecondRate: readRaceString(racer?.localSecondRate),
				motorNo: readRaceString(racer?.motorNo ?? racer?.motorNumber),
				motorSecondRate: readRaceString(racer?.motorSecondRate ?? racer?.motorTwoRate ?? racer?.motorQuinellaRate),
				scoreRate: score?.scoreRate ?? "",
				score: score?.score ?? "",
				deduction: score?.deduction ?? "",
				starts: score?.starts ?? "",
				sectionResults: score?.sectionResults ?? "",
				remarks: score?.remarks ?? "",
				source: MIKUNI_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function createMikuniMotorSummaryForRace(race, timerankRows, motorRows, motorHistoryByNo) {
	return getRaceRacerRows(race)
		.map((racer) => {
			const frameNo = getRacerFrameNo(racer);
			const motorNo = readRaceString(racer?.motorNo ?? racer?.motorNumber);
			if (!frameNo || !motorNo) {
				return null;
			}

			const timerank = findMikuniRowForRacer(timerankRows, racer);
			const motor = motorRows.find((row) => row.motorNo === motorNo) ?? null;
			const historyEntries = motorHistoryByNo.get(motorNo) ?? [];
			const latest = historyEntries[0] ?? null;
			const motorSecondRate = motor?.motorSecondRate || timerank?.motorSecondRate || readRaceString(racer?.motorSecondRate ?? racer?.motorTwoRate);
			const motorWinRate = motor?.motorWinRate || "";
			const preinspectionTime = timerank?.preinspectionTime || "";

			return {
				frameNo,
				motorNo,
				playerName: getRacerPlayerName(racer),
				className: readRaceString(racer?.class ?? racer?.grade ?? racer?.rank),
				registerNo: getRacerRegistrationNo(racer),
				motorSecondRate,
				motorWinRate,
				boatNo: timerank?.boatNo || readRaceString(racer?.boatNo ?? racer?.boatMotorNo),
				boatSecondRate: timerank?.boatSecondRate || readRaceString(racer?.boatSecondRate ?? racer?.boatTwoRate),
				preinspectionTime,
				previousUser: latest?.racerName || "",
				recentResults: [
					motorSecondRate ? `2連率 ${motorSecondRate}` : "",
					motorWinRate ? `勝率 ${motorWinRate}` : "",
					preinspectionTime ? `前検 ${preinspectionTime}` : "",
					latest?.results ? `直近 ${latest.results}` : "",
				].filter(Boolean).join(" / "),
				motorGrade: motorSecondRate ? `2連率 ${motorSecondRate}` : "",
				comment: [
					motor?.rank ? `モーター順位 ${motor.rank}` : "",
					motor?.finals ? `優出 ${motor.finals}` : "",
					motor?.championships ? `優勝 ${motor.championships}` : "",
					latest?.title ? `前回 ${latest.title}` : "",
				].filter(Boolean).join(" / "),
				historyEntries,
				source: MIKUNI_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

async function createMikuniVenue(feed) {
	const mikuniVenue = findVenue(feed, MIKUNI_VENUE_NAME);

	if (!mikuniVenue) {
		console.log("[venue-extras] mikuni: not held today");
		return null;
	}

	try {
		const [scoreHtml, timerankHtml, motorHtml, waterHtml] = await Promise.all([
			fetchHtml(MIKUNI_SCORE_RATE_URL),
			fetchHtml(MIKUNI_TIMERANK_URL),
			fetchHtml(MIKUNI_MOTOR_DATA_URL),
			fetchHtml(MIKUNI_WATER_SURFACE_URL),
		]);
		const scoreRows = parseMikuniScoreRateGuide(scoreHtml);
		const timerankRows = parseMikuniTimerank(timerankHtml);
		const motorRows = parseMikuniMotorData(motorHtml);
		const waterSurfaceInfo = parseMikuniWaterSurfaceInfo(waterHtml);
		const motorNos = new Set(getRaceList(mikuniVenue).flatMap((race) =>
			getRaceRacerRows(race).map((racer) => readRaceString(racer?.motorNo ?? racer?.motorNumber)).filter(Boolean)
		));
		const motorTargets = Array.from(motorNos).map((motorNo) => {
			const motor = motorRows.find((row) => row.motorNo === motorNo);
			return {
				motorNo,
				url: motor?.detailUrl || toMikuniMotorHistoryUrl(motorNo),
			};
		});
		const motorHistorySettled = await Promise.allSettled(motorTargets.map((target) => fetchHtml(target.url)));
		const motorHistoryByNo = new Map();

		motorTargets.forEach((target, index) => {
			const html = motorHistorySettled[index]?.status === "fulfilled" ? motorHistorySettled[index].value : "";
			motorHistoryByNo.set(target.motorNo, html ? parseMikuniMotorHistory(html) : []);
		});

		const raceExtras = getRaceList(mikuniVenue).map((race) => {
			const officialBeforeInfo = buildOfficialBeforeInfoForRace(race);
			const weatherCondition = normalizeVenueWeatherCondition(officialBeforeInfo?.weatherCondition, {
				source: MIKUNI_SOURCE,
				sourceLabel: "Mikuni official weather",
			});
			const mikuniScoreRateGuide = createMikuniScoreRowsForRace(race, scoreRows);
			const motorSummary = createMikuniMotorSummaryForRace(race, timerankRows, motorRows, motorHistoryByNo);
			const mikuniCourseResults = parseMikuniCourseResults("", race);

			return {
				raceNo: race.raceNo,
				status: "available",
				source: MIKUNI_SOURCE,
				sourceType: "official-venue-score-course-motor-water",
				officialBeforeInfo: mikuniScoreRateGuide.length || officialBeforeInfo?.status === "available"
					? {
							...officialBeforeInfo,
							status: "available",
							source: MIKUNI_SOURCE,
							scoreQuickLook: mikuniScoreRateGuide,
							weatherActual: race?.weatherActual ?? null,
							weatherCondition,
						}
					: null,
				weatherCondition,
				beforeInfo: officialBeforeInfo?.exhibitionRows ?? [],
				startExhibition: officialBeforeInfo?.startExhibition ?? [],
				originalExhibition: [],
				mikuniScoreRateGuide,
				mikuniCourseResults,
				mikuniMotorHistory: motorSummary,
				motorSummary,
				waterSurfaceInfo,
			};
		});

		for (const race of raceExtras) {
			try {
				const raceSource = getRaceList(mikuniVenue).find((item) => item.raceNo === race.raceNo);
				const [courseHtml, originalHtml] = await Promise.all([
					fetchHtml(toMikuniRaceCourseUrl(race.raceNo)),
					fetchHtml(toMikuniksRaceUrl(race.raceNo)),
				]);
				race.mikuniCourseResults = parseMikuniCourseResults(courseHtml, getRaceList(mikuniVenue).find((item) => item.raceNo === race.raceNo));
				race.originalExhibition = createMikuniOriginalExhibitionForRace(raceSource, parseMikuniOriginalExhibition(originalHtml, race.raceNo));
				if (race.originalExhibition.length > 0) {
					race.sourceType = "official-venue-score-course-motor-water+original-exhibition";
				}
			} catch (error) {
				console.warn(`[venue-extras] mikuni ${race.raceNo}R extras failed: ${error.message}`);
			}
			await sleep(REQUEST_INTERVAL_MS);
		}

		const firstRace = raceExtras[0] ?? null;
		console.log(
			`[mikuni extras] before=${firstRace?.beforeInfo?.length ?? 0} start=${firstRace?.startExhibition?.length ?? 0} original=${firstRace?.originalExhibition?.length ?? 0} source=${firstRace?.originalExhibition?.[0]?.source ? "mikuniks" : "none"} motor=${firstRace?.motorSummary?.length ?? 0} scoreRate=${firstRace?.mikuniScoreRateGuide?.length ?? 0} course=${firstRace?.mikuniCourseResults?.length ?? 0} weather=${waterSurfaceInfo ? "ok" : "none"}`,
		);

		return {
			venueCode: String(mikuniVenue.venueCode ?? "10"),
			venueName: MIKUNI_VENUE_NAME,
			source: MIKUNI_SOURCE,
			isAvailable: raceExtras.some((race) =>
				race.mikuniScoreRateGuide.length > 0 ||
				race.mikuniCourseResults.length > 0 ||
				race.motorSummary.length > 0 ||
				Boolean(waterSurfaceInfo)
			),
			status: "available",
			note: "三国公式HPの得点率ランキング、進入コース別選手成績、モーター成績・履歴、水面特性と、公式導線の mikuniks オリジナル展示データを取得",
			waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] mikuni failed: ${error.message}`);

		return {
			venueCode: String(mikuniVenue.venueCode ?? "10"),
			venueName: MIKUNI_VENUE_NAME,
			source: MIKUNI_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `三国公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

async function fetchWakamatsuRaceExtra({ date, raceNo }) {
	const urls = {
		syussou: toWakamatsuRaceTabUrl({ date, raceNo, type: "syussou", kind: 0 }),
		series: toWakamatsuRaceTabUrl({ date, raceNo, type: "syussou", kind: 1 }),
		course: toWakamatsuRaceTabUrl({ date, raceNo, type: "syussou", kind: 2 }),
		national3: toWakamatsuRaceTabUrl({ date, raceNo, type: "syussou", kind: 3 }),
		local3: toWakamatsuRaceTabUrl({ date, raceNo, type: "syussou", kind: 4 }),
		frame10: toWakamatsuRaceTabUrl({ date, raceNo, type: "syussou", kind: 5 }),
		score: toWakamatsuRaceTabUrl({ date, raceNo, type: "syussou", kind: 6 }),
		before: toWakamatsuRaceTabUrl({ date, raceNo, type: "cyokuzen", kind: 0 }),
		start: toWakamatsuRaceTabUrl({ date, raceNo, type: "cyokuzen", kind: 1 }),
		original: toWakamatsuRaceTabUrl({ date, raceNo, type: "cyokuzen", kind: 2 }),
	};

	const entries = Object.entries(urls);
	const historyEvidence = {};
	const settled = await Promise.allSettled(entries.map(([key, url]) => fetchHtml(url, evidence=>{historyEvidence[key]=evidence;})));
	const htmlByKey = Object.fromEntries(
		entries.map(([key], index) => [key, settled[index]?.status === "fulfilled" ? settled[index].value : ""]),
	);

	const wakamatsuEntryTable = parseWakamatsuEntryTable(htmlByKey.syussou);
	const wakamatsuRacerComments = parseWakamatsuRacerComments(htmlByKey.syussou);
	const wakamatsuBeforeInfo = parseWakamatsuBeforeInfo(htmlByKey.before);
	const startExhibition = parseWakamatsuStartExhibition(htmlByKey.start);
	const originalExhibition = parseWakamatsuOriginalExhibition(htmlByKey.original);
	const wakamatsuSeriesResults = parseWakamatsuSeriesResults(htmlByKey.series);
	const wakamatsuCourseStats = attachHistoryEvidence(parseWakamatsuCourseStats(htmlByKey.course), historyEvidence.course);
	const wakamatsuNationalRecent3 = attachHistoryEvidence(parseWakamatsuNationalRecent3(htmlByKey.national3), historyEvidence.national3);
	const wakamatsuLocalRecent3 = attachHistoryEvidence(parseWakamatsuLocalRecent3(htmlByKey.local3), historyEvidence.local3);
	const wakamatsuFramePast10 = attachHistoryEvidence(parseWakamatsuFramePast10(htmlByKey.frame10), historyEvidence.frame10);
	const wakamatsuScoreRateGuide = parseWakamatsuScoreRateGuide(htmlByKey.score);
	const weatherActual = parseWakamatsuWeatherActual(htmlByKey.start);
	const weatherCondition = normalizeVenueWeatherCondition(weatherActual, {
		source: WAKAMATSU_SOURCE,
		sourceLabel: "Wakamatsu official weather",
	});

	const motorTargets = wakamatsuEntryTable
		.filter((row) => row.motorNo && row.motorDetailUrl)
		.map((row) => ({
			frameNo: row.frameNo,
			motorNo: row.motorNo,
			url: row.motorDetailUrl || toWakamatsuMotorUrl(row.motorNo),
			entryRow: row,
		}));
	const motorSettled = await Promise.allSettled(motorTargets.map((target) => fetchHtml(target.url)));
	const motorSummary = [];
	const wakamatsuMotorHistory = [];

	motorTargets.forEach((target, index) => {
		const html = motorSettled[index]?.status === "fulfilled" ? motorSettled[index].value : "";
		if (!html) {
			return;
		}

		const parsed = parseWakamatsuMotorHistory(html, target.entryRow);
		motorSummary.push(parsed.motorSummary);
		wakamatsuMotorHistory.push(parsed.motorHistory);
	});

	const officialBeforeInfo = wakamatsuScoreRateGuide.length || weatherActual
		? {
				status: "available",
				source: WAKAMATSU_SOURCE,
				scoreQuickLook: wakamatsuScoreRateGuide,
				weatherActual,
				weatherCondition,
			}
		: null;

	const hasAny =
		wakamatsuEntryTable.length > 0 ||
		wakamatsuBeforeInfo.length > 0 ||
		startExhibition.length > 0 ||
		originalExhibition.length > 0 ||
		wakamatsuSeriesResults.length > 0 ||
		wakamatsuCourseStats.length > 0 ||
		wakamatsuNationalRecent3.length > 0 ||
		wakamatsuLocalRecent3.length > 0 ||
		wakamatsuFramePast10.length > 0 ||
		wakamatsuScoreRateGuide.length > 0 ||
		motorSummary.length > 0;

	console.log(
		`[venue-extras] wakamatsu ${raceNo}R: entry ${wakamatsuEntryTable.length} / before ${wakamatsuBeforeInfo.length} / start ${startExhibition.length} / exhibition ${originalExhibition.length} / series ${wakamatsuSeriesResults.length} / course ${wakamatsuCourseStats.length} / national3 ${wakamatsuNationalRecent3.length} / local3 ${wakamatsuLocalRecent3.length} / frame10 ${wakamatsuFramePast10.length} / score ${wakamatsuScoreRateGuide.length} / motor ${motorSummary.length}`,
	);

	if (!hasAny) {
		return {
			raceNo,
			status: "waiting",
			source: WAKAMATSU_SOURCE,
			sourceType: "official-venue-yosou-tabs",
			wakamatsuEntryTable: [],
			wakamatsuBeforeInfo: [],
			startExhibition: [],
			originalExhibition: [],
			motorSummary: [],
			wakamatsuMotorHistory: [],
			wakamatsuRacerComments: [],
			racerComments: [],
			wakamatsuSeriesResults: [],
			wakamatsuCourseStats: [],
			wakamatsuNationalRecent3: [],
			wakamatsuLocalRecent3: [],
			wakamatsuFramePast10: [],
			wakamatsuScoreRateGuide: [],
		};
	}

	return {
		raceNo,
		status: "available",
		source: WAKAMATSU_SOURCE,
		sourceType: "official-venue-yosou-tabs",
		officialBeforeInfo,
		weatherCondition,
		wakamatsuEntryTable,
		wakamatsuBeforeInfo,
		startExhibition,
		originalExhibition,
		motorSummary,
		wakamatsuMotorHistory,
		wakamatsuRacerComments,
		racerComments: wakamatsuRacerComments,
		wakamatsuSeriesResults,
		wakamatsuCourseStats,
		wakamatsuNationalRecent3,
		wakamatsuLocalRecent3,
		wakamatsuFramePast10,
		wakamatsuScoreRateGuide,
	};
}

function parseFukuokaIdentity($, cell) {
	const infoLines = $(cell)
		.find(".com-subinfo")
		.toArray()
		.map((element) => readCellText($, element))
		.filter(Boolean);
	const playerName = readCellText($, $(cell).find(".com-rname").first());
	const head = infoLines[0] ?? "";
	const tail = infoLines[1] ?? "";
	const [className = "", branch = ""] = head.split("/").map((value) => compactText(value));
	const [registerNo = "", origin = "", age = ""] = tail.split("/").map((value) => compactText(value));

	return {
		className,
		registerNo,
		registrationNo: registerNo,
		playerName,
		profile: [branch, origin, age].filter(Boolean).join("/"),
	};
}

function parseFukuokaMotorEvaluationCode($, cell) {
	const imageSrc = $(cell).find("img").attr("src") ?? "";
	return imageSrc.match(/icon_race(\d+)\.png/)?.[1] ?? "";
}

function formatFukuokaMotorEvaluation({ dash = "", turn = "", stretch = "" }) {
	return [
		dash ? `出足:${dash}` : "",
		turn ? `まわり足:${turn}` : "",
		stretch ? `伸び足:${stretch}` : "",
	].filter(Boolean).join(" / ");
}

function parseFukuokaEntryRows(html) {
	const $ = load(html);
	const table = $(".category-syussou table").first().get(0) ?? findTableByKeywords($, ["平均ST", "モーター", "選手コメント"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tr").toArray();

	for (let rowIndex = 2; rowIndex + 2 < trList.length; rowIndex += 3) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		const secondCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		const thirdCells = $(trList[rowIndex + 2]).children("td,th").toArray();
		if (firstCells.length < 13) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[1]));
		if (!frameNo) {
			continue;
		}

		const identity = parseFukuokaIdentity($, firstCells[2]);
		const dashEvaluation = parseFukuokaMotorEvaluationCode($, firstCells[8]);
		const stretchEvaluation = parseFukuokaMotorEvaluationCode($, firstCells[9]);
		const turnEvaluation = parseFukuokaMotorEvaluationCode($, firstCells[10]);
		const cellComment = readCellText($, thirdCells[0] ?? null)
			.replace(/^選手コメント：?\s*/, "")
			.trim();
		const lightboxComment = readCellText($, $(firstCells[12]).find(".comment-table, .comment-list, dd.box.left").first())
			.replace(/^選手コメント：?\s*/, "")
			.trim();

		rows.push({
			frameNo,
			className: identity.className,
			registerNo: identity.registerNo,
			playerName: identity.playerName,
			profile: identity.profile,
			averageStart: readCellText($, firstCells[4]),
			nationalWinRate: readCellText($, firstCells[5]),
			nationalSecondRate: readCellText($, secondCells[0]),
			localWinRate: readCellText($, firstCells[6]),
			localSecondRate: readCellText($, secondCells[1]),
			motorNo: readCellText($, firstCells[7]),
			motorSecondRate: readCellText($, secondCells[2]),
			boatNo: "",
			boatSecondRate: "",
			comment: lightboxComment || cellComment,
			motorEvaluation: formatFukuokaMotorEvaluation({
				dash: dashEvaluation,
				turn: turnEvaluation,
				stretch: stretchEvaluation,
			}),
			earlyGuide: readCellText($, firstCells[11]),
			source: FUKUOKA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseFukuokaBeforeInfo(html) {
	const $ = load(html);
	const table = $(".category-cyokuzen table.cyokuzen").first().get(0) ?? findTableByKeywords($, ["展示タイム", "前走成績", "部品交換"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tr").toArray();

	for (let rowIndex = 2; rowIndex + 2 < trList.length; rowIndex += 3) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		const secondCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		const thirdCells = $(trList[rowIndex + 2]).children("td,th").toArray();
		if (firstCells.length < 11) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = parseFukuokaIdentity($, firstCells[1]);
		const previousRaceInfo = [
			readCellText($, firstCells[6]),
			readCellText($, firstCells[7]),
			readCellText($, firstCells[8]),
		].filter(Boolean).join(" / ");

		rows.push({
			frameNo,
			registerNo: identity.registerNo,
			className: identity.className,
			playerName: identity.playerName,
			profile: identity.profile,
			exhibitionTime: readCellText($, firstCells[3]),
			weight: readCellText($, firstCells[2]),
			weightAdjustment: readCellText($, secondCells[0]),
			tilt: readCellText($, firstCells[4]),
			partsExchange: readCellText($, $(thirdCells[0]).find("dd.box.left").first()) || readCellText($, thirdCells[0]),
			previousRaceInfo,
			motorNo: "",
			motorSecondRate: "",
			currentAverageStart: readCellText($, firstCells[9]),
			startOrder: readCellText($, firstCells[10]),
			source: FUKUOKA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseFukuokaStartLaneOffset(styleText) {
	const matched = String(styleText ?? "").match(/left:([\-\d.]+)px/);
	const laneOffset = Number.parseFloat(matched?.[1] ?? "NaN");
	return Number.isFinite(laneOffset) ? laneOffset : null;
}

function parseFukuokaStartExhibition(html, beforeInfoRows = []) {
	const $ = load(html);
	const table = $(".block.stTenji table.stTenji").first().get(0) ?? findTableByKeywords($, ["スタート展示", "S/D", "ST"]);

	if (!table) {
		return [];
	}

	const beforeInfoByFrame = new Map(beforeInfoRows.map((row) => [row.frameNo, row]));
	const rows = [];

	$(table)
		.find("tr")
		.slice(1)
		.each((rowIndex, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 5) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const beforeInfo = beforeInfoByFrame.get(frameNo) ?? null;
			rows.push({
				course: "", // Fukuoka table frame number is not confirmed exhibition course.
				frameNo,
				playerName: beforeInfo?.playerName ?? "",
				className: beforeInfo?.className ?? "",
				registerNo: beforeInfo?.registerNo ?? "",
				currentAverageStart: beforeInfo?.currentAverageStart ?? "",
				style: readCellText($, cells[1]),
				startTiming: readCellText($, $(cells[4]).find(".st").first()) || readCellText($, cells[4]),
				startOrder: beforeInfo?.startOrder ?? "",
				startLaneOffset: parseFukuokaStartLaneOffset($(cells[2]).find(".stTen").attr("style")),
				source: FUKUOKA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseFukuokaOriginalExhibition(html) {
	const $ = load(html);
	const table = $(".category-tenji table.tenji").first().get(0) ?? findTableByKeywords($, ["一周", "まわり足", "直線"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tr")
		.slice(2)
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 10) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseFukuokaIdentity($, cells[1]);
			rows.push({
				frameNo,
				className: identity.className,
				playerName: identity.playerName,
				registerNo: identity.registerNo,
				weight: readCellText($, cells[2]),
				weightAdjustment: readCellText($, cells[3]),
				tilt: readCellText($, cells[4]),
				exhibitionTime: readCellText($, cells[5]),
				motorNo: "",
				oneLapTime: readCellText($, cells[6]),
				turnTime: readCellText($, cells[7]),
				straightTime: readCellText($, cells[8]),
				exhibitionEvaluation: readCellText($, cells[9]),
				memo: "福岡公式 展示情報から取得",
				source: FUKUOKA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseFukuokaMotorEvaluation(entryRows, beforeInfoRows = []) {
	const beforeInfoByFrame = new Map(beforeInfoRows.map((row) => [row.frameNo, row]));

	return entryRows.map((row) => {
		const beforeInfo = beforeInfoByFrame.get(row.frameNo) ?? null;
		return {
			frameNo: row.frameNo,
			className: row.className,
			registerNo: row.registerNo,
			playerName: row.playerName,
			profile: row.profile,
			motorNo: row.motorNo,
			motorSecondRate: row.motorSecondRate,
			motorEvaluation: row.motorEvaluation,
			motorComment: row.comment,
			bestExhibitionTime: "",
			partsExchange: beforeInfo?.partsExchange ?? "",
			source: FUKUOKA_SOURCE,
		};
	});
}

function parseFukuokaSeriesResults(html) {
	const $ = load(html);
	const table = $(".category-setsukan table.setukan").first().get(0) ?? findTableByKeywords($, ["節間成績", "ST", "着"]);

	if (!table) {
		return [];
	}

	const dayLabels = $(table)
		.find("tr")
		.eq(1)
		.children("th")
		.toArray()
		.slice(1)
		.flatMap((cell) => {
			const label = readCellText($, cell);
			const spanCount = Number.parseInt($(cell).attr("colspan") ?? "1", 10);
			if (!label) {
				return [];
			}
			const repeatCount = Number.isFinite(spanCount) && spanCount > 0 ? spanCount : 1;
			return Array.from({ length: repeatCount }, () => label);
		})
		.slice(0, 16);

	const rows = [];
	const trList = $(table).find("tr").toArray();
	for (let rowIndex = 2; rowIndex + 3 < trList.length; rowIndex += 4) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		const secondCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		const thirdCells = $(trList[rowIndex + 2]).children("td,th").toArray();
		const fourthCells = $(trList[rowIndex + 3]).children("td,th").toArray();
		if (firstCells.length < 5) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = parseFukuokaIdentity($, firstCells[1]);
		rows.push({
			frameNo,
			className: identity.className,
			registerNo: identity.registerNo,
			playerName: identity.playerName,
			profile: identity.profile,
			raceNumbers: firstCells.slice(3).map((cell) => readCellText($, cell)).slice(0, 16),
			courses: secondCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 16),
			startTimings: thirdCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 16),
			finishOrders: fourthCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 16),
			dayLabels,
			source: FUKUOKA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseFukuokaRacerComments(html) {
	return parseFukuokaEntryRows(html)
		.map((row) => ({
			frameNo: row.frameNo,
			registerNo: row.registerNo,
			className: row.className,
			playerName: row.playerName,
			profile: row.profile,
			comment: row.comment,
			motorComment: row.motorEvaluation,
			source: FUKUOKA_SOURCE,
		}))
		.filter((row) => row.comment || row.motorComment);
}

export function parseFukuokaFramePast10(html) {
	const $ = load(html);
	const table = $(".category-waku10 table.Waku10").first().get(0) ?? findTableByKeywords($, ["枠番別過去10走", "平均ST"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tr").toArray();
	for (let rowIndex = 2; rowIndex + 1 < trList.length; rowIndex += 2) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		const secondCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		if (firstCells.length < 15) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			continue;
		}

		const identity = parseFukuokaIdentity($, firstCells[1]);
		rows.push({
			frameNo,
			className: identity.className,
			registerNo: identity.registerNo,
			playerName: identity.playerName,
			profile: identity.profile,
			courseHistory: firstCells.slice(3, 13).map((cell) => readPastCourseCell($, cell)).slice(0, 10),
			finishHistory: secondCells.slice(1, 11).map((cell) => readCellText($, cell)).slice(0, 10),
			startTimingHistory: [],
			frameWinRate: readCellText($, firstCells[13]),
			frameAverageStart: readCellText($, firstCells[14]),
			frameStartOrder: "",
			source: FUKUOKA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseFukuokaScoreRankingRows(html) {
	const $ = load(html);
	const table = $("table.table")
		.toArray()
		.find((element) => {
			const text = compactText($(element).text()).replaceAll(" ", "");
			return text.includes("得点率") && text.includes("選手名") && text.includes("登番");
		}) ?? null;

	if (!table) {
		return [];
	}

	return $(table)
		.find("tr")
		.toArray()
		.map((rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 11 || $(rowElement).find("th").length > 0) {
				return null;
			}

			return {
				scoreRank: readCellText($, cells[0]),
				className: readCellText($, cells[1]),
				registrationNo: readCellText($, cells[2]),
				playerName: readCellText($, cells[3]),
				scoreRate: readCellText($, cells[4]),
				score: readCellText($, cells[5]),
				penalty: readCellText($, cells[6]),
				starts: readCellText($, cells[7]),
				earlyGuide1: readCellText($, cells[9]),
				earlyGuide2: readCellText($, cells[10]),
			};
		})
		.filter(Boolean);
}

function parseFukuokaScoreRateGuide(html, entryRows, fallbackHtml = "") {
	const rankingRows = parseFukuokaScoreRankingRows(fallbackHtml || html);
	if (!rankingRows.length || !entryRows.length) {
		return [];
	}

	const rankingByRegistrationNo = new Map(rankingRows.map((row) => [row.registrationNo, row]));

	return entryRows
		.map((row) => {
			const ranking = rankingByRegistrationNo.get(row.registerNo);
			if (!ranking) {
				return null;
			}

			return {
				frameNo: row.frameNo,
				registrationNo: row.registerNo,
				playerName: row.playerName,
				className: row.className || ranking.className,
				averageStart: row.averageStart,
				winRate: row.nationalWinRate,
				secondRate: row.nationalSecondRate,
				localWinRate: row.localWinRate,
				localSecondRate: row.localSecondRate,
				motorNo: row.motorNo,
				motorSecondRate: row.motorSecondRate,
				scoreRate: ranking.scoreRate,
				scoreRank: ranking.scoreRank,
				earlyGuide1: ranking.earlyGuide1,
				earlyGuide2: ranking.earlyGuide2,
				source: FUKUOKA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseFukuokaCourseStats() {
	return [];
}

function parseFukuokaNationalRecent3() {
	return [];
}

function parseFukuokaLocalRecent3() {
	return [];
}

function toHamanakoDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toHamanakoRaceTabUrl({ date, raceNo, group, kind = 0 }) {
	const params = new URLSearchParams({
		day: toHamanakoDay(date),
		race: String(raceNo),
		kind: String(kind),
		if: "1",
	});
	return `${HAMANAKO_YOSOU_BASE_URL}${group}.php?${params.toString()}`;
}

function getDirectTableRows($, table) {
	const bodyRows = $(table).find("> tbody > tr").toArray();
	return bodyRows.length ? bodyRows : $(table).children("tr").toArray();
}

function splitHamanakoRateCell($, cell) {
	const values = $(cell)
		.find(".s_2rentan")
		.map((_, element) => readCellText($, element))
		.get()
		.filter(Boolean);
	if (values.length >= 2) {
		return values;
	}
	return readCellText($, cell).split(/\s+/).filter(Boolean);
}

function parseHamanakoIdentity($, cell) {
	const className = readCellText($, $(cell).find(".par-ico_kyubetu").first());
	const tobanText = readCellText($, $(cell).find(".com-toban").first());
	const registrationNo = compactText(tobanText.replace(className, "").replace("/", ""));
	const playerName = readCellText($, $(cell).find(".com-rname").first());
	const profile = readCellText($, $(cell).find(".com-subinfo").first());
	const profileParts = profile.split("/").map((part) => compactText(part));
	return {
		className,
		registrationNo,
		registerNo: registrationNo,
		playerName,
		racerName: playerName,
		branch: profileParts[0] ?? "",
		hometown: profileParts[1] ?? "",
		age: profileParts[2] ?? "",
	};
}

function readHamanakoNodeText(node) {
	if (!node) {
		return "";
	}
	if (node.type === "text") {
		return node.data ?? "";
	}
	return Array.isArray(node.children)
		? node.children.map((child) => readHamanakoNodeText(child)).join("")
		: "";
}

function isHamanakoFrameRow(cells, frameIndex = 0) {
	return Boolean(parseFrameNo(readHamanakoNodeText(cells[frameIndex])));
}

function parseHamanakoRacerResults(html) {
	const $ = load(html);
	const table = $("table").first();
	const rows = getDirectTableRows($, table);
	const results = [];

	for (const row of rows) {
		const cells = $(row).children("th,td").toArray();
		if (cells.length < 12 || !isHamanakoFrameRow(cells, 1)) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, cells[1]));
		const identity = parseHamanakoIdentity($, cells[2]);
		const nationalRates = splitHamanakoRateCell($, cells[5]);
		const localRates = splitHamanakoRateCell($, cells[6]);
		const motorRates = splitHamanakoRateCell($, cells[7]);
		const boatRates = splitHamanakoRateCell($, cells[8]);
		const comments = [];
		$(cells[9]).find(".comment-table01 tr").each((_, commentRow) => {
			const commentCells = $(commentRow).children("th,td").toArray();
			const label = readCellText($, commentCells[0]);
			const comment = readCellText($, commentCells[1]);
			if (comment) {
				comments.push(label ? `${label}: ${comment}` : comment);
			}
		});

		results.push({
			frameNo,
			...identity,
			fl: readCellText($, cells[3]),
			averageStart: readCellText($, cells[4]),
			winRate: nationalRates[0] ?? "",
			secondRate: nationalRates[1] ?? "",
			localWinRate: localRates[0] ?? "",
			localSecondRate: localRates[1] ?? "",
			motorNo: motorRates[0] ?? "",
			motorSecondRate: motorRates[1] ?? "",
			boatNo: boatRates[0] ?? "",
			boatSecondRate: boatRates[1] ?? "",
			comment: comments.join(" / "),
			motorEvaluation: [
				readCellText($, cells[10]),
				readCellText($, $(row).nextAll("tr").eq(2).children("td").first()),
				readCellText($, $(row).nextAll("tr").eq(3).children("td").first()),
			].filter(Boolean).join(" / "),
			quickRaceNo: readCellText($, cells[11]),
			source: HAMANAKO_SOURCE,
		});
	}

	return results;
}

function parseHamanakoBeforeInfo(html) {
	const $ = load(html);
	const rows = getDirectTableRows($, $("table").first());
	const beforeRows = [];

	for (let index = 0; index < rows.length; index += 1) {
		const cells = $(rows[index]).children("th,td").toArray();
		if (cells.length < 9 || !isHamanakoFrameRow(cells, 0)) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, cells[0]));
		const identity = parseHamanakoIdentity($, cells[1]);
		const adjustmentCells = $(rows[index + 1]).children("th,td").toArray();
		const weightAdjustment = adjustmentCells.length === 1 ? readCellText($, adjustmentCells[0]) : "";
		beforeRows.push({
			frameNo,
			...identity,
			exhibitionTime: readCellText($, cells[2]),
			weight: readCellText($, cells[3]),
			weightAdjustment,
			adjustment: weightAdjustment,
			tilt: readCellText($, cells[4]),
			previousRaceNo: readCellText($, cells[5]),
			previousRaceCourse: readCellText($, cells[6]),
			previousRaceStartTiming: readCellText($, cells[7]),
			previousRaceFinishOrder: readCellText($, cells[8]),
			partsExchange: readCellText($, cells[9]),
			memo: "",
			source: HAMANAKO_SOURCE,
		});
	}

	return beforeRows;
}

function parseHamanakoStartExhibition(html) {
	const $ = load(html);
	const table = $("table").first();
	const rows = getDirectTableRows($, table);
	const startVisualRows = table.find(".suimen_div").toArray();
	const startRows = [];

	for (const row of rows) {
		const cells = $(row).children("th,td").toArray();
		if (cells.length < 5 || !isHamanakoFrameRow(cells, 1)) {
			continue;
		}

		const course = parseFrameNo(readCellText($, cells[0]));
		const frameNo = parseFrameNo(readCellText($, cells[1]));
		const identity = parseHamanakoIdentity($, cells[2]);
		const visual = startVisualRows[course - 1];
		startRows.push({
			course,
			frameNo,
			...identity,
			currentAverageStart: readCellText($, cells[3]),
			startOrder: readCellText($, cells[4]),
			style: visual ? readCellText($, $(visual).find(".sd_area").first()) : "",
			startTiming: visual ? readCellText($, $(visual).find(".st_area").first()) : "",
			source: HAMANAKO_SOURCE,
		});
	}

	return startRows;
}

function parseHamanakoOriginalExhibition(html) {
	const $ = load(html);
	const rows = getDirectTableRows($, $("table").first());
	const exhibitionRows = [];

	for (const row of rows) {
		const cells = $(row).children("th,td").toArray();
		if (cells.length < 9 || !isHamanakoFrameRow(cells, 0)) {
			continue;
		}

		const identity = parseHamanakoIdentity($, cells[1]);
		exhibitionRows.push({
			frameNo: parseFrameNo(readCellText($, cells[0])),
			...identity,
			weight: readCellText($, cells[2]),
			weightAdjustment: readCellText($, cells[3]),
			adjustment: readCellText($, cells[3]),
			tilt: readCellText($, cells[4]),
			exhibitionTime: readCellText($, cells[5]),
			oneLapTime: readCellText($, cells[6]),
			turnTime: readCellText($, cells[7]),
			straightTime: readCellText($, cells[8]),
			exhibitionEvaluation: "",
			memo: "浜名湖公式オリジナル展示データ",
			source: HAMANAKO_SOURCE,
		});
	}

	return exhibitionRows;
}

function parseHamanakoSeriesResults(html) {
	const $ = load(html);
	const rows = getDirectTableRows($, $("table").first());
	const results = [];

	for (let index = 0; index < rows.length; index += 4) {
		const raceCells = $(rows[index]).children("th,td").toArray();
		if (raceCells.length < 4 || !isHamanakoFrameRow(raceCells, 0)) {
			continue;
		}
		const courseCells = $(rows[index + 1]).children("th,td").toArray();
		const startCells = $(rows[index + 2]).children("th,td").toArray();
		const finishCells = $(rows[index + 3]).children("th,td").toArray();
		results.push({
			frameNo: parseFrameNo(readCellText($, raceCells[0])),
			...parseHamanakoIdentity($, raceCells[1]),
			raceNumbers: raceCells.slice(3, 15).map((cell) => readCellText($, cell)),
			courses: courseCells.slice(1, 13).map((cell) => readCellText($, cell)),
			startTimings: startCells.slice(1, 13).map((cell) => readCellText($, cell)),
			finishOrders: finishCells.slice(1, 13).map((cell) => readCellText($, cell)),
			source: HAMANAKO_SOURCE,
		});
	}

	return results;
}

function parseHamanakoRecent3(html, { local = false } = {}) {
	const $ = load(html);
	const rows = getDirectTableRows($, $("table").first());
	const results = [];

	for (let index = 0; index < rows.length; index += 2) {
		const infoCells = $(rows[index]).children("th,td").toArray();
		if (infoCells.length < 5 || !isHamanakoFrameRow(infoCells, 0)) {
			continue;
		}
		const resultCells = $(rows[index + 1]).children("th,td").toArray();
		const histories = [0, 1, 2].map((historyIndex) => {
			const raw = readCellText($, infoCells[historyIndex + 2]);
			const result = readCellText($, resultCells[historyIndex]);
			return raw || result
				? {
						venueName: local ? HAMANAKO_VENUE_NAME : "",
						grade: raw.match(/^(SG|ＧⅠ|ＧⅡ|ＧⅢ|一般)/)?.[1] ?? "",
						dateRange: raw.match(/\d{2}\/\d{2}\/\d{2}～\d{2}\/\d{2}\/\d{2}/)?.[0] ?? "",
						results: result,
						raw,
					}
				: null;
		}).filter(Boolean);

		results.push({
			frameNo: parseFrameNo(readCellText($, infoCells[0])),
			...parseHamanakoIdentity($, infoCells[1]),
			histories,
			source: HAMANAKO_SOURCE,
		});
	}

	return results;
}

export function parseHamanakoNationalRecent3(html) {
	return parseHamanakoRecent3(html, { local: false });
}

export function parseHamanakoLocalRecent3(html) {
	return parseHamanakoRecent3(html, { local: true });
}

export function parseHamanakoFramePast10(html) {
	const $ = load(html);
	const rows = getDirectTableRows($, $("table").first());
	const results = [];

	for (let index = 0; index < rows.length; index += 2) {
		const courseCells = $(rows[index]).children("th,td").toArray();
		if (courseCells.length < 16 || !isHamanakoFrameRow(courseCells, 0)) {
			continue;
		}
		const finishCells = $(rows[index + 1]).children("th,td").toArray();
		results.push({
			frameNo: parseFrameNo(readCellText($, courseCells[0])),
			...parseHamanakoIdentity($, courseCells[1]),
			courseHistory: courseCells.slice(3, 13).map((cell) => readCellText($, cell)),
			finishHistory: finishCells.slice(1, 11).map((cell) => readCellText($, cell)),
			startTimingHistory: [],
			frameWinRate: readCellText($, courseCells[13]),
			frameAverageStart: readCellText($, courseCells[14]),
			frameStartOrder: readCellText($, courseCells[15]),
			source: HAMANAKO_SOURCE,
		});
	}

	return results;
}

function parseHamanakoScoreRateGuide(html, racerResults = []) {
	const $ = load(html);
	const rows = getDirectTableRows($, $("table").first());
	const resultByFrame = new Map(racerResults.map((row) => [row.frameNo, row]));
	const scoreRows = [];

	for (const row of rows) {
		const cells = $(row).children("th,td").toArray();
		if (cells.length < 11 || !isHamanakoFrameRow(cells, 0)) {
			continue;
		}
		const frameNo = parseFrameNo(readCellText($, cells[0]));
		const entry = resultByFrame.get(frameNo) ?? {};
		scoreRows.push({
			frameNo,
			...parseHamanakoIdentity($, cells[1]),
			averageStart: entry.averageStart ?? "",
			winRate: entry.winRate ?? "",
			secondRate: entry.secondRate ?? "",
			localWinRate: entry.localWinRate ?? "",
			localSecondRate: entry.localSecondRate ?? "",
			motorNo: entry.motorNo ?? "",
			motorSecondRate: entry.motorSecondRate ?? "",
			scoreRate: readCellText($, cells[2]),
			rank: readCellText($, cells[3]),
			firstPlaceScoreRate: readCellText($, cells[4]),
			secondPlaceScoreRate: readCellText($, cells[5]),
			thirdPlaceScoreRate: readCellText($, cells[6]),
			fourthPlaceScoreRate: readCellText($, cells[7]),
			fifthPlaceScoreRate: readCellText($, cells[8]),
			sixthPlaceScoreRate: readCellText($, cells[9]),
			quickRaceNo: readCellText($, cells[10]),
			source: HAMANAKO_SOURCE,
		});
	}

	return scoreRows;
}

function parseHamanakoMotorHistory(html) {
	const $ = load(html);
	const rows = getDirectTableRows($, $("table").first());
	const motorRows = [];

	for (let index = 0; index < rows.length; index += 3) {
		const cells = $(rows[index]).children("th,td").toArray();
		if (cells.length < 10 || !isHamanakoFrameRow(cells, 0)) {
			continue;
		}
		const historyEntries = [];
		const firstHistory = cells.slice(5, 10).map((cell) => readCellText($, cell));
		if (firstHistory.some(Boolean)) {
			historyEntries.push({
				label: firstHistory[0],
				motorGrade: firstHistory[1],
				playerName: firstHistory[2],
				results: firstHistory[3],
				comment: firstHistory[4],
			});
		}
		for (const offset of [1, 2]) {
			const historyCells = $(rows[index + offset]).children("th,td").toArray();
			const values = historyCells.map((cell) => readCellText($, cell));
			if (values.some(Boolean)) {
				historyEntries.push({
					label: values[0] ?? "",
					motorGrade: values[1] ?? "",
					playerName: values[2] ?? "",
					results: values[3] ?? "",
					comment: values[4] ?? "",
				});
			}
		}

		const motorNoAndRate = readCellText($, cells[3]);
		motorRows.push({
			frameNo: parseFrameNo(readCellText($, cells[0])),
			...parseHamanakoIdentity($, cells[1]),
			motorGrade: readCellText($, cells[2]),
			motorNo: motorNoAndRate.slice(0, -4) || motorNoAndRate,
			motorSecondRate: motorNoAndRate.slice(-4),
			comment: historyEntries[0]?.comment ?? "",
			historyEntries,
			source: HAMANAKO_SOURCE,
		});
	}

	return motorRows;
}

function parseHamanakoWaterSurfaceInfo(html) {
	const $ = load(html);
	const text = compactText($("main, body").text());
	return text
		? {
				source: HAMANAKO_SOURCE,
				surfaceFeature: text.slice(0, 600),
			}
		: null;
}

function parseHamanakoWeatherCondition(html) {
	const $ = load(html);
	const table = $("table").eq(1);
	const cells = table.find("tr").last().children("th,td").toArray().map((cell) => readCellText($, cell));
	return cells.some(Boolean)
		? {
				weather: cells[0] ?? "",
				windDirection: cells[1] ?? "",
				windSpeed: cells[2] ?? "",
				waveHeight: cells[3] ?? "",
				temperature: cells[4] ?? "",
				waterTemperature: cells[5] ?? "",
				source: HAMANAKO_SOURCE,
			}
		: null;
}

async function fetchHamanakoVenueExtras({ date, raceNo }) {
	const historyEvidence={};
	const settled = await Promise.allSettled([
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-syussou", kind: 0 })),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-syussou", kind: 1 })),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-syussou", kind: 2 }),ev=>{historyEvidence.national=ev;}),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-syussou", kind: 3 }),ev=>{historyEvidence.local=ev;}),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-syussou", kind: 4 }),ev=>{historyEvidence.frame=ev;}),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-syussou", kind: 5 })),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-cyokuzen", kind: 0 })),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-cyokuzen", kind: 1 })),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-cyokuzen", kind: 2 })),
		fetchHamanakoHtml(toHamanakoRaceTabUrl({ date, raceNo, group: "group-yosou", kind: 3 })),
	]);

	const [
		racerHtml,
		seriesHtml,
		nationalHtml,
		localHtml,
		frame10Html,
		scoreHtml,
		beforeHtml,
		startHtml,
		originalHtml,
		motorHtml,
	] = settled.map((result) => result.status === "fulfilled" ? result.value : "");

	const hamanakoRacerResults = parseHamanakoRacerResults(racerHtml);
	const hamanakoSeriesResults = parseHamanakoSeriesResults(seriesHtml);
	const hamanakoNationalRecent3 = attachHistoryEvidence(parseHamanakoNationalRecent3(nationalHtml),historyEvidence.national);
	const hamanakoLocalRecent3 = attachHistoryEvidence(parseHamanakoLocalRecent3(localHtml),historyEvidence.local);
	const hamanakoFramePast10 = attachHistoryEvidence(parseHamanakoFramePast10(frame10Html),historyEvidence.frame);
	const hamanakoScoreRateGuide = parseHamanakoScoreRateGuide(scoreHtml, hamanakoRacerResults);
	const hamanakoBeforeInfo = parseHamanakoBeforeInfo(beforeHtml).map((row) => {
		const entry = hamanakoRacerResults.find((item) => item.frameNo === row.frameNo) ?? {};
		return {
			...row,
			motorNo: entry.motorNo ?? "",
			motorSecondRate: entry.motorSecondRate ?? "",
			boatNo: entry.boatNo ?? "",
			boatSecondRate: entry.boatSecondRate ?? "",
		};
	});
	const startExhibition = parseHamanakoStartExhibition(startHtml);
	const originalExhibition = parseHamanakoOriginalExhibition(originalHtml).map((row) => {
		const entry = hamanakoRacerResults.find((item) => item.frameNo === row.frameNo) ?? {};
		return {
			...row,
			motorNo: entry.motorNo ?? "",
			motorSecondRate: entry.motorSecondRate ?? "",
			boatNo: entry.boatNo ?? "",
			boatSecondRate: entry.boatSecondRate ?? "",
		};
	});
	const hamanakoMotorHistory = parseHamanakoMotorHistory(motorHtml);
	const weatherCondition = parseHamanakoWeatherCondition(startHtml);
	const racerComments = hamanakoRacerResults
		.filter((row) => row.comment)
		.map((row) => ({ frameNo: row.frameNo, comment: row.comment, source: HAMANAKO_SOURCE }));
	const motorSummary = hamanakoMotorHistory.length
		? hamanakoMotorHistory
		: hamanakoRacerResults
			.filter((row) => row.motorNo)
			.map((row) => ({
				frameNo: row.frameNo,
				motorNo: row.motorNo,
				motorGrade: row.motorEvaluation,
				comment: row.comment,
				source: HAMANAKO_SOURCE,
			}));
	const officialBeforeInfo = hamanakoBeforeInfo.length || startExhibition.length || hamanakoScoreRateGuide.length
		? {
				status: "available",
				source: HAMANAKO_SOURCE,
				exhibitionRows: hamanakoBeforeInfo,
				startExhibition,
				scoreQuickLook: hamanakoScoreRateGuide,
			}
		: null;
	const hasAny = [
		hamanakoRacerResults,
		hamanakoSeriesResults,
		hamanakoNationalRecent3,
		hamanakoLocalRecent3,
		hamanakoFramePast10,
		hamanakoScoreRateGuide,
		hamanakoBeforeInfo,
		startExhibition,
		originalExhibition,
		hamanakoMotorHistory,
	].some((rows) => rows.length > 0);

	console.log(
		`[venue-extras] hamanako ${raceNo}R: racer ${hamanakoRacerResults.length} / series ${hamanakoSeriesResults.length} / national3 ${hamanakoNationalRecent3.length} / local3 ${hamanakoLocalRecent3.length} / frame10 ${hamanakoFramePast10.length} / score ${hamanakoScoreRateGuide.length} / before ${hamanakoBeforeInfo.length} / start ${startExhibition.length} / exhibition ${originalExhibition.length} / motor ${motorSummary.length}`,
	);

	return {
		raceNo,
		status: hasAny ? "available" : "waiting",
		source: HAMANAKO_SOURCE,
		sourceType: "hamanako-official-extras",
		officialBeforeInfo,
		weatherCondition,
		beforeInfo: hamanakoBeforeInfo,
		hamanakoBeforeInfo,
		startExhibition,
		originalExhibition,
		hamanakoRacerResults,
		racerComments,
		motorSummary,
		hamanakoMotorHistory,
		hamanakoSeriesResults,
		sectionResults: hamanakoSeriesResults,
		hamanakoNationalRecent3,
		nationalRecent3: hamanakoNationalRecent3,
		hamanakoLocalRecent3,
		localRecent3: hamanakoLocalRecent3,
		hamanakoFramePast10,
		frameLast10: hamanakoFramePast10,
		hamanakoScoreRateGuide,
		scoreRateGuide: hamanakoScoreRateGuide,
	};
}

async function buildHamanakoVenueExtras(feed, date) {
	const hamanakoVenue = findVenue(feed, HAMANAKO_VENUE_NAME);

	if (!hamanakoVenue) {
		console.log("[venue-extras] hamanako: not held today");
		return null;
	}

	try {
		const races = getRaceList(hamanakoVenue);
		const waterSurfaceInfo = await fetchHamanakoHtml(HAMANAKO_WATER_SURFACE_URL)
			.then(parseHamanakoWaterSurfaceInfo)
			.catch((error) => {
				console.warn(`[venue-extras] hamanako water surface failed: ${error.message}`);
				return null;
			});
		const raceExtras = [];

		for (const race of races) {
			raceExtras.push(await fetchHamanakoVenueExtras({ date, raceNo: race.raceNo }));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;
		return {
			venueCode: String(hamanakoVenue.venueCode ?? "06"),
			venueName: HAMANAKO_VENUE_NAME,
			source: HAMANAKO_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-hamanako-data",
			waterSurfaceInfo,
			note: "浜名湖公式の出走表、直前情報、スタート展示、オリジナル展示、節間成績、過去3節、枠番別10走、得点率早見、モーター評価を取得。",
			races: raceExtras.map((race) => ({
				...race,
				waterSurfaceInfo,
			})),
		};
	} catch (error) {
		console.warn(`[venue-extras] hamanako failed: ${error.message}`);
		return {
			venueCode: String(hamanakoVenue.venueCode ?? "06"),
			venueName: HAMANAKO_VENUE_NAME,
			source: HAMANAKO_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `浜名湖公式データの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

function toTodaDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function toTodaRaceNo(raceNo) {
	return String(raceNo).padStart(2, "0");
}

function toTodaRaceXmlUrl({ date, raceNo, name }) {
	return `${TODA_XML_BASE_URL}kaisai/${toTodaDay(date)}/${name}_${toTodaRaceNo(raceNo)}.xml`;
}

function loadTodaXml(xml) {
	return load(String(xml ?? ""), { xmlMode: true });
}

function readTodaText($, scope, tagName) {
	return compactText($(scope).children(tagName).first().text());
}

function readTodaRecordFrameNo($, record) {
	return parseFrameNo(readTodaText($, record, "teiban"));
}

function createTodaEntryMap(entryRows = []) {
	return new Map((Array.isArray(entryRows) ? entryRows : []).map((row) => [row.frameNo, row]));
}

function readTodaEntryIdentity($, record, entryRows = []) {
	const frameNo = readTodaRecordFrameNo($, record);
	const entry = createTodaEntryMap(entryRows).get(frameNo) ?? {};
	const registrationNo = readTodaText($, record, "toban") || entry.registrationNo || entry.registerNo || "";
	const playerName = readTodaText($, record, "name") || entry.playerName || entry.racerName || "";
	return {
		frameNo,
		registrationNo,
		registerNo: registrationNo,
		playerName,
		racerName: playerName,
		className: readTodaText($, record, "kyu") || entry.className || "",
	};
}

function parseTodaEntryTable(xml) {
	const $ = loadTodaXml(xml);
	return $("record")
		.toArray()
		.map((record) => {
			const frameNo = readTodaRecordFrameNo($, record);
			if (!frameNo) {
				return null;
			}
			const fCount = Number.parseInt(readTodaText($, record, "fsu") || "0", 10);
			const lCount = Number.parseInt(readTodaText($, record, "lsu") || "0", 10);
			const fl = [
				Number.isFinite(fCount) && fCount > 0 ? `F${fCount}` : "",
				Number.isFinite(lCount) && lCount > 0 ? `L${lCount}` : "",
			].filter(Boolean).join(" ");
			const registrationNo = readTodaText($, record, "toban");
			const playerName = readTodaText($, record, "name");
			return {
				frameNo,
				registrationNo,
				registerNo: registrationNo,
				playerName,
				racerName: playerName,
				className: readTodaText($, record, "kyu"),
				branch: readTodaText($, record, "syusin"),
				hometown: readTodaText($, record, "syussinchi"),
				age: readTodaText($, record, "nenrei"),
				weight: readTodaText($, record, "taiju"),
				fl,
				averageStart: readTodaText($, record, "p_st"),
				winRate: readTodaText($, record, "zsyo"),
				secondRate: readTodaText($, record, "z2ren"),
				thirdRate: readTodaText($, record, "z3ren"),
				localWinRate: readTodaText($, record, "jsyo"),
				localSecondRate: readTodaText($, record, "j2ren"),
				localThirdRate: readTodaText($, record, "j3ren"),
				motorNo: readTodaText($, record, "mno"),
				motorSecondRate: readTodaText($, record, "m2ren"),
				boatNo: readTodaText($, record, "bno"),
				boatSecondRate: readTodaText($, record, "b2ren"),
				quickRaceNo: readTodaText($, record, "haya"),
				comment: readTodaText($, record, "com1"),
				source: TODA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaSeriesResults(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			if (!identity.frameNo) {
				return null;
			}
			const entries = [];
			const raceNumbers = [];
			const courses = [];
			const startTimings = [];
			const finishOrders = [];
			for (let day = 1; day <= 7; day += 1) {
				for (let run = 1; run <= 2; run += 1) {
					const suffix = `${day}-${run}`;
					const raceNumber = readTodaText($, record, `teiban${suffix}`);
					const course = readTodaText($, record, `sin${suffix}`);
					const startTiming = readTodaText($, record, `st${suffix}`);
					const finishOrder = readTodaText($, record, `chaku${suffix}`);
					if ([raceNumber, course, startTiming, finishOrder].some(Boolean)) {
						entries.push({ day, raceNumber, course, startTiming, finishOrder });
					}
					raceNumbers.push(raceNumber);
					courses.push(course);
					startTimings.push(startTiming);
					finishOrders.push(finishOrder);
				}
			}
			return {
				...entryByFrame.get(identity.frameNo),
				...identity,
				raceNumbers,
				courses,
				startTimings,
				finishOrders,
				entries,
				source: TODA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaRecent3(xml, entryRows = [], { local = false } = {}) {
	const $ = loadTodaXml(xml);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			if (!identity.frameNo) {
				return null;
			}
			const histories = [1, 2, 3]
				.map((index) => {
					const grade = readTodaText($, record, `grade${index}`);
					const venueName = readTodaText($, record, `jyo${index}`) || (local ? TODA_VENUE_NAME : "");
					const dateRange = readTodaText($, record, `term${index}`);
					const results = readTodaText($, record, `chaku${index}`);
					return [grade, venueName, dateRange, results].some(Boolean)
						? { grade, venueName, dateRange, results, raw: [grade, venueName, dateRange, results].filter(Boolean).join(" ") }
						: null;
				})
				.filter(Boolean);
			return {
				...createTodaEntryMap(entryRows).get(identity.frameNo),
				...identity,
				histories,
				source: TODA_SOURCE,
			};
		})
		.filter((row) => row && row.histories.length > 0)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaNationalRecent3(xml, entryRows = []) {
	return parseTodaRecent3(xml, entryRows, { local: false });
}

function parseTodaLocalRecent3(xml, entryRows = []) {
	return parseTodaRecent3(xml, entryRows, { local: true });
}

function parseTodaMotorRecent3(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			if (!identity.frameNo) {
				return null;
			}
			const entry = entryByFrame.get(identity.frameNo) ?? {};
			const historyEntries = [1, 2, 3]
				.map((index) => {
					const grade = readTodaText($, record, `grade${index}`);
					const playerName = readTodaText($, record, `name${index}`);
					const className = readTodaText($, record, `kyu${index}`);
					const results = readTodaText($, record, `chaku${index}`);
					return [grade, playerName, className, results].some(Boolean)
						? { grade, playerName, className, results }
						: null;
				})
				.filter(Boolean);
			return {
				...entry,
				...identity,
				motorNo: entry.motorNo ?? "",
				motorSecondRate: entry.motorSecondRate ?? "",
				boatNo: entry.boatNo ?? "",
				boatSecondRate: entry.boatSecondRate ?? "",
				comment: historyEntries[0]?.results ? `直近使用: ${historyEntries[0].playerName} ${historyEntries[0].results}` : "",
				historyEntries,
				source: TODA_SOURCE,
			};
		})
		.filter((row) => row && row.historyEntries.length > 0)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaFramePast10(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			if (!identity.frameNo) {
				return null;
			}
			const courseHistory = [];
			const startTimingHistory = [];
			const finishHistory = [];
			for (let index = 1; index <= 10; index += 1) {
				const suffix = String(index).padStart(2, "0");
				courseHistory.push(readTodaText($, record, `sin${suffix}`));
				startTimingHistory.push(readTodaText($, record, `st${suffix}`));
				finishHistory.push(readTodaText($, record, `chaku${suffix}`));
			}
			return {
				...entryByFrame.get(identity.frameNo),
				...identity,
				courseHistory,
				startTimingHistory,
				finishHistory,
				frameWinRate: readTodaText($, record, "rate"),
				frameAverageStart: readTodaText($, record, "avrg"),
				source: TODA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaScoreRateGuide(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			const frameNo = identity.frameNo || parseFrameNo(readTodaText($, record, "waku"));
			if (!frameNo) {
				return null;
			}
			const entry = entryByFrame.get(frameNo) ?? {};
			const scoreRate = readTodaText($, record, "tokutenritu") || readTodaText($, record, "rate") || readTodaText($, record, "scoreRate");
			const score = readTodaText($, record, "tokuten") || readTodaText($, record, "score");
			const rank = readTodaText($, record, "rank") || readTodaText($, record, "juni");
			if (![scoreRate, score, rank].some(Boolean)) {
				return null;
			}
			return {
				...entry,
				...identity,
				frameNo,
				scoreRate,
				score,
				rank,
				startCount: readTodaText($, record, "syusso") || readTodaText($, record, "raceCount"),
				deduction: readTodaText($, record, "gen") || readTodaText($, record, "deduction"),
				source: TODA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function readTodaPartsExchange($, record) {
	const parts = [];
	for (let index = 1; index <= 8; index += 1) {
		const code = readTodaText($, record, `bcd${index}`);
		const count = readTodaText($, record, `bsu${index}`);
		if (code || (count && count !== "00")) {
			parts.push(count && count !== "00" ? `${code || "部品"}${count}` : code);
		}
	}
	return parts.join(" / ");
}

function parseTodaBeforeInfo(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			if (!identity.frameNo) {
				return null;
			}
			const entry = entryByFrame.get(identity.frameNo) ?? {};
			return {
				...entry,
				...identity,
				weight: readTodaText($, record, "taiju") || entry.weight || "",
				weightAdjustment: readTodaText($, record, "ctaiju"),
				adjustment: readTodaText($, record, "ctaiju"),
				exhibitionTime: readTodaText($, record, "ttime"),
				tilt: readTodaText($, record, "tiltc"),
				course: readTodaText($, record, "scs"),
				startTiming: readTodaText($, record, "sst"),
				style: readTodaText($, record, "skubun"),
				partsExchange: readTodaPartsExchange($, record),
				propeller: readTodaText($, record, "propeller"),
				memo: readTodaText($, record, "sjiko"),
				motorNo: readTodaText($, record, "mno") || entry.motorNo || "",
				motorSecondRate: readTodaText($, record, "m2ren") || entry.motorSecondRate || "",
				boatNo: readTodaText($, record, "bno") || entry.boatNo || "",
				boatSecondRate: readTodaText($, record, "b2ren") || entry.boatSecondRate || "",
				source: TODA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaStartExhibition(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			if (!identity.frameNo) {
				return null;
			}
			const entry = entryByFrame.get(identity.frameNo) ?? {};
			return {
				...identity,
				course: parseFrameNo(readTodaText($, record, "scs")) ?? "",
				currentAverageStart: entry.averageStart ?? "",
				startTiming: readTodaText($, record, "sst"),
				style: readTodaText($, record, "skubun"),
				source: TODA_SOURCE,
			};
		})
		.filter((row) => row && (row.startTiming || row.course))
		.sort((left, right) => (left.course ?? left.frameNo) - (right.course ?? right.frameNo));
}

function parseTodaReporterComment(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			const comment = readTodaText($, record, "comment");
			if (!identity.frameNo || !comment) {
				return null;
			}
			const entry = entryByFrame.get(identity.frameNo) ?? {};
			return {
				frameNo: identity.frameNo,
				registrationNo: identity.registrationNo || entry.registrationNo || "",
				playerName: identity.playerName || entry.playerName || "",
				comment,
				source: TODA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaOriginalExhibition(xml, entryRows = []) {
	const $ = loadTodaXml(xml);
	const entryByFrame = createTodaEntryMap(entryRows);
	return $("record")
		.toArray()
		.map((record) => {
			const identity = readTodaEntryIdentity($, record, entryRows);
			if (!identity.frameNo) {
				return null;
			}
			const entry = entryByFrame.get(identity.frameNo) ?? {};
			const rankMemo = [
				`展示順位:${readTodaText($, record, "ttm_rank")}`,
				`直線順位:${readTodaText($, record, "str_rank")}`,
				`回り足順位:${readTodaText($, record, "cnr_rank")}`,
				`一周順位:${readTodaText($, record, "rnd_rank")}`,
			].filter((value) => !value.endsWith(":")).join(" / ");
			return {
				...entry,
				...identity,
				weight: readTodaText($, record, "taiju") || entry.weight || "",
				weightAdjustment: readTodaText($, record, "ctaiju"),
				adjustment: readTodaText($, record, "ctaiju"),
				tilt: readTodaText($, record, "tiltc"),
				exhibitionTime: readTodaText($, record, "ttime"),
				straightTime: readTodaText($, record, "str"),
				turnTime: readTodaText($, record, "cnr"),
				oneLapTime: readTodaText($, record, "rnd"),
				exhibitionEvaluation: rankMemo,
				memo: "\u6238\u7530\u516c\u5f0f\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf",
				source: TODA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTodaWeatherCondition(xml) {
	const $ = loadTodaXml(xml);
	const record = $("record").first();
	if (!record.length) {
		return null;
	}
	return {
		weather: readTodaText($, record, "tenko"),
		windDirection: [readTodaText($, record, "fuko1"), readTodaText($, record, "fuko2")].filter(Boolean).join(" "),
		windSpeed: readTodaText($, record, "fusoku"),
		waveHeight: readTodaText($, record, "hako"),
		temperature: readTodaText($, record, "kion"),
		waterTemperature: readTodaText($, record, "suion"),
		waterLevel: readTodaText($, record, "suii"),
		source: TODA_SOURCE,
	};
}

function parseTodaWaterSurfaceInfo(xml) {
	const weather = parseTodaWeatherCondition(xml);
	return weather
		? {
				source: TODA_SOURCE,
				surfaceFeature: [
					weather.weather ? `天候 ${weather.weather}` : "",
					weather.windDirection ? `風向 ${weather.windDirection}` : "",
					weather.windSpeed ? `風速 ${weather.windSpeed}m` : "",
					weather.waveHeight ? `波高 ${weather.waveHeight}cm` : "",
					weather.temperature ? `気温 ${weather.temperature}℃` : "",
					weather.waterTemperature ? `水温 ${weather.waterTemperature}℃` : "",
				].filter(Boolean).join(" / "),
			}
		: null;
}

async function fetchTodaVenueExtras({ date, raceNo, weatherXml = "" }) {
	let frameHistoryEvidence;
	const sources = [
		["entry", "race_table"],
		["series", "race_table_series"],
		["national3", "race_table_all3"],
		["local3", "race_table_toda"],
		["motor3", "race_table_3series_moter"],
		["frame10", "race_table_10race"],
		["score", "race_table_point"],
		["before", "race_table_before"],
		["original", "race_table_original"],
		["comment", "race_table_comment"],
	];
	const settled = await Promise.allSettled(
		sources.map(([key, name]) => fetchTodaXml(toTodaRaceXmlUrl({ date, raceNo, name }),key==="frame10"?ev=>{frameHistoryEvidence=ev;}:undefined)),
	);
	const htmlByKey = Object.fromEntries(sources.map(([key], index) => [key, settled[index].status === "fulfilled" ? settled[index].value : ""]));
	const sourceStatus = Object.fromEntries(sources.map(([key], index) => [key, settled[index].status === "fulfilled" ? "available" : "missing"]));
	const warnings = sources
		.map(([key], index) => settled[index].status === "rejected" ? `${key}: ${settled[index].reason.message}` : "")
		.filter(Boolean);

	const todaEntryTable = parseTodaEntryTable(htmlByKey.entry);
	const todaSeriesResults = parseTodaSeriesResults(htmlByKey.series, todaEntryTable);
	const todaNationalRecent3 = parseTodaNationalRecent3(htmlByKey.national3, todaEntryTable);
	const todaLocalRecent3 = parseTodaLocalRecent3(htmlByKey.local3, todaEntryTable);
	const todaMotorRecent3 = parseTodaMotorRecent3(htmlByKey.motor3, todaEntryTable);
	const todaFramePast10 = parseTodaFramePast10(htmlByKey.frame10, todaEntryTable).map(row=>{
		const $=loadTodaXml(htmlByKey.frame10);
		const direct=$("record").toArray().filter(record=>readTodaRecordFrameNo($,record)===Number(row.frameNo));
		const explicit=direct.length===1?readTodaText($,direct[0],"toban"):"";
		return explicit&&explicit===String(row.registrationNo??row.registerNo??"")&&frameHistoryEvidence?{...row,historyEvidence:frameHistoryEvidence}:row;
	});
	const todaScoreRateGuide = parseTodaScoreRateGuide(htmlByKey.score, todaEntryTable);
	const todaBeforeInfo = parseTodaBeforeInfo(htmlByKey.before, todaEntryTable);
	const startExhibition = parseTodaStartExhibition(htmlByKey.before, todaEntryTable);
	const originalExhibition = parseTodaOriginalExhibition(htmlByKey.original, todaEntryTable);
	const racerComments = parseTodaReporterComment(htmlByKey.comment, todaEntryTable);
	const weatherCondition = parseTodaWeatherCondition(weatherXml);
	const motorSummary = todaMotorRecent3.length
		? todaMotorRecent3
		: todaEntryTable
			.filter((row) => row.motorNo)
			.map((row) => ({
				frameNo: row.frameNo,
				playerName: row.playerName,
				motorNo: row.motorNo,
				motorSecondRate: row.motorSecondRate,
				boatNo: row.boatNo,
				boatSecondRate: row.boatSecondRate,
				source: TODA_SOURCE,
			}));
	const officialBeforeInfo = todaBeforeInfo.length || startExhibition.length || todaScoreRateGuide.length
		? {
				status: "available",
				source: TODA_SOURCE,
				exhibitionRows: todaBeforeInfo,
				startExhibition,
				scoreQuickLook: todaScoreRateGuide,
				weatherCondition,
			}
		: null;
	const hasAny = [
		todaEntryTable,
		todaSeriesResults,
		todaNationalRecent3,
		todaLocalRecent3,
		todaMotorRecent3,
		todaFramePast10,
		todaScoreRateGuide,
		todaBeforeInfo,
		startExhibition,
		originalExhibition,
		racerComments,
	].some((rows) => rows.length > 0);

	console.log(
		`[venue-extras] toda ${raceNo}R: entry ${todaEntryTable.length} / series ${todaSeriesResults.length} / national3 ${todaNationalRecent3.length} / local3 ${todaLocalRecent3.length} / motor3 ${todaMotorRecent3.length} / frame10 ${todaFramePast10.length} / score ${todaScoreRateGuide.length} / before ${todaBeforeInfo.length} / start ${startExhibition.length} / comments ${racerComments.length} / exhibition ${originalExhibition.length}`,
	);

	return {
		raceNo,
		status: hasAny ? "available" : "waiting",
		source: TODA_SOURCE,
		sourceType: "toda-official-extras",
		sourceStatus,
		warnings,
		officialBeforeInfo,
		weatherCondition,
		beforeInfo: todaBeforeInfo,
		todaEntryTable,
		todaSeriesResults,
		sectionResults: todaSeriesResults,
		todaNationalRecent3,
		nationalRecent3: todaNationalRecent3,
		todaLocalRecent3,
		localRecent3: todaLocalRecent3,
		todaMotorRecent3,
		motorSummary,
		todaFramePast10,
		frameLast10: todaFramePast10,
		todaScoreRateGuide,
		scoreRateGuide: todaScoreRateGuide,
		todaBeforeInfo,
		startExhibition,
		originalExhibition,
		racerComments,
	};
}

async function buildTodaVenueExtras(feed, date) {
	const todaVenue = findVenue(feed, TODA_VENUE_NAME);

	if (!todaVenue) {
		console.log("[venue-extras] toda: not held today");
		return null;
	}

	try {
		const races = getRaceList(todaVenue);
		const weatherXml = await fetchTodaXml(TODA_WEATHER_URL).catch((error) => {
			console.warn(`[venue-extras] toda weather failed: ${error.message}`);
			return "";
		});
		const waterSurfaceInfo = parseTodaWaterSurfaceInfo(weatherXml);
		const raceExtras = [];

		for (const race of races) {
			raceExtras.push(await fetchTodaVenueExtras({ date, raceNo: race.raceNo, weatherXml }));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;
		return {
			venueCode: String(todaVenue.venueCode ?? "02"),
			venueName: TODA_VENUE_NAME,
			source: TODA_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-toda-data",
			waterSurfaceInfo,
			note: "\u6238\u7530\u516c\u5f0fXML\u306e\u51fa\u8d70\u8868\u3001\u7bc0\u9593\u6210\u7e3e\u3001\u5168\u56fd/\u6238\u7530\u904e\u53bb3\u7bc0\u3001\u30e2\u30fc\u30bf\u30fc3\u7bc0\u5c65\u6b74\u3001\u67a0\u756a\u5225\u904e\u53bb10\u8d70\u3001\u5f97\u70b9\u7387\u65e9\u898b\u8868\u3001\u5c55\u793a\u60c5\u5831\u3001\u8a18\u8005\u5bf8\u8a55\u3001\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf\u3092\u53d6\u5f97\u3002",
			races: raceExtras.map((race) => ({
				...race,
				waterSurfaceInfo,
			})),
		};
	} catch (error) {
		console.warn(`[venue-extras] toda failed: ${error.message}`);
		return {
			venueCode: String(todaVenue.venueCode ?? "02"),
			venueName: TODA_VENUE_NAME,
			source: TODA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `\u6238\u7530\u516c\u5f0f\u30c7\u30fc\u30bf\u306e\u53d6\u5f97\u306b\u5931\u6557\u3057\u307e\u3057\u305f: ${error.message}`,
			races: [],
		};
	}
}

async function fetchFukuokaRaceExtra({ date, raceNo, sharedScoreHtml = "" }) {
	let frameHistoryEvidence;
	const settled = await Promise.allSettled([
		fetchFukuokaHtml(toFukuokaRaceTabUrl({ date, raceNo, type: "syussou" })),
		fetchFukuokaHtml(toFukuokaRaceTabUrl({ date, raceNo, type: "cyokuzen" })),
		fetchFukuokaHtml(toFukuokaRaceTabUrl({ date, raceNo, type: "tenji_info" })),
		fetchFukuokaHtml(toFukuokaRaceTabUrl({ date, raceNo, type: "setsukan" })),
		fetchFukuokaHtml(toFukuokaRaceTabUrl({ date, raceNo, type: "waku10" }), evidence=>{frameHistoryEvidence=evidence;}),
		fetchFukuokaHtml(toFukuokaRaceTabUrl({ date, raceNo, type: "tokuhayami" })),
	]);

	const syussouHtml = settled[0]?.status === "fulfilled" ? settled[0].value : "";
	const beforeHtml = settled[1]?.status === "fulfilled" ? settled[1].value : "";
	const originalHtml = settled[2]?.status === "fulfilled" ? settled[2].value : "";
	const seriesHtml = settled[3]?.status === "fulfilled" ? settled[3].value : "";
	const frame10Html = settled[4]?.status === "fulfilled" ? settled[4].value : "";
	const scoreHtml = settled[5]?.status === "fulfilled" ? settled[5].value : "";

	const fukuokaEntryRows = parseFukuokaEntryRows(syussouHtml);
	const fukuokaBeforeInfo = parseFukuokaBeforeInfo(beforeHtml).map((row) => {
		const entryRow = fukuokaEntryRows.find((entry) => entry.frameNo === row.frameNo);
		return {
			...row,
			motorNo: entryRow?.motorNo ?? "",
			motorSecondRate: entryRow?.motorSecondRate ?? "",
		};
	});
	const startExhibition = parseFukuokaStartExhibition(beforeHtml, fukuokaBeforeInfo);
	const originalExhibition = parseFukuokaOriginalExhibition(originalHtml).map((row) => {
		const entryRow = fukuokaEntryRows.find((entry) => entry.frameNo === row.frameNo);
		return {
			...row,
			motorNo: entryRow?.motorNo ?? "",
		};
	});
	const fukuokaMotorEvaluation = parseFukuokaMotorEvaluation(fukuokaEntryRows, fukuokaBeforeInfo);
	const fukuokaSeriesResults = parseFukuokaSeriesResults(seriesHtml);
	const fukuokaRacerComments = parseFukuokaRacerComments(syussouHtml);
	const fukuokaFramePast10 = attachHistoryEvidence(parseFukuokaFramePast10(frame10Html), frameHistoryEvidence);
	const fukuokaScoreRateGuide = parseFukuokaScoreRateGuide(scoreHtml, fukuokaEntryRows, sharedScoreHtml);
	const fukuokaCourseStats = parseFukuokaCourseStats();
	const fukuokaNationalRecent3 = parseFukuokaNationalRecent3();
	const fukuokaLocalRecent3 = parseFukuokaLocalRecent3();
	const officialBeforeInfo = fukuokaScoreRateGuide.length
		? {
				status: "available",
				source: FUKUOKA_SOURCE,
				scoreQuickLook: fukuokaScoreRateGuide,
			}
		: null;

	const hasAny =
		fukuokaEntryRows.length > 0 ||
		fukuokaBeforeInfo.length > 0 ||
		startExhibition.length > 0 ||
		originalExhibition.length > 0 ||
		fukuokaMotorEvaluation.length > 0 ||
		fukuokaSeriesResults.length > 0 ||
		fukuokaRacerComments.length > 0 ||
		fukuokaFramePast10.length > 0 ||
		fukuokaScoreRateGuide.length > 0;

	console.log(
		`[venue-extras] fukuoka ${raceNo}R: entry ${fukuokaEntryRows.length} / before ${fukuokaBeforeInfo.length} / start ${startExhibition.length} / exhibition ${originalExhibition.length} / motor ${fukuokaMotorEvaluation.length} / series ${fukuokaSeriesResults.length} / comments ${fukuokaRacerComments.length} / frame10 ${fukuokaFramePast10.length} / score ${fukuokaScoreRateGuide.length} / course ${fukuokaCourseStats.length} / national3 ${fukuokaNationalRecent3.length} / local3 ${fukuokaLocalRecent3.length}`,
	);

	if (!hasAny) {
		return {
			raceNo,
			status: "waiting",
			source: FUKUOKA_SOURCE,
			sourceType: "fukuoka-official-race-extra",
			fukuokaEntryRows: [],
			fukuokaBeforeInfo: [],
			startExhibition: [],
			originalExhibition: [],
			fukuokaMotorEvaluation: [],
			fukuokaSeriesResults: [],
			fukuokaRacerComments: [],
			racerComments: [],
			fukuokaFramePast10: [],
			fukuokaScoreRateGuide: [],
			fukuokaCourseStats: [],
			fukuokaNationalRecent3: [],
			fukuokaLocalRecent3: [],
			officialBeforeInfo: null,
		};
	}

	return {
		raceNo,
		status: "available",
		source: FUKUOKA_SOURCE,
		sourceType: "fukuoka-official-race-extra",
		fukuokaEntryRows,
		fukuokaBeforeInfo,
		startExhibition,
		originalExhibition,
		fukuokaMotorEvaluation,
		fukuokaSeriesResults,
		fukuokaRacerComments,
		racerComments: fukuokaRacerComments,
		fukuokaFramePast10,
		fukuokaScoreRateGuide,
		fukuokaCourseStats,
		fukuokaNationalRecent3,
		fukuokaLocalRecent3,
		officialBeforeInfo,
	};
}

async function createFukuokaVenue(feed, date, previousVenue) {
	const fukuokaVenue = findVenue(feed, FUKUOKA_VENUE_NAME);

	if (!fukuokaVenue) {
		console.log("[venue-extras] fukuoka: not held today");
		return null;
	}

	try {
		const races = getRaceList(fukuokaVenue);
		const sharedScoreHtml = await fetchFukuokaHtml(toFukuokaScoreRankingUrl()).catch(() => "");
		const raceExtras = [];
		const historyCollector = createCommonHistoryCollector({date,races,previousVenue});

		for (const race of races) {
			const extra=await fetchFukuokaRaceExtra({ date, raceNo: race.raceNo, sharedScoreHtml });
			const fallback=await historyCollector.collect(race,extra.fukuokaEntryRows);
			for(const [key,rows] of Object.entries(fallback)) if(!extra[key]?.length) extra[key]=rows;
			raceExtras.push(extra);
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;

		return {
			venueCode: String(fukuokaVenue.venueCode ?? "22"),
			venueName: FUKUOKA_VENUE_NAME,
			source: FUKUOKA_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-fukuoka-data",
			note: "福岡公式HPの直前情報・展示・ST・モーター・節間成績・コメント・枠番別10走・得点率早見を取得",
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] fukuoka failed: ${error.message}`);

		return {
			venueCode: String(fukuokaVenue.venueCode ?? "22"),
			venueName: FUKUOKA_VENUE_NAME,
			source: FUKUOKA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `福岡公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

function parseKojimaIdentity($, cell, className = "") {
	const playerName = readCellText($, $(cell).find("a").first());
	const profile = readCellText($, $(cell).find(".small, span").last());
	const registerNo = compactText(String(profile).split("/")[0] ?? "");

	return {
		className: compactText(className),
		registerNo,
		playerName,
		profile,
	};
}

function parseKojimaRankingIdentity($, cell) {
	const playerName = readCellText($, $(cell).find("a").first());
	const registrationNo = readCellText($, $(cell).find(".no").first());
	const className = readCellText($, $(cell).find(".no2").first()).replace(/[()]/g, "");
	return {
		playerName,
		registrationNo,
		className,
	};
}

function parseKojimaEntryRows(html) {
	const $ = load(html);
	const table = $("table.table_yoso").first().get(0) ?? findTableByKeywords($, ["今節成績", "平均ST", "モーター", "ボート"]);

	if (!table) {
		return [];
	}

	const dayLabels = $(table)
		.find("thead tr.sub-head th.col9")
		.toArray()
		.flatMap((cell) => {
			const label = readCellText($, cell);
			return label ? [label, label] : [];
		})
		.slice(0, 12);

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			if (trList.length < 4) {
				return;
			}

			const firstCells = $(trList[0]).children("td,th").toArray();
			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo || firstCells.length < 10) {
				return;
			}

			const className = readCellText($, firstCells[2]);
			const identity = parseKojimaIdentity($, firstCells[1], className);
			const nationalLines = readCleanLines($(firstCells[5]));
			const localLines = readCleanLines($(firstCells[6]));
			const motorLines = readCleanLines($(firstCells[7]));
			const boatLines = readCleanLines($(firstCells[8]));
			const nextRace = readCellText($, firstCells[firstCells.length - 1]);

			rows.push({
				frameNo,
				...identity,
				averageStart: readCellText($, firstCells[4]),
				nationalWinRate: nationalLines[0] ?? "",
				nationalSecondRate: nationalLines[1] ?? "",
				localWinRate: localLines[0] ?? "",
				localSecondRate: localLines[1] ?? "",
				motorNo: motorLines[0] ?? "",
				motorSecondRate: motorLines[1] ?? "",
				boatNo: boatLines[0] ?? "",
				boatSecondRate: boatLines[1] ?? "",
				nextRace,
				dayLabels,
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaSeriesResults(html) {
	const $ = load(html);
	const table = $("table.table_yoso").first().get(0) ?? findTableByKeywords($, ["今節成績", "平均ST", "着"]);

	if (!table) {
		return [];
	}

	const dayLabels = $(table)
		.find("thead tr.sub-head th.col9")
		.toArray()
		.flatMap((cell) => {
			const label = readCellText($, cell);
			return label ? [label, label] : [];
		})
		.slice(0, 12);

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			if (trList.length < 4) {
				return;
			}

			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = $(trList[1]).children("td,th").toArray();
			const thirdCells = $(trList[2]).children("td,th").toArray();
			const fourthCells = $(trList[3]).children("td,th").toArray();
			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo || firstCells.length < 10) {
				return;
			}

			const identity = parseKojimaIdentity($, firstCells[1], readCellText($, firstCells[2]));
			rows.push({
				frameNo,
				...identity,
				averageStart: readCellText($, firstCells[4]),
				raceNumbers: firstCells.slice(10, 22).map((cell) => readCellText($, cell)).slice(0, 12),
				courses: secondCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12),
				startTimings: thirdCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12),
				finishOrders: fourthCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 12),
				dayLabels,
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaRecentResults(html) {
	const $ = load(html);
	const table = $("table.table_yoso2").first().get(0) ?? findTableByKeywords($, ["前節", "2節前", "3節前"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const cells = $(tbody).find("tr").first().children("td,th").toArray();
			if (cells.length < 8) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseKojimaIdentity($, cells[1], readCellText($, cells[2]));
			const history = cells.slice(3).map((cell) => ({
				seriesClass: $(cell).find("dt").first().attr("class") ?? "",
				stadium: readCellText($, $(cell).find("dt").last()),
				dateRange: readCellText($, $(cell).find("dd").first()),
				results: compactText($(cell).clone().find("dl").remove().end().text()),
			}));

			rows.push({
				frameNo,
				...identity,
				history,
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaMotorInfoMap(html) {
	const $ = load(html);
	const table = $("#ta_motor").first().get(0) ?? findTableByKeywords($, ["今節使用者", "前検", "2連率"]);
	const map = new Map();

	if (!table) {
		return map;
	}

	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 10) {
				return;
			}

			const current = parseKojimaRankingIdentity($, cells[2]);
			if (!current.registrationNo) {
				return;
			}

			map.set(current.registrationNo, {
				motorRank: readCellText($, cells[0]),
				motorNo: readCellText($, cells[1]),
				preInspectionTime: readCellText($, cells[3]),
				motorSecondRate: readCellText($, cells[4]).replace(/%$/u, ""),
				finals: readCellText($, cells[5]),
				championships: readCellText($, cells[6]),
				source: KOJIMA_SOURCE,
			});
		});

	return map;
}

function parseKojimaMotorStats(html, motorInfoMap = new Map()) {
	const $ = load(html);
	const table = $("table.table_yoso3").first().get(0) ?? findTableByKeywords($, ["No", "2連対率", "使用選手"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			if (trList.length < 3) {
				return;
			}

			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = $(trList[1]).children("td,th").toArray();
			const thirdCells = $(trList[2]).children("td,th").toArray();
			if (firstCells.length < 9) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseKojimaIdentity($, firstCells[1], readCellText($, firstCells[2]));
			const motorLines = readCleanLines($(firstCells[3]));
			const motorInfo = motorInfoMap.get(identity.registerNo) ?? null;
			const history = firstCells.slice(6, 9).map((cell) => ({
				playerName: readCellText($, $(cell).find("dt").first()),
				className: ($(cell).find("dt").first().attr("class") ?? "").toUpperCase(),
				dateRange: readCellText($, $(cell).find("dd").first()),
				results: compactText($(cell).clone().find("dl").remove().end().text()),
			}));

			rows.push({
				frameNo,
				...identity,
				motorNo: motorLines[0] ?? motorInfo?.motorNo ?? "",
				motorSecondRate: motorLines[1] ?? motorInfo?.motorSecondRate ?? "",
				firstCount: readCellText($, firstCells[4]),
				starts: readCellText($, firstCells[5]),
				secondCount: readCellText($, secondCells[0]),
				finals: readCellText($, secondCells[1]) || motorInfo?.finals || "",
				thirdCount: readCellText($, thirdCells[0]),
				championships: readCellText($, thirdCells[1]) || motorInfo?.championships || "",
				preInspectionTime: motorInfo?.preInspectionTime ?? "",
				motorRank: motorInfo?.motorRank ?? "",
				history,
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaFrameStats(html) {
	const $ = load(html);
	const table = $("table.table_yoso1_2").first().get(0) ?? findTableByKeywords($, ["10走", "枠番別データ", "平均ST"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			if (trList.length < 3) {
				return;
			}

			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = $(trList[1]).children("td,th").toArray();
			const thirdCells = $(trList[2]).children("td,th").toArray();
			if (firstCells.length < 17) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const identity = parseKojimaIdentity($, firstCells[1], readCellText($, firstCells[2]));
			rows.push({
				frameNo,
				...identity,
				courseHistory: firstCells.slice(4, 14).map((cell) => readCellText($, cell)).slice(0, 10),
				startTimingHistory: secondCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 10),
				finishHistory: thirdCells.slice(1).map((cell) => readCellText($, cell)).slice(0, 10),
				frameWinRate: readCellText($, firstCells[14]),
				frameAverageStart: readCellText($, firstCells[15]),
				frameStartOrder: readCellText($, firstCells[16]),
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaScoreRankingRows(html) {
	const $ = load(html);
	const table = $("#ta_yosen").first().get(0) ?? findTableByKeywords($, ["得点率", "選手名", "本日の出走"]);

	if (!table) {
		return [];
	}

	return $(table)
		.find("tbody tr")
		.toArray()
		.map((rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 10) {
				return null;
			}

			const identity = parseKojimaRankingIdentity($, cells[1]);
			if (!identity.registrationNo) {
				return null;
			}

			return {
				scoreRank: readCellText($, cells[0]),
				...identity,
				scoreRate: readCellText($, cells[2]),
				starts: readCellText($, cells[3]),
				score: readCellText($, cells[4]),
				penalty: readCellText($, cells[5]),
				totalScore: readCellText($, cells[6]),
				bestTime: readCellText($, cells[7]),
				todayRaces: $(cells[cells.length - 1])
					.find("a")
					.toArray()
					.map((link) => readCellText($, link)),
			};
		})
		.filter(Boolean);
}

function parseKojimaScoreRateGuide(html, entryRows) {
	const rankingRows = parseKojimaScoreRankingRows(html);
	if (!rankingRows.length || !entryRows.length) {
		return [];
	}

	const rankingByRegistrationNo = new Map(rankingRows.map((row) => [row.registrationNo, row]));

	return entryRows
		.map((row) => {
			const ranking = rankingByRegistrationNo.get(row.registerNo);
			if (!ranking) {
				return null;
			}

			return {
				frameNo: row.frameNo,
				registrationNo: row.registerNo,
				playerName: row.playerName,
				className: row.className || ranking.className,
				averageStart: row.averageStart,
				winRate: row.nationalWinRate,
				secondRate: row.nationalSecondRate,
				localWinRate: row.localWinRate,
				localSecondRate: row.localSecondRate,
				motorNo: row.motorNo,
				motorSecondRate: row.motorSecondRate,
				scoreRate: ranking.scoreRate,
				scoreRank: ranking.scoreRank,
				starts: ranking.starts,
				todayRaces: ranking.todayRaces,
				source: KOJIMA_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaBeforeInfo(html) {
	const $ = load(html);
	const table = $("#tenji02").first().get(0) ?? findTableByKeywords($, ["直前情報", "展示タイム", "部品交換"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody")
		.slice(1)
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			if (trList.length < 3) {
				return;
			}

			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = $(trList[1]).children("td,th").toArray();
			const thirdCells = $(trList[2]).children("td,th").toArray();
			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo || firstCells.length < 6) {
				return;
			}

			const identity = parseKojimaIdentity($, firstCells[1], readCellText($, firstCells[2]));
			rows.push({
				frameNo,
				...identity,
				exhibitionTime: readCellText($, firstCells[3]),
				weight: readCellText($, firstCells[4]),
				adjustment: readCellText($, secondCells[0]),
				tilt: readCellText($, firstCells[5]),
				partsExchange: readCellText($, thirdCells[0]),
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaStartExhibition(html, beforeInfoRows = []) {
	const $ = load(html);
	const table = $("#tenji01").first().get(0) ?? findTableByKeywords($, ["スタート展示", "コース", "スタート順"]);
	const slipTable = $("#tenji01_2").first();

	if (!table) {
		return [];
	}

	const beforeMap = new Map(beforeInfoRows.map((row) => [row.frameNo, row]));
	const slipMap = new Map(
		slipTable
			.find("dl")
			.toArray()
			.map((entry) => {
				const boatClass = $(entry).find("dd").attr("class") ?? "";
				const match = boatClass.match(/boat([1-6])/u);
				const frameNo = parseFrameNo(match?.[1] ?? "");
				if (!frameNo) {
					return null;
				}
				return [
					frameNo,
					{
						exhibitionStartTiming: readCellText($, $(entry).find("dt").first()),
						startType: readCellText($, $(entry).find(".sd").first()),
					},
				];
			})
			.filter(Boolean),
	);

	const rows = [];
	$(table)
		.find("tbody")
		.slice(1)
		.each((_, tbody) => {
			const cells = $(tbody).find("tr").first().children("td,th").toArray();
			if (cells.length < 4) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, cells[1]));
			if (!frameNo) {
				return;
			}

			const beforeRow = beforeMap.get(frameNo) ?? null;
			const slip = slipMap.get(frameNo) ?? null;
			rows.push({
				frameNo,
				playerName: beforeRow?.playerName ?? "",
				course: readCellText($, cells[0]),
				averageStart: readCellText($, cells[2]),
				startOrder: readCellText($, cells[3]),
				exhibitionStartTiming: slip?.exhibitionStartTiming ?? "",
				startType: slip?.startType ?? "",
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaOriginalExhibition(html, beforeInfoRows = []) {
	const $ = load(html);
	const table = $("#tenji04").first().get(0) ?? findTableByKeywords($, ["オリジナル展示データ", "一周", "まわり足", "直線"]);

	if (!table) {
		return [];
	}

	const beforeMap = new Map(beforeInfoRows.map((row) => [row.frameNo, row]));
	const rows = [];
	$(table)
		.find("tbody")
		.slice(1)
		.each((_, tbody) => {
			const trList = $(tbody).find("tr").toArray();
			if (trList.length < 2) {
				return;
			}

			const firstCells = $(trList[0]).children("td,th").toArray();
			const secondCells = $(trList[1]).children("td,th").toArray();
			if (firstCells.length < 7) {
				return;
			}

			const frameNo = parseFrameNo(readCellText($, firstCells[0]));
			if (!frameNo) {
				return;
			}

			const beforeRow = beforeMap.get(frameNo) ?? null;
			rows.push({
				frameNo,
				playerName: beforeRow?.playerName ?? "",
				weight: readCellText($, firstCells[1]),
				adjustment: readCellText($, secondCells[0]),
				tilt: readCellText($, firstCells[2]),
				exhibitionTime: readCellText($, firstCells[3]),
				lapTime: readCellText($, firstCells[4]),
				turnTime: readCellText($, firstCells[5]),
				straightTime: readCellText($, firstCells[6]),
				source: KOJIMA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKojimaCourseStats(html, raceNo) {
	const $ = load(html);
	const scope = $(`#cour_${toKojimaRaceNo(raceNo)}`).first();
	const table = scope.find("table#sin_ta").first();

	if (!scope.length || !table.length) {
		return [];
	}

	const rows = [];
	table.children("tbody").each((_, tbody) => {
		const rawRows = $(tbody).find("tr").toArray();
		const trList = rawRows.length > 1 && readCellText($, $(rawRows[0]).children("td,th").first()) === "枠" ? rawRows.slice(1) : rawRows;
		if (!trList.length) {
			return;
		}

		const firstCells = $(trList[0]).children("td,th").toArray();
		if (firstCells.length < 11) {
			return;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			return;
		}

		const identity = parseKojimaIdentity($, firstCells[1], "");
		const courseRows = trList
			.map((rowElement, rowIndex) => {
				const cells = $(rowElement).children("td,th").toArray();
				const offset = rowIndex === 0 ? 2 : 0;
				if (cells.length < offset + 9) {
					return null;
				}

				return {
					course: readCellText($, cells[offset]),
					entryRate: readCellText($, cells[offset + 1]),
					averageStart: readCellText($, cells[offset + 2]),
					firstRate: readCellText($, cells[offset + 3]),
					secondRate: readCellText($, cells[offset + 4]),
					thirdRate: readCellText($, cells[offset + 5]),
					fourthRate: readCellText($, cells[offset + 6]),
					fifthRate: readCellText($, cells[offset + 7]),
					sixthRate: readCellText($, cells[offset + 8]),
				};
			})
			.filter(Boolean);

		rows.push({
			frameNo,
			...identity,
			courseRows,
			source: KOJIMA_SOURCE,
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

async function fetchKojimaRaceExtra({ raceNo, sharedScoreHtml = "", sharedCourseHtml = "", sharedMotorHtml = "" }) {
	const settled = await Promise.allSettled([
		fetchKojimaHtml(toKojimaRaceTabUrl({ raceNo, type: "syusso08" })),
		fetchKojimaHtml(toKojimaRaceTabUrl({ raceNo, type: "syusso02" })),
		fetchKojimaHtml(toKojimaRaceTabUrl({ raceNo, type: "syusso05" })),
		fetchKojimaHtml(toKojimaRaceTabUrl({ raceNo, type: "syusso06" })),
		fetchKojimaHtml(toKojimaRaceTabUrl({ raceNo, type: "yoso05", mobile: true })),
	]);

	const seriesHtml = settled[0]?.status === "fulfilled" ? settled[0].value : "";
	const recentHtml = settled[1]?.status === "fulfilled" ? settled[1].value : "";
	const motorHtml = settled[2]?.status === "fulfilled" ? settled[2].value : "";
	const frameHtml = settled[3]?.status === "fulfilled" ? settled[3].value : "";
	const beforeHtml = settled[4]?.status === "fulfilled" ? settled[4].value : "";

	const kojimaEntryRows = parseKojimaEntryRows(seriesHtml);
	const sharedMotorMap = parseKojimaMotorInfoMap(sharedMotorHtml);
	const kojimaSeriesResults = parseKojimaSeriesResults(seriesHtml);
	const kojimaRecentResults = parseKojimaRecentResults(recentHtml);
	const kojimaMotorStats = parseKojimaMotorStats(motorHtml, sharedMotorMap);
	const kojimaFrameStats = parseKojimaFrameStats(frameHtml);
	const kojimaScoreRateGuide = parseKojimaScoreRateGuide(sharedScoreHtml, kojimaEntryRows);
	const kojimaBeforeInfo = parseKojimaBeforeInfo(beforeHtml).map((row) => {
		const entryRow = kojimaEntryRows.find((entry) => entry.frameNo === row.frameNo);
		const motorRow = kojimaMotorStats.find((entry) => entry.frameNo === row.frameNo);
		return {
			...row,
			motorNo: entryRow?.motorNo ?? motorRow?.motorNo ?? "",
			motorSecondRate: entryRow?.motorSecondRate ?? motorRow?.motorSecondRate ?? "",
			preInspectionTime: motorRow?.preInspectionTime ?? "",
		};
	});
	const startExhibition = parseKojimaStartExhibition(beforeHtml, kojimaBeforeInfo).map((row) => {
		const beforeRow = kojimaBeforeInfo.find((entry) => entry.frameNo === row.frameNo);
		return {
			...row,
			motorNo: beforeRow?.motorNo ?? "",
		};
	});
	const originalExhibition = parseKojimaOriginalExhibition(beforeHtml, kojimaBeforeInfo).map((row) => {
		const beforeRow = kojimaBeforeInfo.find((entry) => entry.frameNo === row.frameNo);
		return {
			...row,
			motorNo: beforeRow?.motorNo ?? "",
		};
	});
	const kojimaCourseStats = parseKojimaCourseStats(sharedCourseHtml, raceNo);
	const kojimaRacerComments = [];
	const officialBeforeInfo = kojimaScoreRateGuide.length
		? {
				status: "available",
				source: KOJIMA_SOURCE,
				scoreQuickLook: kojimaScoreRateGuide,
			}
		: null;

	const hasAny =
		kojimaSeriesResults.length > 0 ||
		kojimaRecentResults.length > 0 ||
		kojimaMotorStats.length > 0 ||
		kojimaFrameStats.length > 0 ||
		kojimaScoreRateGuide.length > 0 ||
		kojimaBeforeInfo.length > 0 ||
		startExhibition.length > 0 ||
		originalExhibition.length > 0 ||
		kojimaCourseStats.length > 0;

	console.log(
		`[venue-extras] kojima ${raceNo}R: series ${kojimaSeriesResults.length} / recent ${kojimaRecentResults.length} / motor ${kojimaMotorStats.length} / frame ${kojimaFrameStats.length} / score ${kojimaScoreRateGuide.length} / before ${kojimaBeforeInfo.length} / start ${startExhibition.length} / exhibition ${originalExhibition.length} / comments ${kojimaRacerComments.length} / course ${kojimaCourseStats.length}`,
	);

	if (!hasAny) {
		return {
			raceNo,
			status: "waiting",
			source: KOJIMA_SOURCE,
			sourceType: "kojima-official-race-extra",
			kojimaSeriesResults: [],
			kojimaRecentResults: [],
			kojimaMotorStats: [],
			kojimaFrameStats: [],
			kojimaScoreRateGuide: [],
			kojimaBeforeInfo: [],
			startExhibition: [],
			originalExhibition: [],
			kojimaRacerComments: [],
			racerComments: [],
			kojimaCourseStats: [],
			officialBeforeInfo: null,
		};
	}

	return {
		raceNo,
		status: "available",
		source: KOJIMA_SOURCE,
		sourceType: "kojima-official-race-extra",
		kojimaSeriesResults,
		kojimaRecentResults,
		kojimaMotorStats,
		kojimaFrameStats,
		kojimaScoreRateGuide,
		kojimaBeforeInfo,
		startExhibition,
		originalExhibition,
		kojimaRacerComments,
		racerComments: kojimaRacerComments,
		kojimaCourseStats,
		officialBeforeInfo,
	};
}

async function createKojimaVenue(feed, date) {
	const kojimaVenue = findVenue(feed, KOJIMA_VENUE_NAME);

	if (!kojimaVenue) {
		console.log("[venue-extras] kojima: not held today");
		return null;
	}

	try {
		const races = getRaceList(kojimaVenue);
		const [sharedScoreHtml, sharedCourseHtml, sharedMotorHtml] = await Promise.all([
			fetchKojimaHtml(toKojimaScoreRankingUrl()).catch(() => ""),
			fetchKojimaHtml(toKojimaCourseUrl()).catch(() => ""),
			fetchKojimaHtml(toKojimaMotorInfoUrl()).catch(() => ""),
		]);
		const raceExtras = [];

		for (const race of races) {
			raceExtras.push(
				await fetchKojimaRaceExtra({
					raceNo: race.raceNo,
					sharedScoreHtml,
					sharedCourseHtml,
					sharedMotorHtml,
				}),
			);
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;

		return {
			venueCode: String(kojimaVenue.venueCode ?? "16"),
			venueName: KOJIMA_VENUE_NAME,
			source: KOJIMA_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-kojima-data",
			note: "児島公式HPの今節成績・近況成績・モーター成績・枠番別成績・得点ランキング・直前情報・スタート展示・オリジナル展示・進入コース別成績を取得",
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] kojima failed: ${error.message}`);

		return {
			venueCode: String(kojimaVenue.venueCode ?? "16"),
			venueName: KOJIMA_VENUE_NAME,
			source: KOJIMA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `児島公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

async function createWakamatsuVenue(feed, date) {
	const wakamatsuVenue = findVenue(feed, WAKAMATSU_VENUE_NAME);

	if (!wakamatsuVenue) {
		console.log("[venue-extras] wakamatsu: not held today");
		return null;
	}

	try {
		const races = getRaceList(wakamatsuVenue);
		const [tideHtml, waterSurfaceHtml] = await Promise.all([
			fetchHtml(WAKAMATSU_TIDE_URL).catch(() => ""),
			fetchHtml(WAKAMATSU_WATER_SURFACE_URL).catch(() => ""),
		]);
		const tideInfo = tideHtml ? parseWakamatsuTideInfo(tideHtml, date) : null;
		const waterSurfaceInfo = waterSurfaceHtml ? parseWakamatsuWaterSurfaceInfo(waterSurfaceHtml) : null;
		const raceExtras = [];

		for (const race of races) {
			raceExtras.push(await fetchWakamatsuRaceExtra({ date, raceNo: race.raceNo }));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;
		console.log(
			`[venue-extras] wakamatsu: ${availableRaceCount}/${raceExtras.length} races${tideInfo ? " + tide" : ""}${waterSurfaceInfo ? " + water surface" : ""}`,
		);

		return {
			venueCode: String(wakamatsuVenue.venueCode ?? "20"),
			venueName: WAKAMATSU_VENUE_NAME,
			source: WAKAMATSU_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-wakamatsu-data",
			note: "若松公式HPの出走表・直前情報・展示情報・近況成績・モーター履歴を取得",
			tideInfo,
			waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] wakamatsu failed: ${error.message}`);

		return {
			venueCode: String(wakamatsuVenue.venueCode ?? "20"),
			venueName: WAKAMATSU_VENUE_NAME,
			source: WAKAMATSU_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `若松公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

function createBiwakoSourceStatus(commonData, raceData) {
	return {
		entry: "available",
		beforeInfo: raceData.beforeInfoRows.length ? "available" : "pending",
		startExhibition: raceData.startExhibition.length ? "available" : "pending",
		originalExhibition: raceData.originalExhibition.length ? "available" : "pending",
		frameLast10: raceData.biwakoFramePast10.length ? "available" : "pending",
		score: raceData.biwakoScoreRateGuide.length || raceData.scoreQuickLook.length ? "available" : "pending",
		motor: raceData.motorSummary.length ? "available" : "pending",
		boat: raceData.motorSummary.some((row) => row.boatNo) ? "available" : "pending",
		racerCourseStats: raceData.racerCourseStats.length ? "available" : "pending",
		currentSeriesStats: commonData.currentSeriesCourseStats.length || commonData.currentSeriesWinningMethods.length ? "available" : "pending",
		waterSurface: commonData.waterSurfaceInfo ? "available" : "pending",
		resultList: commonData.resultList.length ? "available" : "pending",
	};
}

function createBiwakoWarnings(sourceStatus, settledMap) {
	const warnings = [];

	for (const [label, result] of Object.entries(settledMap)) {
		if (result?.status === "rejected") {
			warnings.push(`${label}: ${result.reason?.message ?? "fetch failed"}`);
		}
	}

	for (const [label, status] of Object.entries(sourceStatus)) {
		if (status === "pending") {
			warnings.push(`${label}: not published or not parsed yet`);
		}
	}

	return warnings;
}

async function fetchBiwakoRaceExtra({ date, race, commonData }) {
	const raceNo = Number(race?.raceNo);
	const originalUrl = toBiwakoRaceInfoUrl({ date, raceNo, kind: 2 });
	const beforeInfoUrl = toBiwakoRaceInfoUrl({ date, raceNo, kind: 0 });
	const startUrl = toBiwakoRaceInfoUrl({ date, raceNo, kind: 1 });
	const seriesUrl = toBiwakoYosouTabUrl({ date, raceNo, type: "setsukan" });
	const frame10Url = toBiwakoYosouTabUrl({ date, raceNo, type: "waku10" });
	const scoreUrl = toBiwakoYosouTabUrl({ date, raceNo, type: "tokuhayami" });
	const settled = await Promise.allSettled([
		fetchHtml(originalUrl),
		fetchHtml(beforeInfoUrl),
		fetchHtml(startUrl),
		fetchHtml(seriesUrl),
		fetchHtml(frame10Url),
		fetchHtml(scoreUrl),
	]);
	const originalHtml = settled[0]?.status === "fulfilled" ? settled[0].value : "";
	const beforeInfoHtml = settled[1]?.status === "fulfilled" ? settled[1].value : "";
	const startHtml = settled[2]?.status === "fulfilled" ? settled[2].value : "";
	const seriesHtml = settled[3]?.status === "fulfilled" ? settled[3].value : "";
	const frame10Html = settled[4]?.status === "fulfilled" ? settled[4].value : "";
	const scoreHtml = settled[5]?.status === "fulfilled" ? settled[5].value : "";
	const partsExchangeMap = parseBiwakoPartsExchangeMap(beforeInfoHtml);
	const beforeInfoRows = parseBiwakoBeforeInfo(beforeInfoHtml);
	const originalExhibition = parseBiwakoOriginalExhibition(originalHtml).map((row) => ({
		...row,
		partsExchange: partsExchangeMap.get(row.frameNo) ?? "",
	}));
	const startExhibition = parseBiwakoStartExhibition(startHtml);
	const biwakoSeriesResults = parseBiwakoSeriesResults(seriesHtml);
	const biwakoFramePast10 = parseBiwakoFramePast10(frame10Html);
	const biwakoScoreRateGuide = parseBiwakoScoreRateGuide(scoreHtml);
	const scoreQuickLook = biwakoScoreRateGuide.length
		? biwakoScoreRateGuide
		: createBiwakoRaceScoreRows(race, commonData.scoreRanking, commonData.timerankRows);
	const motorSummary = createBiwakoMotorSummary(race, commonData.timerankRows, commonData.motorRanking, commonData.boatData);
	const racerCourseStats = createBiwakoRaceCourseStats(race, commonData.racerCourseStats);
	const sourceStatus = createBiwakoSourceStatus(commonData, {
		beforeInfoRows,
		startExhibition,
		originalExhibition,
		biwakoFramePast10,
		biwakoScoreRateGuide,
		scoreQuickLook,
		motorSummary,
		racerCourseStats,
	});
	const warnings = createBiwakoWarnings(sourceStatus, {
		original: settled[0],
		beforeInfo: settled[1],
		startExhibition: settled[2],
		series: settled[3],
		frameLast10: settled[4],
		scoreQuickLook: settled[5],
	});
	const officialBeforeInfo = beforeInfoRows.length || startExhibition.length || scoreQuickLook.length
		? {
				status: "available",
				source: BIWAKO_SOURCE,
				exhibitionRows: beforeInfoRows,
				startExhibition,
				scoreQuickLook,
			}
		: null;

	console.log(
		`[venue-extras] biwako ${raceNo}R: before ${beforeInfoRows.length} / exhibition ${originalExhibition.length} / start ${startExhibition.length} / frame10 ${biwakoFramePast10.length} / series ${biwakoSeriesResults.length} / score ${scoreQuickLook.length} / motor ${motorSummary.length} / course ${racerCourseStats.length}`,
	);

	if (!beforeInfoRows.length && !originalExhibition.length && !startExhibition.length && !biwakoFramePast10.length && !biwakoSeriesResults.length && !scoreQuickLook.length && !motorSummary.length && !racerCourseStats.length) {
		return {
			raceNo,
			status: "waiting",
			source: BIWAKO_SOURCE,
			sourceType: "official-venue-yosou-tabs",
			sourceStatus,
			warnings,
			officialBeforeInfo,
			startExhibition: [],
			originalExhibition: [],
			motorSummary: [],
			biwakoRacerCourseStats: [],
			biwakoSeriesResults: [],
			biwakoFramePast10: [],
			biwakoScoreRateGuide: [],
			biwakoScoreRanking: [],
		};
	}

	return {
		raceNo,
		status: "available",
		source: BIWAKO_SOURCE,
		sourceType: "official-venue-yosou-tabs",
		sourceStatus,
		warnings,
		officialBeforeInfo,
		startExhibition,
		originalExhibition,
		motorSummary,
		biwakoRacerCourseStats: racerCourseStats,
		biwakoSeriesResults,
		biwakoFramePast10,
		biwakoScoreRateGuide,
		biwakoScoreRanking: scoreQuickLook,
	};
}

async function createBiwakoVenue(feed, date) {
	const biwakoVenue = findVenue(feed, BIWAKO_VENUE_NAME);

	if (!biwakoVenue) {
		console.log("[venue-extras] biwako: not held today");
		return null;
	}

	try {
		const races = getRaceList(biwakoVenue);
		const raceExtras = [];
		const commonSettled = await Promise.allSettled([
			fetchHtml(BIWAKO_DATAFILE_URL),
			fetchHtml(BIWAKO_RESULT_LIST_URL),
			fetchHtml(BIWAKO_SCORE_RANK_URL),
			fetchHtml(BIWAKO_WATER_SURFACE_URL),
			fetchHtml(BIWAKO_TIMERANK_URL),
			fetchHtml(BIWAKO_MOTOR_RANK_URL),
			fetchHtml(BIWAKO_COURSE_URL),
			fetchHtml(BIWAKO_CURRENT_SERIES_URL),
			fetchHtml(BIWAKO_BOAT_DATA_URL),
		]);
		const commonHtml = commonSettled.map((result) => result.status === "fulfilled" ? result.value : "");
		const commonData = {
			resultList: parseBiwakoResultList(commonHtml[1]),
			scoreRanking: parseBiwakoScoreRanking(commonHtml[2]),
			waterSurfaceInfo: parseBiwakoWaterSurface(commonHtml[3]),
			timerankRows: parseBiwakoTimerank(commonHtml[4]),
			motorRanking: parseBiwakoMotorRanking(commonHtml[5]),
			racerCourseStats: parseBiwakoRacerCourseStats(commonHtml[6]),
			currentSeriesCourseStats: parseBiwakoCurrentSeriesCourseStats(commonHtml[7]),
			currentSeriesWinningMethods: parseBiwakoCurrentSeriesWinningMethods(commonHtml[7]),
			boatData: parseBiwakoBoatData(commonHtml[8]),
		};

		for (const race of races) {
			raceExtras.push(await fetchBiwakoRaceExtra({ date, race, commonData }));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;
		const venueSourceStatus = {
			resultList: commonData.resultList.length ? "available" : "pending",
			scoreRanking: commonData.scoreRanking.length ? "available" : "pending",
			waterSurface: commonData.waterSurfaceInfo ? "available" : "pending",
			timerank: commonData.timerankRows.length ? "available" : "pending",
			motorRanking: commonData.motorRanking.length ? "available" : "pending",
			racerCourseStats: commonData.racerCourseStats.length ? "available" : "pending",
			currentSeriesStats: commonData.currentSeriesCourseStats.length || commonData.currentSeriesWinningMethods.length ? "available" : "pending",
			boatData: commonData.boatData.length ? "available" : "pending",
		};
		const venueWarnings = createBiwakoWarnings(venueSourceStatus, {
			seriesIndex: commonSettled[0],
			resultList: commonSettled[1],
			scoreRanking: commonSettled[2],
			waterSurface: commonSettled[3],
			timerank: commonSettled[4],
			motorRanking: commonSettled[5],
			racerCourseStats: commonSettled[6],
			currentSeriesStats: commonSettled[7],
			boatData: commonSettled[8],
		});

		return {
			venueCode: String(biwakoVenue.venueCode ?? "11"),
			venueName: BIWAKO_VENUE_NAME,
			source: BIWAKO_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-biwako-data",
			note: "びわこ公式HPの直前情報・スタート展示・オリジナル展示・枠番別過去10走・節間成績・得点率・モーター/ボート・進入コース・水面特性を取得",
			sourceStatus: venueSourceStatus,
			warnings: venueWarnings,
			waterSurfaceInfo: commonData.waterSurfaceInfo,
			biwakoResultList: commonData.resultList,
			biwakoScoreRanking: commonData.scoreRanking.slice(0, 60),
			biwakoCurrentSeriesCourseStats: commonData.currentSeriesCourseStats,
			biwakoCurrentSeriesWinningMethods: commonData.currentSeriesWinningMethods,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] biwako failed: ${error.message}`);

		return {
			venueCode: String(biwakoVenue.venueCode ?? "11"),
			venueName: BIWAKO_VENUE_NAME,
			source: BIWAKO_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `びわこ公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

function normalizeFocusText(value) {
	return compactText(value)
		.replace(/[－―ー]/g, "-")
		.replace(/[＝]/g, "=")
		.replace(/\s+/g, " ");
}

function parseFocusLine(line) {
	const normalized = normalizeFocusText(line)
		.replace(/^（?本命）?/, "")
		.replace(/^（?押さえ）?/, "")
		.trim();

	if (!/[1-6]/.test(normalized)) {
		return "";
	}

	return normalized;
}

/**
 * 大村
 */
function findOmuraExhibitionTable($) {
	return $("table")
		.toArray()
		.find((table) => {
			const text = compactText($(table).text());

			return (
				text.includes("展示") &&
				text.includes("一周") &&
				text.includes("回り足") &&
				text.includes("直線") &&
				text.includes("展示評価")
			);
		});
}

function parseOmuraOriginalExhibition(html) {
	const $ = load(html);
	const table = findOmuraExhibitionTable($);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			const values = cells.map((cell) => readCellText($, cell)).filter(Boolean);

			if (values.length < 9) {
				return;
			}

			const frameNo = parseFrameNo(values[0]);

			if (!frameNo) {
				return;
			}

			const playerName = values[1] ?? "";
			const startTiming = values[2] ?? "";
			const exhibitionTime = values[3] ?? "";
			const oneLapTime = values[4] ?? "";
			const turnTime = values[5] ?? "";
			const straightTime = values[6] ?? "";
			const tilt = values[7] ?? "";
			const startDisplay = values[8] ?? "";
			const exhibitionEvaluation = values[9] ?? "";

			if (!oneLapTime && !turnTime && !straightTime && !exhibitionEvaluation) {
				return;
			}

			rows.push({
				frameNo,
				playerName,
				startTiming: isValidTimingValue(startTiming) ? startTiming : "",
				exhibitionTime,
				oneLapTime,
				turnTime,
				straightTime,
				tilt,
				startDisplay,
				exhibitionEvaluation,
				memo: "大村公式HP 直前予想から取得",
				source: OMURA_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function normalizePlayerNameKey(value) {
	return compactText(value).replace(/\s+/g, "");
}

function parseOmuraProfileCell($, cell) {
	const registerNo = compactText($(cell).find(".y_toban").text());
	const playerName = compactText($(cell).find(".y_playername").text());
	const branch = compactText($(cell).find(".y_from").text()).replace(/[()]/g, "");
	const classAndMeta = compactText($(cell).find(".y_class").text());
	const [className = "", age = "", weight = ""] = classAndMeta.split("/").map((value) => compactText(value));

	return {
		registerNo,
		playerName,
		branch,
		className,
		age,
		weight,
		profile: [branch, age, weight].filter(Boolean).join("/"),
	};
}

function parseOmuraRateCell($, cell) {
	const values = readCellSegments($, cell);
	return {
		primary: values[0] ?? "",
		secondary: values[1] ?? "",
	};
}

function parseOmuraEntryTable(html) {
	const $ = load(html);
	const table = $("#new_player_table_wrap").first();
	if (!table.length) {
		return [];
	}

	const tableRows = table.find("tr").toArray();
	const rows = [];

	for (let index = 2; index < tableRows.length; index += 4) {
		const row1 = tableRows[index];
		const row2 = tableRows[index + 1];
		const row3 = tableRows[index + 2];
		const row4 = tableRows[index + 3];

		if (!row1 || !row2 || !row3 || !row4) {
			continue;
		}

		const row1Cells = $(row1).children("td,th").toArray();
		const row2Cells = $(row2).children("td,th").toArray();
		const row3Cells = $(row3).children("td,th").toArray();
		const row4Cells = $(row4).children("td,th").toArray();
		const boatCell = row1Cells[1];
		const profileCell = row1Cells[3];

		if (!boatCell || !profileCell) {
			continue;
		}

		const frameNo = parseEmbeddedFrameNo(readCellText($, boatCell));
		if (!frameNo) {
			continue;
		}

		const identity = parseOmuraProfileCell($, profileCell);
		if (!identity.playerName) {
			continue;
		}

		const national = parseOmuraRateCell($, row1Cells[7]);
		const motor = parseOmuraRateCell($, row1Cells[8]);
		const local = parseOmuraRateCell($, row3Cells[4]);
		const boat = parseOmuraRateCell($, row3Cells[5]);
		const accidentRate = readCellText($, row1Cells[row1Cells.length - 2]);
		const earlyGuide = readCellText($, row1Cells[row1Cells.length - 1]);

		rows.push({
			frameNo,
			className: identity.className,
			registerNo: identity.registerNo,
			playerName: identity.playerName,
			profile: identity.profile,
			branch: identity.branch,
			age: identity.age,
			weight: identity.weight,
			f: readCellText($, row1Cells[4]),
			l: readCellText($, row3Cells[1]),
			averageStart: readCellText($, row1Cells[row1Cells.length - 3]),
			accidentRate,
			earlyGuide,
			dashEvaluation: readCellText($, row1Cells[6]),
			stretchEvaluation: readCellText($, row2Cells[1]),
			turnEvaluation: readCellText($, row3Cells[3]),
			motorEvaluation: readCellText($, row4Cells[1]),
			nationalWinRate: national.primary,
			nationalSecondRate: national.secondary,
			localWinRate: local.primary,
			localSecondRate: local.secondary,
			motorNo: motor.primary,
			motorSecondRate: motor.secondary,
			boatNo: boat.primary,
			boatSecondRate: boat.secondary,
			source: OMURA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseOmuraNationalFrameStats(html) {
	const $ = load(html);
	const table = $("#tblcomment").first();
	if (!table.length) {
		return [];
	}

	const rows = [];
	const tableRows = table.find("tr").toArray();

	for (let index = 2; index < tableRows.length; index += 3) {
		const row1 = tableRows[index];
		const row2 = tableRows[index + 1];
		if (!row1 || !row2) {
			continue;
		}

		const row1Cells = $(row1).children("td,th").toArray();
		const row2Cells = $(row2).children("td,th").toArray();
		const frameNo = parseFrameNo(readCellText($, row1Cells[0]));
		const playerName = readCellText($, row1Cells[1]);
		if (!frameNo || !playerName) {
			continue;
		}

		const progressValues = $(row1Cells[2])
			.find("span.is-progress1, span.is-progress2, span.is-progress3, span.is-progress4")
			.toArray()
			.map((node) => compactText($(node).text()));

		rows.push({
			frameNo,
			playerName,
			firstRate: progressValues[0] ?? "",
			secondRate: progressValues[1] ?? "",
			thirdRate: progressValues[2] ?? "",
			otherRate: progressValues[3] ?? "",
			frameTrifectaRate: readCellText($, row2Cells[0]),
			frameAverageStart: readCellText($, row2Cells[1]),
			frameAverageStartRank: readCellText($, row2Cells[2]),
			source: OMURA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseOmuraFrameLast10(html) {
	const $ = load(html);
	const table = $("#result10").first();
	if (!table.length) {
		return [];
	}

	const rows = [];
	const tableRows = table.find("tr").toArray();

	for (let index = 1; index < tableRows.length; index += 3) {
		const courseRow = tableRows[index];
		const finishRow = tableRows[index + 1];
		const startRow = tableRows[index + 2];
		if (!courseRow || !finishRow || !startRow) {
			continue;
		}

		const courseCells = $(courseRow).children("td,th").toArray();
		const finishCells = $(finishRow).children("td,th").toArray();
		const startCells = $(startRow).children("td,th").toArray();
		const frameNo = parseFrameNo(readCellText($, courseCells[0]));
		const playerName = readCellText($, courseCells[1]);
		if (!frameNo || !playerName) {
			continue;
		}

		rows.push({
			frameNo,
			playerName,
			courseHistory: courseCells.slice(3, 13).map((cell) => readCellText($, cell)),
			finishHistory: finishCells.slice(1, 11).map((cell) => readCellText($, cell)),
			startTimingHistory: startCells.slice(1, 11).map((cell) => readCellText($, cell)),
			frameWinRate: readCellText($, courseCells[13]),
			frameAverageStart: readCellText($, courseCells[14]),
			source: OMURA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function getPreviousDateKey(date) {
	const current = new Date(`${String(date ?? "")}T00:00:00+09:00`);
	if (Number.isNaN(current.getTime())) {
		return "";
	}

	current.setUTCDate(current.getUTCDate() - 1);
	return `${current.getUTCFullYear()}${String(current.getUTCMonth() + 1).padStart(2, "0")}${String(current.getUTCDate()).padStart(2, "0")}`;
}

function parseOmuraPreviousDayResults(html, date) {
	const $ = load(html);
	const table = $("#new_player_table_wrap").first();
	if (!table.length) {
		return [];
	}

	const previousDateKey = getPreviousDateKey(date);
	if (!previousDateKey) {
		return [];
	}

	const result = [];
	const tableRows = table.find("tr").toArray();

	for (let index = 2; index < tableRows.length; index += 4) {
		const row1 = tableRows[index];
		const row2 = tableRows[index + 1];
		const row3 = tableRows[index + 2];
		const row4 = tableRows[index + 3];
		if (!row1 || !row2 || !row3 || !row4) {
			continue;
		}

		const row1Cells = $(row1).children("td,th").toArray();
		const row2Cells = $(row2).children("td,th").toArray();
		const row3Cells = $(row3).children("td,th").toArray();
		const row4Cells = $(row4).children("td,th").toArray();

		const frameNo = parseEmbeddedFrameNo(readCellText($, row1Cells[1]));
		const identity = parseOmuraProfileCell($, row1Cells[3]);
		if (!frameNo || !identity.playerName) {
			continue;
		}

		const raceNoCells = row1Cells.slice(10, -3);
		const courseCells = row2Cells.slice(3);
		const startCells = row3Cells.slice(7);
		const finishCells = row4Cells.slice(3);
		const items = [];

		for (let cellIndex = 0; cellIndex < finishCells.length; cellIndex += 1) {
			const finishCell = finishCells[cellIndex];
			const link = $(finishCell).find("a").attr("href") || "";
			if (!link.includes(`day=${previousDateKey}`)) {
				continue;
			}

			const linkedRaceMatch = link.match(/race=(\d+)/);
			items.push({
				date: previousDateKey,
				raceNo: linkedRaceMatch?.[1] ?? readCellText($, raceNoCells[cellIndex]),
				course: readCellText($, courseCells[cellIndex]),
				startTiming: readCellText($, startCells[cellIndex]),
				finishOrder: readCellText($, finishCell),
			});
		}

		result.push({
			frameNo,
			className: identity.className,
			registerNo: identity.registerNo,
			playerName: identity.playerName,
			date: previousDateKey,
			items,
			source: OMURA_SOURCE,
		});
	}

	return result.sort((left, right) => left.frameNo - right.frameNo);
}

function parseOmuraExhibitionInfo(spHtml, chokuzenHtml, startHtml) {
	const rowsByFrame = new Map();

	const ensureRow = (frameNo) => {
		const existing = rowsByFrame.get(frameNo);
		if (existing) {
			return existing;
		}

		const created = {
			frameNo,
			course: "",
			playerName: "",
			startTiming: "",
			exhibitionTime: "",
			oneLapTime: "",
			turnTime: "",
			straightTime: "",
			tilt: "",
			partsExchange: "",
			startType: "",
			evaluation: "",
			source: OMURA_SOURCE,
		};

		rowsByFrame.set(frameNo, created);
		return created;
	};

	if (startHtml) {
		const $ = load(startHtml);
		$("#tblstart tr")
			.slice(1)
			.each((_, row) => {
				const cells = $(row).children("td,th").toArray();
				const frameNo = parseFrameNo(readCellText($, cells[0]));
				if (!frameNo) {
					return;
				}

				const exhibition = ensureRow(frameNo);
				exhibition.playerName = exhibition.playerName || compactText(readCellText($, cells[1]));
				exhibition.course = compactText(readCellText($, cells[2]));
				exhibition.startTiming = compactText(readCellText($, cells[3]));
			});
	}

	if (chokuzenHtml) {
		const $ = load(chokuzenHtml);
		const tableRows = $("#tblchokuzen tr").toArray();

		for (let index = 1; index < tableRows.length; index += 2) {
			const detailRow = tableRows[index];
			const partsRow = tableRows[index + 1];
			if (!detailRow) {
				continue;
			}

			const detailCells = $(detailRow).children("td,th").toArray();
			const frameNo = parseFrameNo(readCellText($, detailCells[0]));
			if (!frameNo) {
				continue;
			}

			const exhibition = ensureRow(frameNo);
			exhibition.playerName = exhibition.playerName || compactText(readCellText($, detailCells[1]));
			exhibition.exhibitionTime = exhibition.exhibitionTime || compactText(readCellText($, detailCells[4]));
			exhibition.tilt = compactText(readCellText($, detailCells[5]));
			exhibition.partsExchange = partsRow ? compactText($(partsRow).text()) : exhibition.partsExchange;
		}
	}

	if (spHtml) {
		const $ = load(spHtml);
		$("table.data.chokuzen")
			.first()
			.find("tr")
			.slice(1)
			.each((_, row) => {
				const cells = $(row).children("td,th").toArray();
				const frameNo = parseFrameNo(readCellText($, cells[0]));
				if (!frameNo) {
					return;
				}

				const exhibition = ensureRow(frameNo);
				exhibition.playerName = exhibition.playerName || compactText(readCellText($, cells[1]));
				exhibition.startTiming = exhibition.startTiming || compactText(readCellText($, cells[2]));
				exhibition.exhibitionTime = compactText(readCellText($, cells[3]));
				exhibition.oneLapTime = compactText(readCellText($, cells[4]));
				exhibition.turnTime = compactText(readCellText($, cells[5]));
				exhibition.straightTime = compactText(readCellText($, cells[6]));
				exhibition.tilt = exhibition.tilt || compactText(readCellText($, cells[7]));
				exhibition.startType = compactText(readCellText($, cells[8]));
				exhibition.evaluation = compactText(readCellText($, cells[9]));
			});
	}

	return Array.from(rowsByFrame.values())
		.filter((row) => row.frameNo && (row.playerName || row.course || row.startTiming || row.exhibitionTime || row.oneLapTime || row.turnTime || row.straightTime || row.tilt || row.partsExchange || row.startType || row.evaluation))
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseOmuraRacerCommentsMotor(html, entryRows) {
	const $ = load(html);
	const table = $("#tblcomment").first();
	if (!table.length || !entryRows.length) {
		return [];
	}

	const frameByName = new Map(entryRows.map((row) => [normalizePlayerNameKey(row.playerName), row.frameNo]));
	const rows = [];

	table.find("tr").slice(1).each((_, row) => {
		const cells = $(row).children("td,th").toArray();
		if (cells.length < 4) {
			return;
		}

		const playerName = compactText($(cells[0]).text());
		const frameNo = frameByName.get(normalizePlayerNameKey(playerName));
		if (!frameNo) {
			return;
		}

		const commentCell = $(cells[1]).clone();
		commentCell.find("br").replaceWith("\n");
		const comment = compactText(commentCell.text());
		const motorCell = $(cells[2]);

		rows.push({
			frameNo,
			playerName,
			comment,
			motorEvaluation: compactText(motorCell.find(".motorpoint").text()),
			motorNo: compactText(motorCell.find("a").text()).replace(/号機$/, ""),
			pastCommentUrl: $(cells[3]).find("a").attr("href") || "",
			source: OMURA_SOURCE,
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function buildOmuraOfficialBeforeInfo({ omuraExhibitionInfo, omuraEntryTable }) {
	const scoreQuickLook = omuraEntryTable.map((row) => ({
		frameNo: row.frameNo,
		registrationNo: row.registrationNo,
		playerName: row.playerName,
		className: row.className,
		averageStart: row.averageStart,
		winRate: row.nationalWinRate,
		secondRate: row.nationalSecondRate,
		localWinRate: row.localWinRate,
		localSecondRate: row.localSecondRate,
		motorNo: row.motorNo,
		motorSecondRate: row.motorSecondRate,
		boatNo: row.boatNo,
		boatSecondRate: row.boatSecondRate,
		source: OMURA_SOURCE,
		sourceUrl: "https://omurakyotei.jp/yosou/syussou.php",
		sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u51fa\u8d70\u8868",
	}));
	const exhibitionRows = omuraExhibitionInfo.map((row) => ({
		frameNo: row.frameNo,
		playerName: row.playerName,
		exhibitionTime: row.exhibitionTime,
		tilt: row.tilt,
		course: row.course,
		startTiming: row.startTiming,
		partsExchange: row.partsExchange,
		memo: [row.startType, row.evaluation].filter(Boolean).join(" / "),
		source: OMURA_SOURCE,
		sourceUrl: "https://omurakyotei.jp/yosou/chokuzen.php",
		sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u76f4\u524d\u60c5\u5831",
	}));
	const startExhibition = exhibitionRows
		.map((row) => {
			const course = readRaceFrameNo(row.course);
			const frameNo = readRaceFrameNo(row.frameNo);
			if (!course || !frameNo || !row.startTiming) {
				return null;
			}
			return {
				course,
				frameNo,
				startTiming: row.startTiming,
				currentAverageStart: scoreQuickLook.find((entry) => entry.frameNo === frameNo)?.averageStart ?? "",
				source: OMURA_SOURCE,
				sourceUrl: "https://omurakyotei.jp/yosou/start.php",
				sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u30b9\u30bf\u30fc\u30c8\u5c55\u793a",
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.course - right.course);
	const officialBeforeInfo = {
		status: exhibitionRows.length || scoreQuickLook.length ? "available" : "waiting",
		source: OMURA_SOURCE,
		sourceUrl: "https://omurakyotei.jp/yosou/",
		sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u76f4\u524d\u30c7\u30fc\u30bf",
		scoreQuickLook,
	};

	if (exhibitionRows.length) {
		officialBeforeInfo.exhibitionRows = exhibitionRows;
		officialBeforeInfo.startExhibition = startExhibition;
	}

	return { officialBeforeInfo, startExhibition };
}

function buildOmuraMotorSummaryRows(omuraEntryTable, omuraRacerCommentsMotor) {
	const commentByFrame = new Map(omuraRacerCommentsMotor.map((row) => [row.frameNo, row]));
	return omuraEntryTable
		.map((entry) => {
			const comment = commentByFrame.get(entry.frameNo);
			return {
				frameNo: entry.frameNo,
				registrationNo: entry.registrationNo,
				racerName: entry.playerName,
				playerName: entry.playerName,
				motorNo: comment?.motorNo || entry.motorNo,
				motorSecondRate: entry.motorSecondRate,
				boatNo: entry.boatNo,
				boatSecondRate: entry.boatSecondRate,
				evaluation: comment?.motorEvaluation ?? "",
				motorEvaluation: comment?.motorEvaluation ?? "",
				comment: comment?.comment ?? "",
				source: OMURA_SOURCE,
				sourceUrl: "https://omurakyotei.jp/yosou/comment.php",
				sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u30b3\u30e1\u30f3\u30c8\u30fb\u30e2\u30fc\u30bf\u30fc",
			};
		})
		.filter((row) => row.motorNo || row.motorSecondRate || row.boatNo || row.boatSecondRate || row.comment || row.evaluation);
}

function createOmuraRaceSourceStatus({ omuraEntryTable, omuraExhibitionInfo, originalExhibition, omuraNationalFrameStats, omuraFrameLast10, omuraPreviousDayResults, omuraRacerCommentsMotor, motorSummary, officialBeforeInfo, startExhibition }) {
	return {
		entryTable: omuraEntryTable.length ? "available" : "pending",
		officialBeforeInfo: officialBeforeInfo.status === "available" ? "available" : "pending",
		startExhibition: startExhibition.length ? "available" : "pending",
		originalExhibition: originalExhibition.length ? "available" : "pending",
		motorSummary: motorSummary.length ? "available" : "pending",
		lapTime: omuraExhibitionInfo.some((row) => row.oneLapTime) ? "available" : "pending",
		turnTime: omuraExhibitionInfo.some((row) => row.turnTime) ? "available" : "pending",
		straightTime: omuraExhibitionInfo.some((row) => row.straightTime) ? "available" : "pending",
		displayScore: omuraExhibitionInfo.some((row) => row.evaluation) ? "available" : "pending",
		racerComments: omuraRacerCommentsMotor.length ? "available" : "pending",
		omuraMotorEvaluations: motorSummary.some((row) => row.evaluation || row.motorEvaluation) ? "available" : "pending",
		preRacePrediction: "pending",
		livePreRacePrediction: "pending",
		scoreQuickLook: officialBeforeInfo.scoreQuickLook?.length ? "available" : "pending",
		previousRaceAndParts: omuraExhibitionInfo.some((row) => row.previousRaceNo || row.partsExchange) ? "available" : "pending",
		omuraExhibitionInfo: omuraExhibitionInfo.length ? "available" : "pending",
		omuraNationalFrameStats: omuraNationalFrameStats.length ? "available" : "pending",
		omuraFrameLast10: omuraFrameLast10.length ? "available" : "pending",
		omuraPreviousDayResults: omuraPreviousDayResults.some((row) => row.items.length > 0) ? "available" : "pending",
		omuraRacerCommentsMotor: omuraRacerCommentsMotor.length ? "available" : "pending",
	};
}

async function fetchOmuraRaceExtra({ date, raceNo }) {
	const day = toOmuraDay(date);
	const race = toOmuraRaceNo(raceNo);
	const topUrl = `https://omurakyotei.jp/yosou/sp/?day=${day}&race=${race}`;
	const entryUrl = `https://omurakyotei.jp/yosou/syussou.php?day=${day}&race=${race}`;
	const commentUrl = `https://omurakyotei.jp/yosou/comment.php?day=${day}&race=${race}`;
	const startUrl = `https://omurakyotei.jp/yosou/start.php?day=${day}&race=${race}`;
	const chokuzenUrl = `https://omurakyotei.jp/yosou/chokuzen.php?day=${day}&race=${race}`;

	try {
		const [topHtml, entryHtml, commentHtml, startHtml, chokuzenHtml] = await Promise.all([
			fetchHtml(topUrl),
			fetchHtml(entryUrl),
			fetchHtml(commentUrl),
			fetchHtml(startUrl),
			fetchHtml(chokuzenUrl),
		]);

		const originalExhibition = parseOmuraOriginalExhibition(topHtml);
		const omuraExhibitionInfo = parseOmuraExhibitionInfo(topHtml, chokuzenHtml, startHtml);
		const omuraEntryTable = parseOmuraEntryTable(entryHtml);
		const omuraNationalFrameStats = parseOmuraNationalFrameStats(entryHtml);
		const omuraFrameLast10 = parseOmuraFrameLast10(entryHtml);
		const omuraPreviousDayResults = parseOmuraPreviousDayResults(entryHtml, date);
		const omuraRacerCommentsMotor = parseOmuraRacerCommentsMotor(commentHtml, omuraEntryTable);
		const { officialBeforeInfo, startExhibition } = buildOmuraOfficialBeforeInfo({ omuraExhibitionInfo, omuraEntryTable });
		const motorSummary = buildOmuraMotorSummaryRows(omuraEntryTable, omuraRacerCommentsMotor);
		const previousRaceAndParts = omuraExhibitionInfo.map((row) => ({
			frameNo: row.frameNo,
			playerName: row.playerName,
			previousRaceNo: row.previousRaceNo ?? "",
			previousRaceCourse: row.previousRaceCourse ?? "",
			previousRaceStartTiming: row.previousRaceStartTiming ?? "",
			previousRaceFinishOrder: row.previousRaceFinishOrder ?? "",
			partsExchange: row.partsExchange ?? "",
			source: OMURA_SOURCE,
			sourceUrl: chokuzenUrl,
			sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u76f4\u524d\u90e8\u54c1\u4ea4\u63db",
		})).filter((row) => row.previousRaceNo || row.partsExchange);
		const lapTime = omuraExhibitionInfo.filter((row) => row.oneLapTime).map((row) => ({ frameNo: row.frameNo, playerName: row.playerName, oneLapTime: row.oneLapTime, source: OMURA_SOURCE, sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u4e00\u5468\u30bf\u30a4\u30e0" }));
		const turnTime = omuraExhibitionInfo.filter((row) => row.turnTime).map((row) => ({ frameNo: row.frameNo, playerName: row.playerName, turnTime: row.turnTime, source: OMURA_SOURCE, sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u307e\u308f\u308a\u8db3" }));
		const straightTime = omuraExhibitionInfo.filter((row) => row.straightTime).map((row) => ({ frameNo: row.frameNo, playerName: row.playerName, straightTime: row.straightTime, source: OMURA_SOURCE, sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u76f4\u7dda" }));
		const displayScore = omuraExhibitionInfo.filter((row) => row.evaluation).map((row) => ({ frameNo: row.frameNo, playerName: row.playerName, displayScore: row.evaluation, source: OMURA_SOURCE, sourceLabel: "\u5927\u6751\u516c\u5f0f\u30fb\u5c55\u793a\u8a55\u4fa1" }));
		const sourceStatus = createOmuraRaceSourceStatus({
			omuraEntryTable,
			omuraExhibitionInfo,
			originalExhibition,
			omuraNationalFrameStats,
			omuraFrameLast10,
			omuraPreviousDayResults,
			omuraRacerCommentsMotor,
			motorSummary,
			officialBeforeInfo,
			startExhibition,
		});
		const hasAnyData = Boolean(
			originalExhibition.length ||
			omuraExhibitionInfo.length ||
			omuraEntryTable.length ||
			omuraNationalFrameStats.length ||
			omuraFrameLast10.length ||
			omuraPreviousDayResults.some((row) => row.items.length > 0) ||
			omuraRacerCommentsMotor.length,
		);

		console.log(
			`[venue-extras] omura ${raceNo}R: entry ${omuraEntryTable.length}, prevday ${omuraPreviousDayResults.filter((row) => row.items.length > 0).length}, national ${omuraNationalFrameStats.length}, last10 ${omuraFrameLast10.length}, comments ${omuraRacerCommentsMotor.length}, exhibition ${omuraExhibitionInfo.length}`,
		);

		return {
			raceNo,
			status: hasAnyData ? "available" : "waiting",
			source: OMURA_SOURCE,
			sourceType: "official-venue-beforeinfo",
			officialBeforeInfo,
			startExhibition,
			originalExhibition,
			lapTime,
			turnTime,
			straightTime,
			displayScore,
			motorSummary,
			racerComments: omuraRacerCommentsMotor,
			omuraMotorEvaluations: motorSummary.filter((row) => row.evaluation || row.motorEvaluation),
			preRacePrediction: null,
			livePreRacePrediction: null,
			scoreQuickLook: officialBeforeInfo.scoreQuickLook,
			previousRaceAndParts,
			omuraExhibitionInfo,
			omuraEntryTable,
			omuraPreviousDayResults,
			omuraNationalFrameStats,
			omuraFrameLast10,
			omuraRacerCommentsMotor,
			sourceStatus,
			warnings: [],
		};
	} catch (error) {
		console.warn(`[venue-extras] omura ${raceNo}R failed: ${error.message}`);
		return {
			raceNo,
			status: "fetch-failed",
			source: OMURA_SOURCE,
			sourceType: "official-venue-beforeinfo",
			originalExhibition: [],
			omuraExhibitionInfo: [],
			omuraEntryTable: [],
			omuraPreviousDayResults: [],
			omuraNationalFrameStats: [],
			omuraFrameLast10: [],
			omuraRacerCommentsMotor: [],
			motorSummary: [],
			startExhibition: [],
			sourceStatus: {
				entryTable: "pending",
				officialBeforeInfo: "pending",
				startExhibition: "pending",
				originalExhibition: "pending",
				motorSummary: "pending",
			},
			note: error.message,
		};
	}
}

async function createOmuraVenue(feed, date) {
	const omuraVenue = findVenue(feed, OMURA_VENUE_NAME);

	if (!omuraVenue) {
		console.log("[venue-extras] omura: not held today");
		return null;
	}

	const races = getRaceList(omuraVenue);
	const raceExtras = [];
	const probes = await fetchVenueOfficialSiteProbes([
		["top", "https://omurakyotei.jp/"],
		["yosou", "https://omurakyotei.jp/yosou/"],
		["yosouSp", "https://omurakyotei.jp/yosou/sp/"],
	]);

	for (const race of races) {
		const raceExtra = await fetchOmuraRaceExtra({
			date,
			raceNo: race.raceNo,
		});

		raceExtras.push(raceExtra);

		await sleep(REQUEST_INTERVAL_MS);
	}

	const hasAnyOmuraData = raceExtras.some((raceExtra) =>
		Array.isArray(raceExtra?.omuraExhibitionInfo) && raceExtra.omuraExhibitionInfo.length > 0 ||
		Array.isArray(raceExtra?.omuraEntryTable) && raceExtra.omuraEntryTable.length > 0 ||
		Array.isArray(raceExtra?.omuraNationalFrameStats) && raceExtra.omuraNationalFrameStats.length > 0 ||
		Array.isArray(raceExtra?.omuraFrameLast10) && raceExtra.omuraFrameLast10.length > 0 ||
		Array.isArray(raceExtra?.omuraRacerCommentsMotor) && raceExtra.omuraRacerCommentsMotor.length > 0 ||
		Array.isArray(raceExtra?.originalExhibition) && raceExtra.originalExhibition.length > 0
	);
	const sourceStatus = createVenueSourceStatusFromProbes(probes, {
		entryTable: raceExtras.some((raceExtra) => Array.isArray(raceExtra.omuraEntryTable) && raceExtra.omuraEntryTable.length > 0) ? "available" : "pending",
		officialBeforeInfo: raceExtras.some((raceExtra) => raceExtra.sourceStatus?.officialBeforeInfo === "available") ? "available" : "pending",
		startExhibition: raceExtras.some((raceExtra) => Array.isArray(raceExtra.startExhibition) && raceExtra.startExhibition.length > 0) ? "available" : "pending",
		originalExhibition: raceExtras.some((raceExtra) => Array.isArray(raceExtra.originalExhibition) && raceExtra.originalExhibition.length > 0) ? "available" : "pending",
		motorSummary: raceExtras.some((raceExtra) => Array.isArray(raceExtra.motorSummary) && raceExtra.motorSummary.length > 0) ? "available" : "pending",
		scoreRanking: "pending",
		omuraCurrentSeriesBest10: "pending",
		tideTable: "pending",
		motorRanking: "pending",
		motorData: "pending",
		omuraMotorReviews: "pending",
		motorLedger: "pending",
		motorPerformanceInspection: "pending",
		omuraRaceBiasByRace: "pending",
		racerShortReviews: "pending",
		dailyFocusBets: "pending",
		engineReportCards: "pending",
		reporterTips: "pending",
		pitReports: "pending",
		resultList: "pending",
	});
	const baseVenue = {
		venueCode: String(omuraVenue.venueCode ?? "24"),
		venueName: OMURA_VENUE_NAME,
		source: OMURA_SOURCE,
		sourceUrl: "https://omurakyotei.jp/",
		officialSiteProbes: probes,
		sourceStatus,
		warnings: createVenueWarningsFromProbes(probes),
		races: raceExtras,
	};

	if (!hasAnyOmuraData) {
		console.log("[venue-extras] omura: held today, but no beforeinfo rows are available yet");
		return {
			...baseVenue,
			isAvailable: false,
			status: "waiting-beforeinfo",
			note: "\u5927\u6751\u516c\u5f0fHP\u306e\u76f4\u524d\u30fb\u4e88\u60f3\u30c7\u30fc\u30bf\u306f\u672a\u516c\u958b\u3067\u3059\u3002",
		};
	}

	return {
		...baseVenue,
		isAvailable: true,
		status: "available",
		note: "\u5927\u6751\u516c\u5f0fHP\u306e\u51fa\u8d70\u8868\u30fb\u76f4\u524d\u60c5\u5831\u30fb\u30b3\u30e1\u30f3\u30c8\u30fb\u30e2\u30fc\u30bf\u30fc\u8a55\u4fa1\u3092\u4e88\u6e2c\u6750\u6599\u5411\u3051\u306b\u6b63\u898f\u5316",
	};
}

/**
 * 唐津
 */
function findKaratsuExhibitionTable($) {
	return $("table")
		.toArray()
		.find((table) => {
			const text = compactText($(table).text());

			return (
				text.includes("展示情報") ||
				(
					text.includes("体重") &&
					text.includes("チルト") &&
					text.includes("一周") &&
					text.includes("まわり足") &&
					text.includes("直線") &&
					text.includes("展示評価")
				)
			);
		});
}

function parseKaratsuOriginalExhibition(html) {
	const $ = load(html);
	const table = findKaratsuExhibitionTable($);

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			const values = cells.map((cell) => readCellText($, cell)).filter(Boolean);

			if (values.length < 8) {
				return;
			}

			const frameNo = parseFrameNo(values[0]);

			if (!frameNo) {
				return;
			}

			const weight = values[1] ?? "";
			const tilt = values[2] ?? "";
			const exhibitionTime = values[3] ?? "";
			const oneLapTime = values[4] ?? "";
			const turnTime = values[5] ?? "";
			const straightTime = values[6] ?? "";
			const exhibitionEvaluation = values[7] ?? "";

			if (!oneLapTime && !turnTime && !straightTime && !exhibitionEvaluation) {
				return;
			}

			rows.push({
				frameNo,
				weight,
				tilt,
				exhibitionTime,
				oneLapTime,
				turnTime,
				straightTime,
				exhibitionEvaluation,
				memo: "唐津公式HP 直前情報・予想から取得",
				source: KARATSU_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function findKaratsuRacerCommentStartIndex(lines) {
	for (let index = 0; index < lines.length; index += 1) {
		const current = compactText(lines[index]);
		const next = compactText(lines[index + 1]);
		const combinedHeading = `${current}${next}`;

		const looksLikeCommentHeading =
			current.includes("選手コメント") ||
			combinedHeading.includes("選手コメント") ||
			(current === "選手" && next === "コメント");

		if (!looksLikeCommentHeading) {
			continue;
		}

		const nearbyLines = lines.slice(index, index + 24).map((line) => compactText(line)).join(" ");

		if (
			nearbyLines.includes("前日") &&
			nearbyLines.includes("直前") &&
			nearbyLines.includes("履歴")
		) {
			return index;
		}
	}

	return -1;
}

function isKaratsuCommentCandidate(value) {
	const text = compactText(value);

	if (!text) {
		return false;
	}

	if (text.includes("選手コメント")) {
		return false;
	}

	if (text.includes("コメント履歴")) {
		return false;
	}

	if (text.includes("履歴")) {
		return false;
	}

	if (text.includes("前日") || text.includes("直前")) {
		return false;
	}

	if (text.includes("Image")) {
		return false;
	}

	if (text.includes("レース情報") || text.includes("データファイル")) {
		return false;
	}

	if (text.includes("Copyright")) {
		return false;
	}

	if (/^\d{4}\/\d{2}\/\d{2}$/.test(text)) {
		return false;
	}

	if (/^\d{4}$/.test(text)) {
		return false;
	}

	if (/^[1-6]$/.test(text)) {
		return false;
	}

	return text.length >= 6;
}

function parseKaratsuRacerComments(html) {
	const $ = load(html);
	const lines = readCleanLines($("body"));
	const startIndex = findKaratsuRacerCommentStartIndex(lines);

	if (startIndex < 0) {
		return [];
	}

	const endIndex = lines.findIndex((line, index) => {
		if (index <= startIndex) {
			return false;
		}

		return (
			line.includes("レース情報") ||
			line.includes("データファイル") ||
			line.includes("Copyright") ||
			line === "TOP"
		);
	});

	const scopedLines = lines.slice(startIndex + 1, endIndex > startIndex ? endIndex : undefined);
	const comments = [];
	const seenFrames = new Set();

	for (let index = 0; index < scopedLines.length; index += 1) {
		const frameNo = parseFrameNo(scopedLines[index]);

		if (!frameNo || seenFrames.has(frameNo)) {
			continue;
		}

		for (let lookAhead = index + 1; lookAhead < Math.min(index + 14, scopedLines.length); lookAhead += 1) {
			const candidate = compactText(scopedLines[lookAhead]);

			if (parseFrameNo(candidate)) {
				break;
			}

			if (candidate.includes("コメント履歴")) {
				break;
			}

			if (!isKaratsuCommentCandidate(candidate)) {
				continue;
			}

			comments.push({
				frameNo,
				comment: candidate,
				source: KARATSU_SOURCE,
			});

			seenFrames.add(frameNo);
			break;
		}
	}

	return comments.sort((left, right) => left.frameNo - right.frameNo);
}

function normalizeKaratsuMotorGrade(value) {
	const text = compactText(value).replace(/[Ａ-Ｄ]/g, (char) =>
		String.fromCharCode(char.charCodeAt(0) - 0xfee0),
	);

	const match = text.match(/[A-D]/i);
	return match ? match[0].toUpperCase() : text;
}

function isKaratsuMotorNoLine(value) {
	return /^\d{1,3}$/.test(compactText(value));
}

function isKaratsuMotorResultLine(value) {
	const text = compactText(value).replace(/[－ー―]/g, "-");

	if (!text || text === "-") {
		return false;
	}

	return /^[0-9転落ＦＬ妨失欠不エ\-]+$/.test(text);
}

function isKaratsuMotorGradeLine(value) {
	return /^[A-DＡ-Ｄ]$/.test(compactText(value));
}

function isKaratsuMotorCommentLine(value) {
	const text = compactText(value);

	if (!text) {
		return false;
	}

	if (
		text.includes("モーター総括") ||
		text.includes("総括コメント") ||
		text.includes("節間成績") ||
		text.includes("素性") ||
		text.includes("使用選手") ||
		text.includes("表の見方") ||
		text.includes("2節前") ||
		text.includes("3節前") ||
		text.includes("前節")
	) {
		return false;
	}

	if (/^[1-6]$/.test(text)) {
		return false;
	}

	if (isKaratsuMotorNoLine(text) || isKaratsuMotorGradeLine(text) || isKaratsuMotorResultLine(text)) {
		return false;
	}

	return text.length >= 6;
}

function parseKaratsuMotorSummaryFromTable(html) {
	const $ = load(html);
	const table = $("table")
		.toArray()
		.find((tableElement) => {
			const text = compactText($(tableElement).text());

			return (
				text.includes("総括コメント") &&
				text.includes("素性") &&
				text.includes("節間成績")
			);
		});

	if (!table) {
		return [];
	}

	const rows = [];

	$(table)
		.find("tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			const values = cells.map((cell) => readCellText($, cell)).filter(Boolean);

			if (values.length < 5) {
				return;
			}

			const frameNo = parseFrameNo(values[0]);

			if (!frameNo) {
				return;
			}

			const motorNo = values[1] ?? "";
			const previousUser = values[2] ?? "";
			const recentResults = values[3] ?? "";
			const motorGrade = normalizeKaratsuMotorGrade(values[4] ?? "");
			const comment = compactText(values.slice(5).join(" "));

			if (!motorNo && !comment) {
				return;
			}

			rows.push({
				frameNo,
				motorNo,
				previousUser,
				recentResults,
				motorGrade,
				comment,
				source: KARATSU_SOURCE,
			});
		});

	return rows
		.filter((row) => row.frameNo >= 1 && row.frameNo <= 6)
		.slice(0, 6)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKaratsuMotorSummaryFromLines(html) {
	const $ = load(html);
	const lines = readCleanLines($("body")).map((line) => compactText(line));
	const startIndex = lines.findIndex((line) => line.includes("モーター総括"));

	if (startIndex < 0) {
		return [];
	}

	const headerEndIndex = lines.findIndex((line, index) => {
		if (index <= startIndex) {
			return false;
		}

		return line.includes("総括コメント");
	});

	const dataStartIndex = headerEndIndex > startIndex ? headerEndIndex + 1 : startIndex + 1;

	const endIndex = lines.findIndex((line, index) => {
		if (index <= dataStartIndex) {
			return false;
		}

		return (
			line === "2節前" ||
			line === "前節" ||
			line === "3節前" ||
			line.includes("表の見方") ||
			line.includes("レース情報") ||
			line.includes("データファイル")
		);
	});

	const scopedLines = lines
		.slice(dataStartIndex, endIndex > dataStartIndex ? endIndex : undefined)
		.map((line) => compactText(line))
		.filter(Boolean);

	const rows = [];
	const seenFrames = new Set();

	for (let index = 0; index < scopedLines.length - 5; index += 1) {
		const frameNo = parseFrameNo(scopedLines[index]);

		if (!frameNo || seenFrames.has(frameNo)) {
			continue;
		}

		const motorNo = compactText(scopedLines[index + 1]);
		const previousUser = compactText(scopedLines[index + 2]);
		const recentResults = compactText(scopedLines[index + 3]);
		const motorGrade = normalizeKaratsuMotorGrade(scopedLines[index + 4]);
		const comment = compactText(scopedLines[index + 5]);

		if (
			!isKaratsuMotorNoLine(motorNo) ||
			!previousUser ||
			!isKaratsuMotorResultLine(recentResults) ||
			!isKaratsuMotorGradeLine(motorGrade) ||
			!isKaratsuMotorCommentLine(comment)
		) {
			continue;
		}

		rows.push({
			frameNo,
			motorNo,
			previousUser,
			recentResults,
			motorGrade,
			comment,
			source: KARATSU_SOURCE,
		});

		seenFrames.add(frameNo);
		index += 5;
	}

	return rows
		.filter((row) => row.frameNo >= 1 && row.frameNo <= 6)
		.slice(0, 6)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKaratsuMotorSummary(html) {
	const lineRows = parseKaratsuMotorSummaryFromLines(html);

	if (lineRows.length > 0) {
		return lineRows;
	}

	return parseKaratsuMotorSummaryFromTable(html);
}

function isKaratsuAbilityNumber(value) {
	const text = compactText(value);

	if (text === "-") {
		return true;
	}

	return /^-?\d+(\.\d+)?$/.test(text);
}

function isKaratsuStartPowerValue(value) {
	const text = compactText(value);

	if (text === "-" || text === "—") {
		return true;
	}

	return /^\.?\d{1,2}$/.test(text) || /^\d\.\d{1,2}$/.test(text);
}

function parseKaratsuAbilityIndex(html) {
	const $ = load(html);
	const lines = readCleanLines($("body")).map((line) => compactText(line));

	const startIndex = lines.findIndex((line, index) => {
		if (line !== "能力指数") {
			return false;
		}

		const nearbyLines = lines.slice(index, index + 12).join(" ");

		return (
			nearbyLines.includes("能力値") &&
			nearbyLines.includes("枠番相性") &&
			nearbyLines.includes("スタート力")
		);
	});

	if (startIndex < 0) {
		return [];
	}

	const headerEndIndex = lines.findIndex((line, index) => {
		if (index <= startIndex) {
			return false;
		}

		return line.includes("スタート力");
	});

	if (headerEndIndex < 0) {
		return [];
	}

	const dataStartIndex = headerEndIndex + 1;

	const endIndex = lines.findIndex((line, index) => {
		if (index <= dataStartIndex) {
			return false;
		}

		return (
			line.includes("表の見方") ||
			line.includes("レース情報") ||
			line.includes("データファイル") ||
			line.includes("オッズ") ||
			line.includes("結果") ||
			line.includes("Copyright")
		);
	});

	const scopedLines = lines
		.slice(dataStartIndex, endIndex > dataStartIndex ? endIndex : undefined)
		.map((line) => compactText(line))
		.filter(Boolean);

	const rows = [];
	const seenFrames = new Set();

	for (let index = 0; index < scopedLines.length - 3; index += 1) {
		const frameNo = parseFrameNo(scopedLines[index]);

		if (!frameNo || seenFrames.has(frameNo)) {
			continue;
		}

		const abilityValue = compactText(scopedLines[index + 1]);
		const frameCompatibility = compactText(scopedLines[index + 2]);
		const startPower = compactText(scopedLines[index + 3]);

		if (
			!isKaratsuAbilityNumber(abilityValue) ||
			!isKaratsuAbilityNumber(frameCompatibility) ||
			!isKaratsuStartPowerValue(startPower)
		) {
			continue;
		}

		rows.push({
			frameNo,
			abilityValue,
			frameCompatibility,
			startPower,
			source: KARATSU_SOURCE,
		});

		seenFrames.add(frameNo);
		index += 3;
	}

	return rows
		.filter((row) => row.frameNo >= 1 && row.frameNo <= 6)
		.slice(0, 6)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function findKaratsuStartExhibitionTable($) {
	return $("table")
		.toArray()
		.find((tableElement) => {
			const text = compactText($(tableElement).text());

			return (
				text.includes("スタート展示") &&
				text.includes("今節平均ST") &&
				text.includes("スタート順") &&
				text.includes("コース")
			);
		});
}

function isKaratsuStartTimingValue(value) {
	const text = compactText(value);

	return /^F?\.\d{2}$/.test(text);
}

function isKaratsuStartOrderValue(value) {
	const text = compactText(value);

	return /^-+$/.test(text) || /^\d+(\.\d+)?$/.test(text);
}

function parseKaratsuStartExhibition(html) {
	const $ = load(html);
	const lines = readCleanLines($("body")).map((line) => compactText(line));

	const startIndex = lines.findIndex((line, index) => {
		if (line !== "スタート展示") {
			return false;
		}

		const nearbyLines = lines.slice(index, index + 12).map((item) => compactText(item));

		return (
			nearbyLines.some((item) => item.includes("コ｜ス") || item.includes("コース")) &&
			nearbyLines.some((item) => item.includes("今節平均ST")) &&
			nearbyLines.some((item) => item.includes("スタート順"))
		);
	});

	if (startIndex < 0) {
		return [];
	}

	const headerEndIndex = lines.findIndex((line, index) => {
		if (index <= startIndex) {
			return false;
		}

		return line.includes("スタート順");
	});

	if (headerEndIndex < 0) {
		return [];
	}

	const dataStartIndex = headerEndIndex + 1;

	const endIndex = lines.findIndex((line, index) => {
		if (index <= dataStartIndex) {
			return false;
		}

		return (
			line.includes("S…スロースタート") ||
			line.includes("水面気象状況") ||
			line.includes("展示情報") ||
			line.includes("選手コメント") ||
			line.includes("からつ専属解説者")
		);
	});

	const scopedLines = lines
		.slice(dataStartIndex, endIndex > dataStartIndex ? endIndex : undefined)
		.map((line) => compactText(line))
		.filter(Boolean);

	const rows = [];
	const seenCourses = new Set();

	for (let index = 0; index < scopedLines.length - 5; index += 1) {
		const course = parseFrameNo(scopedLines[index]);
		const frameNo = parseFrameNo(scopedLines[index + 1]);

		if (!course || !frameNo || seenCourses.has(course)) {
			continue;
		}

		const currentAverageStart = compactText(scopedLines[index + 2]);
		const style = compactText(scopedLines[index + 3]);
		const startTiming = compactText(scopedLines[index + 4]);
		const startOrder = compactText(scopedLines[index + 5]);

		if (style !== "S" && style !== "D") {
			continue;
		}

		if (!isKaratsuStartTimingValue(startTiming)) {
			continue;
		}

		rows.push({
			course,
			frameNo,
			currentAverageStart,
			style,
			startTiming,
			startOrder,
			source: KARATSU_SOURCE,
		});

		seenCourses.add(course);
		index += 5;
	}

	return rows
		.filter((row) => row.course >= 1 && row.course <= 6 && row.frameNo >= 1 && row.frameNo <= 6)
		.slice(0, 6)
		.sort((left, right) => left.course - right.course);
}

function parseKaratsuVenuePrediction(html) {
	const $ = load(html);
	const lines = readCleanLines($("body"));
	const startIndex = lines.findIndex((line) => line.includes("からつ専属解説者の直前予想"));

	if (startIndex < 0) {
		return null;
	}

	const endIndex = lines.findIndex((line, index) => index > startIndex && (
		line.includes("AI予想") ||
		line.includes("水面気象状況") ||
		line.includes("前走成績")
	));

	const scopedLines = lines.slice(startIndex + 1, endIndex > startIndex ? endIndex : startIndex + 20);
	const confidenceLineIndex = scopedLines.findIndex((line) => line.includes("自信度"));
	const focusLines = scopedLines
		.filter((line) => line.includes("本命") || line.includes("押さえ"))
		.map(parseFocusLine)
		.filter(Boolean);

	let confidence = "";

	if (confidenceLineIndex >= 0) {
		const sameLineMatch = scopedLines[confidenceLineIndex].match(/(\d+%)/);
		const nextLineMatch = scopedLines[confidenceLineIndex + 1]?.match(/(\d+%)/);
		confidence = sameLineMatch?.[1] ?? nextLineMatch?.[1] ?? "";
	}

	const commentLines = scopedLines.filter((line) => {
		if (line.includes("コメント")) {
			return false;
		}

		if (line.includes("本命") || line.includes("押さえ") || line.includes("自信度")) {
			return false;
		}

		if (/^\d+%$/.test(line)) {
			return false;
		}

		return line.length > 0;
	});

	const comment = compactText(commentLines.join(" "));

	if (!confidence && !focusLines.length && !comment) {
		return null;
	}

	return {
		confidence,
		mainFocus: focusLines,
		comment,
		source: KARATSU_SOURCE,
	};
}

async function fetchKaratsuRaceExtra({ raceNo }) {
	const url = `https://www.boatrace-karatsu.jp/sp/index.php?page=yosou-cyokuzen&race=${raceNo}`;
	const syussouUrl = `https://www.boatrace-karatsu.jp/sp/index.php?page=yosou-syussou&race=${raceNo}`;
	const nationalRecent5Url = `${KARATSU_NATIONAL_RECENT5_URL}&race=${raceNo}`;
	const racerCourseStatsUrl = `${KARATSU_RACER_COURSE_STATS_URL}&race=${raceNo}`;


	try {
		const html = await fetchHtml(url);
		const beforeInfo = parseKaratsuBeforeInfo(html);
		const originalExhibition = parseKaratsuOriginalExhibition(html);
		const venuePrediction = parseKaratsuVenuePrediction(html);
		const racerComments = parseKaratsuRacerComments(html);
		const startExhibition = parseKaratsuStartExhibition(html);

		let motorOverallComments = [];
		let abilityIndex = [];
		let preRacePrediction = null;
		let nationalRecent5 = [];
		let racerCourseStats = [];

		const [syussouResult, nationalRecent5Result, racerCourseStatsResult] = await Promise.allSettled([
			fetchHtml(syussouUrl),
			fetchHtml(nationalRecent5Url),
			fetchHtml(racerCourseStatsUrl),
		]);

		if (syussouResult.status === "fulfilled") {
			motorOverallComments = parseKaratsuMotorSummary(syussouResult.value);
			abilityIndex = parseKaratsuAbilityIndex(syussouResult.value);
			preRacePrediction = parseKaratsuPreRacePrediction(syussouResult.value);
		} else {
			console.warn(`[venue-extras] karatsu ${raceNo}R motor summary failed: ${syussouResult.reason?.message ?? "fetch failed"}`);
		}

		if (nationalRecent5Result.status === "fulfilled") {
			nationalRecent5 = parseKaratsuNationalRecent5(nationalRecent5Result.value);
		} else {
			console.warn(`[venue-extras] karatsu ${raceNo}R national recent5 failed: ${nationalRecent5Result.reason?.message ?? "fetch failed"}`);
		}

		if (racerCourseStatsResult.status === "fulfilled") {
			racerCourseStats = parseKaratsuRacerCourseStats(racerCourseStatsResult.value);
		} else {
			console.warn(`[venue-extras] karatsu ${raceNo}R racer course stats failed: ${racerCourseStatsResult.reason?.message ?? "fetch failed"}`);
		}

		if (
			!beforeInfo?.officialBeforeInfo &&
			!originalExhibition.length &&
			!nationalRecent5.length &&
			!racerCourseStats.length &&
			!venuePrediction &&
			!racerComments.length &&
			!startExhibition.length &&
			!motorOverallComments.length &&
			!abilityIndex.length &&
			!preRacePrediction
		) {
			console.log(`[venue-extras] karatsu ${raceNo}R: no extra rows yet`);
			return null;
		}

		console.log(
				`[venue-extras] karatsu ${raceNo}R: ${originalExhibition.length} exhibition rows${nationalRecent5.length ? ` + ${nationalRecent5.length} national recent5` : ""}${racerCourseStats.length ? ` + ${racerCourseStats.length} course stats` : ""}${venuePrediction ? " + prediction" : ""}${preRacePrediction ? " + pre-race prediction" : ""}${racerComments.length ? ` + ${racerComments.length} comments` : ""}${startExhibition.length ? ` + ${startExhibition.length} start rows` : ""}${motorOverallComments.length ? ` + ${motorOverallComments.length} motor comments` : ""}${abilityIndex.length ? ` + ${abilityIndex.length} ability rows` : ""}`,
		);

		return {
			raceNo,
			status: "available",
			source: KARATSU_SOURCE,
			sourceType: "official-venue-beforeinfo",
			officialBeforeInfo: beforeInfo?.officialBeforeInfo ?? null,
			weatherCondition: beforeInfo?.weatherCondition ?? null,
			originalExhibition,
			nationalRecent5,
			racerCourseStats,
			preRacePrediction,
			venuePrediction,
			racerComments,
			startExhibition,
			motorOverallComments,
			motorSummary: motorOverallComments,
			abilityIndex,
		};
	} catch (error) {
		console.warn(`[venue-extras] karatsu ${raceNo}R failed: ${error.message}`);
		return null;
	}
}

async function createKaratsuVenue(feed) {
	const karatsuVenue = findVenue(feed, KARATSU_VENUE_NAME);

	if (!karatsuVenue) {
		console.log("[venue-extras] karatsu: not held today");
		return null;
	}

	const races = getRaceList(karatsuVenue);
	const raceExtras = [];
	const [
		timerankResult,
		currentSeriesResult,
		scoreRankingResult,
		allRacerCommentsResult,
		marutokuResult,
		resultListResult,
		motorDataResult,
		boatDataResult,
		waterSurfaceResult,
	] = await Promise.allSettled([
		fetchHtml(KARATSU_TIMERANK_URL),
		fetchHtml(KARATSU_CURRENT_SERIES_URL),
		fetchHtml(KARATSU_SCORE_RANKING_URL),
		fetchHtml(KARATSU_ALL_RACER_COMMENTS_URL),
		fetchHtml(KARATSU_MARUTOKU_URL),
		fetchHtml(KARATSU_RESULT_LIST_URL),
		fetchHtml(KARATSU_MOTOR_DATA_URL),
		fetchHtml(KARATSU_BOAT_DATA_URL),
		fetchHtml(KARATSU_WATER_SURFACE_URL),
	]);
	const commonSettledMap = {
		timerank: timerankResult,
		currentSeries: currentSeriesResult,
		scoreRanking: scoreRankingResult,
		allRacerComments: allRacerCommentsResult,
		marutoku: marutokuResult,
		resultList: resultListResult,
		motorData: motorDataResult,
		boatData: boatDataResult,
		waterSurface: waterSurfaceResult,
	};
	const scoreRanking = scoreRankingResult.status === "fulfilled"
		? parseKaratsuScoreRanking(scoreRankingResult.value)
		: { status: "pending", rows: [], warning: "scoreRanking: fetch failed" };
	const commonData = {
		motorLotteryAndPrecheck: timerankResult.status === "fulfilled" ? parseKaratsuTimerank(timerankResult.value) : [],
		currentSeriesCourseStats: currentSeriesResult.status === "fulfilled" ? parseKaratsuCurrentSeriesCourseStats(currentSeriesResult.value) : [],
		currentSeriesWinningMethods: currentSeriesResult.status === "fulfilled" ? parseKaratsuCurrentSeriesWinningMethods(currentSeriesResult.value) : [],
		scoreRanking: scoreRanking.rows,
		scoreRankingStatus: scoreRanking.status,
		allRacerComments: allRacerCommentsResult.status === "fulfilled" ? parseKaratsuAllRacerComments(allRacerCommentsResult.value) : [],
		marutoku: marutokuResult.status === "fulfilled" ? parseKaratsuMarutoku(marutokuResult.value) : [],
		resultList: resultListResult.status === "fulfilled" ? parseKaratsuResultList(resultListResult.value) : [],
		motorData: motorDataResult.status === "fulfilled" ? parseKaratsuMotorData(motorDataResult.value) : [],
		boatData: boatDataResult.status === "fulfilled" ? parseKaratsuBoatData(boatDataResult.value) : [],
		waterSurface: waterSurfaceResult.status === "fulfilled" ? parseKaratsuWaterSurface(waterSurfaceResult.value) : null,
	};

	for (const race of races) {
		const raceExtra = await fetchKaratsuRaceExtra({
			raceNo: race.raceNo,
		});
		const baseOfficialBeforeInfo = buildOfficialBeforeInfoForRace(race);
		const officialBeforeInfo = mergeOfficialBeforeInfo(baseOfficialBeforeInfo, raceExtra?.officialBeforeInfo);
		const weatherCondition = mergeVenueWeatherCondition(baseOfficialBeforeInfo?.weatherCondition, raceExtra?.weatherCondition);
		const resultList = commonData.resultList.filter((item) => Number(item?.raceNo) === Number(race.raceNo));
		const motorOverallComments = Array.isArray(raceExtra?.motorOverallComments) ? raceExtra.motorOverallComments : [];
		const motorSummary = createKaratsuRaceMotorSummary(
			race,
			officialBeforeInfo,
			motorOverallComments,
			commonData.motorLotteryAndPrecheck,
			commonData.allRacerComments,
		);
		const entryTable = createKaratsuRaceEntryTable(race, officialBeforeInfo);
		const mergedStartExhibition = Array.isArray(raceExtra?.startExhibition) && raceExtra.startExhibition.length
			? raceExtra.startExhibition
			: Array.isArray(officialBeforeInfo?.startExhibition)
				? officialBeforeInfo.startExhibition
				: [];
		const sourceStatus = createKaratsuRaceSourceStatus({
			officialBeforeInfo,
			preRacePrediction: raceExtra?.preRacePrediction ?? null,
			originalExhibition: Array.isArray(raceExtra?.originalExhibition) ? raceExtra.originalExhibition : [],
			nationalRecent5: Array.isArray(raceExtra?.nationalRecent5) ? raceExtra.nationalRecent5 : [],
			racerCourseStats: Array.isArray(raceExtra?.racerCourseStats) ? raceExtra.racerCourseStats : [],
			venuePrediction: raceExtra?.venuePrediction ?? null,
			racerComments: Array.isArray(raceExtra?.racerComments) ? raceExtra.racerComments : [],
			startExhibition: mergedStartExhibition,
			motorSummary,
			motorOverallComments,
			abilityIndex: Array.isArray(raceExtra?.abilityIndex) ? raceExtra.abilityIndex : [],
			resultList,
			entryTable,
		});
		const normalizedRaceExtra = {
			raceNo: race.raceNo,
			status: Object.values(sourceStatus).includes("available") ? "available" : "waiting",
			source: KARATSU_SOURCE,
			sourceType: "official-venue-beforeinfo",
			officialBeforeInfo,
			weatherCondition,
			entryTable,
			preRacePrediction: raceExtra?.preRacePrediction ?? null,
			originalExhibition: Array.isArray(raceExtra?.originalExhibition) ? raceExtra.originalExhibition : [],
			nationalRecent5: Array.isArray(raceExtra?.nationalRecent5) ? raceExtra.nationalRecent5 : [],
			racerCourseStats: Array.isArray(raceExtra?.racerCourseStats) ? raceExtra.racerCourseStats : [],
			venuePrediction: raceExtra?.venuePrediction ?? null,
			racerComments: Array.isArray(raceExtra?.racerComments) ? raceExtra.racerComments : [],
			startExhibition: mergedStartExhibition,
			motorOverallComments,
			motorSummary,
			abilityIndex: Array.isArray(raceExtra?.abilityIndex) ? raceExtra.abilityIndex : [],
			resultList,
			sourceStatus,
			warnings: createKaratsuWarnings(sourceStatus, {}, []),
		};

		if (raceExtra || entryTable.length || resultList.length) {
			raceExtras.push(normalizedRaceExtra);
		}

		await sleep(REQUEST_INTERVAL_MS);
	}

	const pendingNextMeet = "pending-next-meet";
	const venueSourceStatus = {
		entry: raceExtras.some((race) => race.entryTable?.length) ? "available" : "parse-empty",
		preRacePrediction: raceExtras.some((race) => race.preRacePrediction) ? "available" : pendingNextMeet,
		beforeInfo: raceExtras.some((race) => race.officialBeforeInfo) ? "available" : pendingNextMeet,
		startExhibition: raceExtras.some((race) => race.startExhibition?.length) ? "available" : pendingNextMeet,
		originalExhibition: raceExtras.some((race) => race.originalExhibition?.length) ? "available" : pendingNextMeet,
		nationalRecent5: raceExtras.some((race) => race.nationalRecent5?.length) ? "available" : pendingNextMeet,
		racerCourseStats: raceExtras.some((race) => race.racerCourseStats?.length) ? "available" : pendingNextMeet,
		racerComments: raceExtras.some((race) => race.racerComments?.length) ? "available" : pendingNextMeet,
		venuePrediction: raceExtras.some((race) => race.venuePrediction) ? "available" : pendingNextMeet,
		motorBoat: raceExtras.some((race) => race.motorSummary?.length) ? "available" : pendingNextMeet,
		motorOverallComments: raceExtras.some((race) => race.motorOverallComments?.length) ? "available" : pendingNextMeet,
		abilityIndex: raceExtras.some((race) => race.abilityIndex?.length) ? "available" : pendingNextMeet,
		resultList: commonData.resultList.length ? "available" : pendingNextMeet,
		motorLotteryAndPrecheck: commonData.motorLotteryAndPrecheck.length ? "available" : pendingNextMeet,
		currentSeriesCourseStats: commonData.currentSeriesCourseStats.length ? "available" : pendingNextMeet,
		currentSeriesWinningMethods: commonData.currentSeriesWinningMethods.length ? "available" : pendingNextMeet,
		scoreRanking: commonData.scoreRankingStatus,
		allRacerComments: commonData.allRacerComments.length ? "available" : pendingNextMeet,
		marutoku: commonData.marutoku.length ? "available" : pendingNextMeet,
		motorData: commonData.motorData.length ? "available" : pendingNextMeet,
		boatData: commonData.boatData.length ? "available" : pendingNextMeet,
		waterSurface: commonData.waterSurface ? "available" : pendingNextMeet,
		frameLast10: "not-supported",
		previousRaceAndParts: "not-supported",
	};
	const venueWarnings = createKaratsuWarnings(venueSourceStatus, commonSettledMap, [
		scoreRanking.warning,
		commonData.marutoku.length === 0 && marutokuResult.status === "fulfilled" ? "marutoku: pending next Karatsu meet or not available after event end" : "",
	]);

	if (!raceExtras.length && !Object.values(commonData).some((value) => Array.isArray(value) ? value.length > 0 : Boolean(value))) {
		console.log("[venue-extras] karatsu: held today, but no beforeinfo rows are available yet");

		return {
			venueCode: String(karatsuVenue.venueCode ?? "23"),
			venueName: KARATSU_VENUE_NAME,
			source: KARATSU_SOURCE,
			isAvailable: false,
			status: "waiting-beforeinfo",
			note: "唐津公式HPの直前情報・予想はまだ公開前、またはHTML構造が未対応です。",
			sourceStatus: venueSourceStatus,
			warnings: venueWarnings,
			waterSurfaceInfo: commonData.waterSurface,
			waterSurface: commonData.waterSurface,
			races: [],
		};
	}

	return {
		venueCode: String(karatsuVenue.venueCode ?? "23"),
		venueName: KARATSU_VENUE_NAME,
		source: KARATSU_SOURCE,
		isAvailable: raceExtras.length > 0 || Object.values(venueSourceStatus).includes("available"),
		status: Object.values(venueSourceStatus).includes("available") ? "available" : "waiting-karatsu-official-data",
		note: "唐津公式HPの直前情報・直前予想・会場共通データから、レース単位と会場単位の補助情報を取得",
		motorLotteryAndPrecheck: commonData.motorLotteryAndPrecheck,
		currentSeriesCourseStats: commonData.currentSeriesCourseStats,
		currentSeriesWinningMethods: commonData.currentSeriesWinningMethods,
		scoreRanking: commonData.scoreRanking,
		allRacerComments: commonData.allRacerComments,
		marutoku: commonData.marutoku,
		motorData: commonData.motorData,
		boatData: commonData.boatData,
		waterSurfaceInfo: commonData.waterSurface,
		waterSurface: commonData.waterSurface,
		resultList: commonData.resultList,
		sourceStatus: venueSourceStatus,
		warnings: venueWarnings,
		races: raceExtras,
	};
}

function toHalfWidthDigits(value) {
	return String(value ?? "").replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));
}

function normalizeMarugameCell(value) {
	return compactText(toHalfWidthDigits(value))
		.replace(/[％%]/g, "")
		.replace(/[－ー−]/g, "-");
}

function normalizeMarugameMotorNo(value) {
	const text = normalizeMarugameCell(value).replace(/[^\d]/g, "");

	if (!text) {
		return "";
	}

	return String(Number.parseInt(text, 10));
}

function isMarugameDecimal(value) {
	return /^[0-9]+(?:\.[0-9]+)?$/.test(normalizeMarugameCell(value));
}

function isMarugameInteger(value) {
	return /^\d+$/.test(normalizeMarugameCell(value));
}

function toMarugameRaceNo(raceNo) {
	return String(raceNo).padStart(2, "0");
}

function toMarugameYosoUrl(date, raceNo) {
	const month = String(date ?? "").split("-")[1] ?? "05";
	const normalizedMonth = month.padStart(2, "0");
	const normalizedRaceNo = toMarugameRaceNo(raceNo);

	return `https://www.marugameboat.jp/asp/kyogi/15/pc/yoso${normalizedMonth}${normalizedRaceNo}.htm`;
}

/**
 * 丸亀
 */
function normalizeMarugameMotorGrade(rateValue) {
	const rate = Number.parseFloat(String(rateValue ?? "").replace("%", ""));

	if (!Number.isFinite(rate)) {
		return "C";
	}

	if (rate >= 45) {
		return "A";
	}

	if (rate >= 38) {
		return "B";
	}

	if (rate >= 30) {
		return "C";
	}

	return "D";
}

function parseMarugameMotorData(html) {
	const $ = load(html);
	const rows = [];

	$("tr").each((_, row) => {
		const cells = $(row)
			.find("th, td")
			.map((__, cell) => normalizeMarugameCell($(cell).text()))
			.get()
			.filter(Boolean);

		if (cells.length < 10) {
			return;
		}

		for (let index = 0; index <= cells.length - 10; index += 1) {
			const motorNo = normalizeMarugameMotorNo(cells[index]);
			const twoRate = normalizeMarugameCell(cells[index + 1]);
			const winRate = normalizeMarugameCell(cells[index + 2]);
			const firstCount = normalizeMarugameCell(cells[index + 3]);
			const secondCount = normalizeMarugameCell(cells[index + 4]);
			const thirdCount = normalizeMarugameCell(cells[index + 5]);
			const starts = normalizeMarugameCell(cells[index + 6]);
			const finals = normalizeMarugameCell(cells[index + 7]);
			const championships = normalizeMarugameCell(cells[index + 8]);
			const bestTime = normalizeMarugameCell(cells[index + 9]);

			if (
				!motorNo ||
				!isMarugameDecimal(twoRate) ||
				!isMarugameDecimal(winRate) ||
				!isMarugameInteger(firstCount) ||
				!isMarugameInteger(secondCount) ||
				!isMarugameInteger(thirdCount) ||
				!isMarugameInteger(starts) ||
				!isMarugameInteger(finals) ||
				!isMarugameInteger(championships)
			) {
				continue;
			}

			rows.push({
				motorNo,
				twoRate,
				winRate,
				firstCount,
				secondCount,
				thirdCount,
				starts,
				finals,
				championships,
				bestTime,
				source: MARUGAME_SOURCE,
			});

			break;
		}
	});

	if (rows.length === 0) {
		const bodyText = toHalfWidthDigits($("body").text()).replace(/\s+/g, " ");
		const fallbackPattern =
			/(?:^|\s)(\d{1,3})\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([0-9]'[0-9]{2}"[0-9])/g;

		let match = fallbackPattern.exec(bodyText);

		while (match) {
			rows.push({
				motorNo: normalizeMarugameMotorNo(match[1]),
				twoRate: match[2],
				winRate: match[3],
				firstCount: match[4],
				secondCount: match[5],
				thirdCount: match[6],
				starts: match[7],
				finals: match[8],
				championships: match[9],
				bestTime: match[10],
				source: MARUGAME_SOURCE,
			});

			match = fallbackPattern.exec(bodyText);
		}
	}

	const uniqueRows = Array.from(new Map(rows.map((row) => [row.motorNo, row])).values());

	return uniqueRows;
}

function parseMarugameTideInfo(html, date) {
	const $ = load(html);
	const lines = readCleanLines($("body"));
	const targetDate = String(date ?? "").replace(/^\d{4}-/, "").replace("-", "/").replace(/^0/, "").replace("/0", "/");

	for (const line of lines) {
		const text = compactText(line);

		if (!text.startsWith(targetDate)) {
			continue;
		}

		const match = text.match(/^(\d{1,2}\/\d{1,2})\s+(.+?)\s+(\d{1,2}:\d{2})\s+(\d{1,2}:\d{2})\s+(.+)$/);

		if (!match) {
			continue;
		}

		return {
			date: match[1],
			dayLabel: match[2],
			highTideTime: match[3],
			lowTideTime: match[4],
			tideType: match[5],
			source: MARUGAME_SOURCE,
		};
	}

	return null;
}

function parseMarugameWaterSurfaceInfo(html) {
	const $ = load(html);
	const lines = readCleanLines($("body"));

	const surfaceIndex = lines.findIndex((line) => line.includes("水質") && line.includes("水位変化"));
	const featureIndex = lines.findIndex((line) => line.includes("水面特性"));
	const courseIndex = lines.findIndex((line) => line.includes("コース特性・レース傾向"));

	const surfaceSummary = surfaceIndex >= 0 ? compactText(lines.slice(surfaceIndex, surfaceIndex + 3).join(" ")) : "";
	const featureSummary = featureIndex >= 0 ? compactText(lines.slice(featureIndex + 1, featureIndex + 3).join(" ")) : "";
	const courseSummary = courseIndex >= 0 ? compactText(lines.slice(courseIndex + 1, courseIndex + 3).join(" ")) : "";

	if (!surfaceSummary && !featureSummary && !courseSummary) {
		return null;
	}

	return {
		surfaceSummary,
		featureSummary,
		courseSummary,
		source: MARUGAME_SOURCE,
	};
}

function isMarugameTimeValue(value) {
	const text = normalizeMarugameCell(value);

	return /^-+$/.test(text) || /^[0-9]{1,2}\.[0-9]{1,2}$/.test(text);
}

function isMarugameTiltValue(value) {
	const text = normalizeMarugameCell(value);

	return /^-+$/.test(text) || /^[+-]?[0-9](?:\.[0-9])?$/.test(text);
}

function parseMarugameOriginalExhibition(html) {
	const $ = load(html);
	const rawText = $("body").text();
	const normalizedText = compactText(rawText);

	const sectionStart = normalizedText.indexOf("オリジナル展示データ");

	if (sectionStart < 0) {
		return [];
	}

	const sectionEndCandidates = [
		normalizedText.indexOf("一周・まわり足・直線タイム", sectionStart),
		normalizedText.indexOf("選手コメント", sectionStart),
		normalizedText.indexOf("枠番別", sectionStart),
		normalizedText.indexOf("オッズ", sectionStart),
		normalizedText.indexOf("結果", sectionStart),
	].filter((index) => index > sectionStart);

	const sectionEnd = sectionEndCandidates.length
		? Math.min(...sectionEndCandidates)
		: normalizedText.length;

	const sectionText = normalizedText.slice(sectionStart, sectionEnd);

	const rows = [];
	const seenFrames = new Set();

	const rowPattern =
		/(?:^|\s)([1-6])\s+([AB]\d)(\d{4})\s+(.+?)\s+(\d{1,3}\/[^/\s]+\/\d{2})\s+([0-9]{2}\.[0-9])\s+([+-]?[0-9]\.[0-9])\s+([0-9]\.[0-9]{2})\s+([0-9]{2}\.[0-9]{2})\s+([0-9]\.[0-9]{2})\s+([0-9]\.[0-9]{2})(?:\s+([+-]?[0-9]\.[0-9]))?(?=\s+(?:[1-6]\s+[AB]\d\d{4}|$))/g;

	let match = rowPattern.exec(sectionText);

	while (match) {
		const frameNo = Number.parseInt(match[1], 10);

		if (frameNo >= 1 && frameNo <= 6 && !seenFrames.has(frameNo)) {
			rows.push({
				frameNo,
				playerName: compactText(match[4]),
				className: match[2],
				registerNo: match[3],
				profile: match[5],
				weight: match[6],
				tilt: match[7],
				exhibitionTime: match[8],
				oneLapTime: match[9],
				turnTime: match[10],
				straightTime: match[11],
				weightAdjustment: match[12] ?? "",
				exhibitionEvaluation: "",
				memo: "丸亀公式HP 直前情報・オリジナル展示から取得",
				source: MARUGAME_SOURCE,
			});

			seenFrames.add(frameNo);
		}

		match = rowPattern.exec(sectionText);
	}

	return rows
		.filter((row) => row.frameNo >= 1 && row.frameNo <= 6)
		.slice(0, 6)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function readMarugameYosoLines(html) {
	const $ = load(html);

	return readCleanLines($("body"))
		.map((line) => compactText(line))
		.filter(Boolean);
}

function isMarugameFrameLine(line) {
	return /^[1-6]$/.test(String(line ?? "").trim());
}

function parseMarugameProfileCell(value) {
	const text = compactText(value);
	const match = text.match(/^([AB]\d)(\d{4})\s+(.+?)\s+(\d+\/.+\/\d+)$/);

	if (!match) {
		return null;
	}

	return {
		className: match[1],
		registerNo: match[2],
		playerName: compactText(match[3]),
		profile: match[4],
	};
}

function parseMarugameYosoBeforeInfo(html) {
	const $ = load(html);
	const rows = [];
	const seenFrames = new Set();

	$("tr").each((_, row) => {
		const cells = $(row)
			.find("th, td")
			.map((__, cell) => compactText($(cell).text()))
			.get()
			.filter(Boolean);
		const frameNo = Number.parseInt(cells[0], 10);
		const profile = parseMarugameProfileCell(cells[1]);

		if (
			!isMarugameFrameLine(cells[0]) ||
			!profile ||
			seenFrames.has(frameNo) ||
			cells.length < 5 ||
			!isMarugameDecimal(cells[2]) ||
			!isMarugameDecimal(cells[3]) ||
			!isMarugameTiltValue(cells[4])
		) {
			return;
		}

		rows.push({
			frameNo,
			playerName: profile.playerName,
			className: profile.className,
			registerNo: profile.registerNo,
			profile: profile.profile,
			exhibitionTime: cells[2],
			weight: cells[3],
			weightAdjustment: "",
			tilt: cells[4],
			partsExchange: "",
			memo: "丸亀公式HP 直前情報から取得",
			source: MARUGAME_SOURCE,
		});
		seenFrames.add(frameNo);

		if (seenFrames.size >= 6) {
			return false;
		}
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseMarugameYosoStartExhibition(html) {
	const $ = load(html);
	const rows = [];

	$("tr").each((_, row) => {
		const cells = $(row)
			.find("th, td")
			.map((__, cell) => compactText($(cell).text()))
			.get()
			.filter(Boolean);
		const course = Number.parseInt(cells[0], 10);
		const frameNo = Number.parseInt(cells[1], 10);
		const profile = parseMarugameProfileCell(cells[2]);

		if (
			course >= 1 &&
			course <= 6 &&
			frameNo >= 1 &&
			frameNo <= 6 &&
			profile &&
			/^\.[0-9]{2}$/.test(cells[3] ?? "") &&
			isMarugameDecimal(cells[4] ?? "")
		) {
			rows.push({
				course,
				frameNo,
				playerName: profile.playerName,
				className: profile.className,
				registerNo: profile.registerNo,
				profile: profile.profile,
				currentAverageStart: cells[3],
				startOrder: cells[4],
				source: MARUGAME_SOURCE,
			});
		}
	});

	const slitText = $("tr")
		.map((_, row) => compactText($(row).text()))
		.get()
		.find((text) => text.includes("スタート展示スリット") && text.includes("ST")) ?? "";
	const timings = slitText.match(/F?\.[0-9]{2}/g) ?? [];
	for (const [timingIndex, timing] of timings.slice(0, 6).entries()) {
		if (rows[timingIndex]) {
			rows[timingIndex].startTiming = timing;
			rows[timingIndex].exhibitionStartTiming = timing;
		}
	}

	return rows.sort((left, right) => left.course - right.course);
}

function parseMarugameRacerComments(html) {
	const $ = load(html);
	const comments = [];

	$("tr").each((_, row) => {
		const cells = $(row)
			.find("th, td")
			.map((__, cell) => compactText($(cell).text()))
			.get()
			.filter(Boolean);
		const frameNo = Number.parseInt(cells[0], 10);
		const profile = parseMarugameProfileCell(cells[1]);
		const comment = cells[2] ?? "";

		if (frameNo >= 1 && frameNo <= 6 && profile && comment && !comment.includes("選手コメント")) {
			comments.push({
				frameNo,
				playerName: profile.playerName,
				className: profile.className,
				registerNo: profile.registerNo,
				profile: profile.profile,
				comment: comment.replace(/\s*(当日|前日)/g, " / $1").replace(/^ \/ /, ""),
				source: MARUGAME_SOURCE,
			});
		}
	});

	return Array.from(new Map(comments.map((row) => [row.frameNo, row])).values())
		.sort((left, right) => left.frameNo - right.frameNo)
		.slice(0, 6);
}

function parseMarugameScoreRateGuide(html) {
	const $ = load(html);
	const rows = [];

	$("tr").each((_, row) => {
		const cells = $(row)
			.find("th, td")
			.map((__, cell) => compactText($(cell).text()))
			.get()
			.filter(Boolean);

		if (cells.length < 8 || !/^\d+$/.test(cells[0]) || !/^\d{4}/.test(cells[1] ?? "")) {
			return;
		}

		const playerMatch = cells[1].match(/^(\d{4})(.+?)\s+([^\s]+)$/);
		if (!playerMatch) {
			return;
		}

		rows.push({
			rank: cells[0],
			registrationNo: playerMatch[1],
			playerName: compactText(playerMatch[2]),
			branch: playerMatch[3],
			className: cells[2] ?? "",
			scoreRate: cells[3] ?? "",
			score: cells[4] ?? "",
			pointTotal: cells[5] ?? "",
			startCount: cells[6] ?? "",
			sectionResults: cells[7] ?? "",
			todayRaces: cells[8] ?? "",
			source: MARUGAME_SOURCE,
		});
	});

	return rows;
}

function parseMarugameWeatherCondition(html) {
	const $ = load(html);
	const rows = $("tr")
		.toArray()
		.map((row) => $(row)
			.find("th, td")
			.map((__, cell) => compactText($(cell).text()))
			.get()
			.filter(Boolean))
		.filter((row) => Array.isArray(row) && row.length > 0);

	const aliases = {
		weather: ["天候"],
		windDirection: ["風向"],
		windSpeed: ["風速"],
		waveHeight: ["波高"],
		pressure: ["気圧"],
		temperature: ["気温"],
		waterTemperature: ["水温"],
		humidity: ["湿度"],
		rainfall: ["雨量"],
		observedAt: ["現在", "更新", "時点"],
	};
	const condition = {};

	for (let index = 0; index < rows.length - 1; index += 1) {
		const headers = rows[index];
		const values = rows[index + 1];
		const hasWeatherHeader = Object.values(aliases).some((labels) =>
			headers.some((cell) => labels.some((label) => cell.includes(label))),
		);

		if (!hasWeatherHeader) {
			continue;
		}

		for (const [field, labels] of Object.entries(aliases)) {
			const headerIndex = headers.findIndex((cell) => labels.some((label) => cell.includes(label)));
			if (headerIndex >= 0 && values[headerIndex]) {
				condition[field] = values[headerIndex];
			}
		}
	}

	const lines = readCleanLines($("body")).map((line) => compactText(line));
	const observedLine = lines.find((line) => /(現在|更新|時点)/.test(line) && line.length <= 40);
	if (!condition.observedAt && observedLine) {
		condition.observedAt = observedLine;
	}

	return normalizeVenueWeatherCondition(condition, {
		source: MARUGAME_SOURCE,
		sourceUrl: MARUGAME_SCORE_RATE_URL,
		sourceLabel: "Marugame official weather",
	});
}

function parseMarugamePrecheckData(html) {
	const $ = load(html);
	const rows = [];

	$("tr").each((_, row) => {
		const cells = $(row)
			.find("th, td")
			.map((__, cell) => compactText($(cell).text()))
			.get()
			.filter(Boolean);

		if (cells.length < 9 || !/^\d+$/.test(cells[0]) || !/^\d{4}$/.test(cells[1])) {
			return;
		}

		rows.push({
			rank: cells[0],
			registrationNo: cells[1],
			playerName: cells[2] ?? "",
			branch: cells[3] ?? "",
			className: cells[4] ?? "",
			motorNo: normalizeMarugameMotorNo(cells[5]),
			motorSecondRate: cells[6] ?? "",
			boatNo: normalizeMarugameMotorNo(cells[7]),
			boatSecondRate: cells[8] ?? "",
			preinspectionTime: cells[9] ?? "",
			source: MARUGAME_SOURCE,
		});
	});

	return rows;
}

async function fetchMarugameRaceExtra({ date, raceNo }) {
	const url = toMarugameYosoUrl(date, raceNo);

	try {
		const html = await fetchHtml(url);
		const beforeInfo = parseMarugameYosoBeforeInfo(html);
		const startExhibition = parseMarugameYosoStartExhibition(html);
		const originalExhibition = parseMarugameOriginalExhibition(html);
		const racerComments = parseMarugameRacerComments(html);

		if (!beforeInfo.length && !startExhibition.length && !originalExhibition.length && !racerComments.length) {
			console.log(`[venue-extras] marugame ${raceNo}R: no yoso rows yet`);
			return {
				raceNo,
				beforeInfo: [],
				startExhibition: [],
				originalExhibition: [],
				racerComments: [],
			};
		}

		console.log(
			`[venue-extras] marugame ${raceNo}R: before ${beforeInfo.length} / start ${startExhibition.length} / original ${originalExhibition.length} / comments ${racerComments.length}`,
		);

		return {
			raceNo,
			beforeInfo,
			startExhibition,
			officialBeforeInfo: {
				status: beforeInfo.length || startExhibition.length ? "available" : "waiting",
				source: MARUGAME_SOURCE,
				exhibitionRows: beforeInfo,
				startExhibition,
				scoreQuickLook: [],
			},
			originalExhibition,
			racerComments,
		};
	} catch (error) {
		console.warn(`[venue-extras] marugame ${raceNo}R yoso failed: ${error.message}`);

		return {
			raceNo,
			beforeInfo: [],
			startExhibition: [],
			originalExhibition: [],
			racerComments: [],
		};
	}
}

function createMarugameRaceMotorSummary(race, motorData, precheckData = []) {
	const racers = Array.isArray(race?.racers) ? race.racers : [];

	return racers
		.map((racer) => {
			const frameNo = Number(racer?.frameNo ?? racer?.frame ?? racer?.boatNumber);
			const registrationNo = String(racer?.registrationNo ?? racer?.racerId ?? "").trim();
			const motorNo = normalizeMarugameMotorNo(racer?.motorNo ?? racer?.motorNumber);
			const motor = motorData.find((item) => item.motorNo === motorNo);
			const precheck = precheckData.find((item) => item.registrationNo === registrationNo || item.motorNo === motorNo);

			if (!frameNo || !motorNo || !motor) {
				return null;
			}

			return {
				frameNo,
				motorNo,
				boatNo: precheck?.boatNo || normalizeMarugameMotorNo(racer?.boatNo ?? racer?.boatEquipmentNo),
				motorSecondRate: motor.twoRate,
				motorWinRate: motor.winRate,
				boatSecondRate: precheck?.boatSecondRate || String(racer?.boatSecondRate ?? racer?.boatTwoRate ?? ""),
				preinspectionTime: precheck?.preinspectionTime || "",
				previousUser: precheck?.playerName ? `${precheck.playerName}（前検）` : `モーター${motor.motorNo}`,
				recentResults: `2連率 ${motor.twoRate}% / 勝率 ${motor.winRate}`,
				motorGrade: normalizeMarugameMotorGrade(motor.twoRate),
				comment: [
					`丸亀公式モーターデータ：1着${motor.firstCount} / 2着${motor.secondCount} / 3着${motor.thirdCount} / 出走${motor.starts} / 優出${motor.finals} / 優勝${motor.championships} / 最高${motor.bestTime}`,
					precheck?.boatNo ? `ボート${precheck.boatNo} 2連率${precheck.boatSecondRate}%` : "",
					precheck?.preinspectionTime ? `前検${precheck.preinspectionTime}` : "",
				].filter(Boolean).join(" / "),
				source: MARUGAME_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function createMarugameRaceScoreRateGuide(race, scoreRateRows) {
	const racers = Array.isArray(race?.racers) ? race.racers : [];

	return racers
		.map((racer) => {
			const frameNo = Number(racer?.frameNo ?? racer?.frame ?? racer?.boatNumber);
			const registrationNo = String(racer?.registrationNo ?? racer?.racerId ?? "").trim();
			const score = scoreRateRows.find((item) => item.registrationNo === registrationNo);

			if (!frameNo || !score) {
				return null;
			}

			return {
				frameNo,
				...score,
				source: MARUGAME_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

async function createMarugameVenue(feed, date) {
	const marugameVenue = findVenue(feed, MARUGAME_VENUE_NAME);

	if (!marugameVenue) {
		console.log("[venue-extras] marugame: not held today");
		return null;
	}

	try {
		const [motorHtml, tideHtml, waterSurfaceHtml, scoreRateHtml, precheckHtml] = await Promise.all([
			fetchHtml(MARUGAME_MOTOR_DATA_URL),
			fetchHtml(MARUGAME_TIDE_URL),
			fetchHtml(MARUGAME_WATER_SURFACE_URL),
			fetchHtml(MARUGAME_SCORE_RATE_URL),
			fetchHtml(MARUGAME_PRECHECK_URL),
		]);

		const motorData = parseMarugameMotorData(motorHtml);
		const scoreRateRows = parseMarugameScoreRateGuide(scoreRateHtml);
		const venueWeatherCondition = parseMarugameWeatherCondition(scoreRateHtml);
		const precheckData = parseMarugamePrecheckData(precheckHtml);
		const tideInfo = parseMarugameTideInfo(tideHtml, date);
		const waterSurfaceInfo = parseMarugameWaterSurfaceInfo(waterSurfaceHtml);
		const races = getRaceList(marugameVenue);
		const raceExtras = [];

		for (const race of races) {
			const motorSummary = createMarugameRaceMotorSummary(race, motorData, precheckData);
			const marugameScoreRateGuide = createMarugameRaceScoreRateGuide(race, scoreRateRows);
			const raceOfficialExtra = await fetchMarugameRaceExtra({
				date,
				raceNo: race.raceNo,
			});

			const beforeInfo = raceOfficialExtra?.beforeInfo ?? [];
			const startExhibition = raceOfficialExtra?.startExhibition ?? [];
			const originalExhibition = (raceOfficialExtra?.originalExhibition ?? []).map((row) => ({
				...row,
				motorNo: motorSummary.find((item) => item.frameNo === row.frameNo)?.motorNo ?? row.motorNo ?? "",
			}));
			const racerComments = raceOfficialExtra?.racerComments ?? [];
			const weatherCondition = mergeVenueWeatherCondition(
				raceOfficialExtra?.officialBeforeInfo?.weatherCondition ?? raceOfficialExtra?.officialBeforeInfo?.weatherActual,
				venueWeatherCondition,
			);
			const scoreQuickLook = marugameScoreRateGuide.map((row) => ({
				frameNo: row.frameNo,
				registrationNo: row.registrationNo,
				playerName: row.playerName,
				className: row.className,
				scoreRate: row.scoreRate,
				score: row.score,
				sectionResults: row.sectionResults,
				source: MARUGAME_SOURCE,
			}));
			const officialBeforeInfo = raceOfficialExtra?.officialBeforeInfo
				? {
					...raceOfficialExtra.officialBeforeInfo,
					scoreQuickLook,
					weatherCondition,
				}
				: null;

			if (
				!beforeInfo.length &&
				!startExhibition.length &&
				!motorSummary.length &&
				!originalExhibition.length &&
				!marugameScoreRateGuide.length &&
				!racerComments.length &&
				!waterSurfaceInfo &&
				!tideInfo
			) {
				continue;
			}

			raceExtras.push({
				raceNo: race.raceNo,
				status: "available",
				source: MARUGAME_SOURCE,
				sourceType: "official-venue-before-start-motor-tide-original-exhibition-score",
				beforeInfo,
				startExhibition,
				officialBeforeInfo,
				weatherCondition,
				originalExhibition,
				motorSummary,
				marugameMotorBoatData: motorSummary,
				scoreRateGuide: marugameScoreRateGuide,
				marugameScoreRateGuide,
				racerComments,
				tideInfo,
				waterSurfaceInfo,
			});

			await sleep(REQUEST_INTERVAL_MS);
		}

		if (!raceExtras.length) {
			console.log("[venue-extras] marugame: held today, but no motor summary rows are available yet");

			return {
				venueCode: String(marugameVenue.venueCode ?? "15"),
				venueName: MARUGAME_VENUE_NAME,
				source: MARUGAME_SOURCE,
				isAvailable: false,
				status: "waiting-motor-data",
				note: "丸亀公式HPのモーターデータ照合がまだできませんでした。",
				races: [],
			};
		}

		console.log(
			`[marugame extras] before=${raceExtras[0]?.beforeInfo?.length ?? 0} start=${raceExtras[0]?.startExhibition?.length ?? 0} original=${raceExtras[0]?.originalExhibition?.length ?? 0} motor=${raceExtras[0]?.motorSummary?.length ?? 0} scoreRate=${raceExtras[0]?.marugameScoreRateGuide?.length ?? 0} weather=${raceExtras[0]?.weatherCondition ? "ok" : "feed"} tide=${tideInfo ? "ok" : "none"}`,
		);

		return {
			venueCode: String(marugameVenue.venueCode ?? "15"),
			venueName: MARUGAME_VENUE_NAME,
			source: MARUGAME_SOURCE,
			isAvailable: true,
			note: "丸亀公式HPのモーターデータ・潮汐表・水面特性から、会場独自データを取得",
			tideInfo,
			waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] marugame failed: ${error.message}`);

		return {
			venueCode: String(marugameVenue.venueCode ?? "15"),
			venueName: MARUGAME_VENUE_NAME,
			source: MARUGAME_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `丸亀公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

/**
 * 鳴門
 */
function normalizeNarutoCell(value) {
	return compactText(value)
		.replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
		.replace(/[％%]/g, "")
		.replace(/[－ー−]/g, "-")
		.replace(/[’′]/g, "'")
		.replace(/[”″]/g, '"');
}

function normalizeNarutoMotorNo(value) {
	const text = normalizeNarutoCell(value).replace(/[^\d]/g, "");

	if (!text) {
		return "";
	}

	return String(Number.parseInt(text, 10));
}

function isNarutoDecimal(value) {
	return /^[0-9]+(?:\.[0-9]+)?$/.test(normalizeNarutoCell(value));
}

function isNarutoInteger(value) {
	return /^\d+$/.test(normalizeNarutoCell(value));
}

function isNarutoBestTime(value) {
	return /^[0-9]'[0-9]{2}"[0-9]$/.test(normalizeNarutoCell(value));
}

function normalizeNarutoMotorGrade(rateValue) {
	const rate = Number.parseFloat(normalizeNarutoCell(rateValue));

	if (!Number.isFinite(rate)) {
		return "C";
	}

	if (rate >= 50) {
		return "A";
	}

	if (rate >= 40) {
		return "B";
	}

	if (rate >= 32) {
		return "C";
	}

	return "D";
}

function parseNarutoMotorData(html) {
	const $ = load(html);
	const rows = [];

	$("tr").each((_, row) => {
		const cells = $(row)
			.find("th, td")
			.map((__, cell) => normalizeNarutoCell($(cell).text()))
			.get()
			.filter(Boolean);

		if (cells.length < 11) {
			return;
		}

		for (let index = 0; index <= cells.length - 11; index += 1) {
			const motorNo = normalizeNarutoMotorNo(cells[index]);
			const twoRate = normalizeNarutoCell(cells[index + 1]);
			const winRate = normalizeNarutoCell(cells[index + 2]);
			const firstCount = normalizeNarutoCell(cells[index + 3]);
			const secondCount = normalizeNarutoCell(cells[index + 4]);
			const thirdCount = normalizeNarutoCell(cells[index + 5]);
			const starts = normalizeNarutoCell(cells[index + 6]);
			const finals = normalizeNarutoCell(cells[index + 7]);
			const championships = normalizeNarutoCell(cells[index + 8]);
			const averageExhibitionTime = normalizeNarutoCell(cells[index + 9]);
			const bestTime = normalizeNarutoCell(cells[index + 10]);

			if (
				!motorNo ||
				!isNarutoDecimal(twoRate) ||
				!isNarutoDecimal(winRate) ||
				!isNarutoInteger(firstCount) ||
				!isNarutoInteger(secondCount) ||
				!isNarutoInteger(thirdCount) ||
				!isNarutoInteger(starts) ||
				!isNarutoInteger(finals) ||
				!isNarutoInteger(championships) ||
				!isNarutoDecimal(averageExhibitionTime) ||
				!isNarutoBestTime(bestTime)
			) {
				continue;
			}

			const escape = normalizeNarutoCell(cells[index + 11] ?? "");
			const turn = normalizeNarutoCell(cells[index + 12] ?? "");
			const difference = normalizeNarutoCell(cells[index + 13] ?? "");
			const turnDifference = normalizeNarutoCell(cells[index + 14] ?? "");
			const comeFromBehind = normalizeNarutoCell(cells[index + 15] ?? "");
			const benefit = normalizeNarutoCell(cells[index + 16] ?? "");

			rows.push({
				motorNo,
				twoRate,
				winRate,
				firstCount,
				secondCount,
				thirdCount,
				starts,
				finals,
				championships,
				averageExhibitionTime,
				bestTime,
				decidingMoves: {
					escape: isNarutoInteger(escape) ? escape : "",
					turn: isNarutoInteger(turn) ? turn : "",
					difference: isNarutoInteger(difference) ? difference : "",
					turnDifference: isNarutoInteger(turnDifference) ? turnDifference : "",
					comeFromBehind: isNarutoInteger(comeFromBehind) ? comeFromBehind : "",
					benefit: isNarutoInteger(benefit) ? benefit : "",
				},
				source: NARUTO_SOURCE,
			});

			break;
		}
	});

	if (rows.length === 0) {
		const bodyText = normalizeNarutoCell($("body").text()).replace(/\s+/g, " ");
		const fallbackPattern =
			/(?:^|\s)(\d{1,3})\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]'[0-9]{2}"[0-9])(?:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+))?/g;

		let match = fallbackPattern.exec(bodyText);

		while (match) {
			rows.push({
				motorNo: normalizeNarutoMotorNo(match[1]),
				twoRate: match[2],
				winRate: match[3],
				firstCount: match[4],
				secondCount: match[5],
				thirdCount: match[6],
				starts: match[7],
				finals: match[8],
				championships: match[9],
				averageExhibitionTime: match[10],
				bestTime: match[11],
				decidingMoves: {
					escape: match[12] ?? "",
					turn: match[13] ?? "",
					difference: match[14] ?? "",
					turnDifference: match[15] ?? "",
					comeFromBehind: match[16] ?? "",
					benefit: match[17] ?? "",
				},
				source: NARUTO_SOURCE,
			});

			match = fallbackPattern.exec(bodyText);
		}
	}

	const uniqueRows = Array.from(new Map(rows.map((row) => [row.motorNo, row])).values());

	if (uniqueRows.length === 0) {
		console.log("[venue-extras debug] naruto motor text sample:", normalizeNarutoCell($("body").text()).slice(0, 800));
	}

	return uniqueRows;
}

function parseNarutoTideInfo(html, date) {
	const $ = load(html);
	const lines = readCleanLines($("body"));
	const bodyText = normalizeNarutoCell($("body").text()).replace(/\s+/g, " ");

	const targetDate = String(date ?? "")
		.replace(/^\d{4}-/, "")
		.replace("-", "/")
		.replace(/^0/, "")
		.replace("/0", "/");

	const targetDateWithZero = String(date ?? "")
		.replace(/^\d{4}-/, "")
		.replace("-", "/");

	const tideTableStart = bodyText.indexOf("日付 潮 干潮 満潮");
	const searchableText = tideTableStart >= 0 ? bodyText.slice(tideTableStart) : bodyText;
	const tideRows = Array.from(searchableText.matchAll(/(\d{1,2}\/\d{1,2})([月火水木金土日])([若中小長大]潮)(\d{1,2}:\d{2})(\d{1,2}:\d{2})/g));
	const bodyMatch = tideRows.find((match) => match[1] === targetDate || match[1] === targetDateWithZero);

	if (bodyMatch) {
		return {
			date: bodyMatch[1],
			dayLabel: bodyMatch[2],
			tideType: bodyMatch[3],
			lowTideTime: bodyMatch[4],
			highTideTime: bodyMatch[5],
			source: NARUTO_SOURCE,
		};
	}

	for (const line of lines) {
		const text = normalizeNarutoCell(line);

		if (!text.startsWith(targetDate) && !text.startsWith(targetDateWithZero)) {
			continue;
		}

		const match = text.match(/^(\d{1,2}\/\d{1,2})\s+(.+?)\s+(.+?)\s+(\d{1,2}:\d{2})\s+(\d{1,2}:\d{2})$/);

		if (!match) {
			continue;
		}

		return {
			date: match[1],
			dayLabel: match[2],
			tideType: match[3],
			lowTideTime: match[4],
			highTideTime: match[5],
			source: NARUTO_SOURCE,
		};
	}

	return null;
}

function parseNarutoWaterSurfaceInfo(html) {
	const $ = load(html);
	const lines = readCleanLines($("body")).map((line) => compactText(line));
	const bodyText = compactText(lines.join(" "));

	const surfaceSummary = [
		bodyText.includes("水質 海水") ? "水質：海水" : "",
		bodyText.includes("干満差 あり") ? "干満差：あり" : "",
		bodyText.includes("チルト角度") ? "チルト角度：-0.5 / 0 / 0.5 / 1 / 1.5 / 2 / 3" : "",
	]
		.filter(Boolean)
		.join(" / ");

	const waterPoint = bodyText.match(/形状がスタートラインから1マークへ向けて.+?コース不問で勝負できる面白いレース場です。/);
	const tidePoint = bodyText.match(/小鳴門海峡に面した海水の水面ですが.+?反対に下がっている時は断然乗りやすいです。/);
	const hanamichiPoint = bodyText.match(/バックストレッチの内側にすごく伸びる位置があって.+?舟券に絡んでくる展開もあります。/);
	const windPoint = bodyText.match(/基本的に、夏は向かい風.+?風が強い日は要注意です。/);

	const featureSummary = [waterPoint?.[0], tidePoint?.[0]]
		.filter(Boolean)
		.join(" ");

	const courseSummary = [hanamichiPoint?.[0], windPoint?.[0]]
		.filter(Boolean)
		.join(" ");

	if (!surfaceSummary && !featureSummary && !courseSummary) {
		return null;
	}

	return {
		surfaceSummary,
		featureSummary,
		courseSummary,
		source: NARUTO_SOURCE,
	};
}

function toNarutoRaceNo(raceNo) {
	return String(raceNo).padStart(2, "0");
}

function toNarutoDay(date) {
	return String(date ?? "").replaceAll("-", "");
}

function getNarutoRaceInfoCandidateUrls(date, raceNo) {
	const day = toNarutoDay(date);
	const race = String(raceNo);
	const racePadded = toNarutoRaceNo(raceNo);

	return [
		`https://www.n14.jp/`,
		`https://www.n14.jp/?race=${race}`,
		`https://www.n14.jp/?race_no=${race}`,
		`https://www.n14.jp/?rno=${race}`,
		`https://www.n14.jp/sp/index.php`,
		`https://www.n14.jp/sp/index.php?race=${race}`,
		`https://www.n14.jp/sp/index.php?race_no=${race}`,
		`https://www.n14.jp/sp/index.php?rno=${race}`,
		`https://www.n14.jp/sp/index.php?page=top&race=${race}`,
		`https://www.n14.jp/sp/index.php?page=top&race_no=${race}`,
		`https://www.n14.jp/modules/raceinfo/`,
		`https://www.n14.jp/modules/raceinfo/?race=${race}`,
		`https://www.n14.jp/modules/raceinfo/?race_no=${race}`,
		`https://www.n14.jp/modules/raceinfo/?rno=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index&race=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index&race_no=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index_raceinfo&race=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index_raceinfo&race_no=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index_beforeinfo&race=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index_beforeinfo&race_no=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index_beforeinfo&rno=${race}`,
		`https://www.n14.jp/modules/raceinfo/?page=index_beforeinfo&day=${day}&race=${racePadded}`,
	];
}

function isNarutoRaceInfoHtml(html) {
	const text = compactText(load(html)("body").text());

	return (
		text.includes("直前情報") &&
		(
			text.includes("オリジナル展示データ") ||
			text.includes("オリジナル展示") ||
			text.includes("部品交換") ||
			text.includes("スタート展示") ||
			text.includes("選手コメント")
		)
	);
}

async function debugNarutoRaceInfoUrl(date, raceNo) {
	const candidateUrls = getNarutoRaceInfoCandidateUrls(date, raceNo);

	for (const url of candidateUrls) {
		try {
			const html = await fetchHtml(url);
			const text = compactText(load(html)("body").text());

			const looksUsable = isNarutoRaceInfoHtml(html);

			console.log(
				`[venue-extras debug] naruto ${raceNo}R url check: ${looksUsable ? "MATCH" : "skip"} ${url}`,
			);

			if (looksUsable) {
				console.log(
					`[venue-extras debug] naruto ${raceNo}R page sample: ${text.slice(0, 900)}`,
				);

				return {
					url,
					html,
				};
			}
		} catch (error) {
			console.log(`[venue-extras debug] naruto ${raceNo}R url failed: ${url} / ${error.message}`);
		}

		await sleep(REQUEST_INTERVAL_MS);
	}

	console.log(`[venue-extras debug] naruto ${raceNo}R: no usable race info url found`);

	return null;
}

function parseNarutoTopFrameConfig(html) {
	const scriptText = load(html)("script")
		.toArray()
		.map((element) => load(html)(element).html() ?? "")
		.join("\n");

	const initDay = scriptText.match(/init_day\s*=\s*"(\d{8})"/)?.[1] ?? "";
	const initRace = scriptText.match(/init_race\s*=\s*"(\d{1,2})"/)?.[1] ?? "";

	return {
		initDay,
		initRace,
	};
}

function toNarutoYosouUrl({ day, raceNo, type }) {
	return `https://www.n14.jp/modules/yosou/${type}.php?day=${day}&race=${raceNo}&if=1`;
}

function toNarutoYosouUrlWithKind({ day, raceNo, type, kind }) {
	return `https://www.n14.jp/modules/yosou/${type}.php?day=${day}&race=${raceNo}&kind=${kind}&if=1`;
}

async function fetchNarutoActiveYosouDay() {
	try {
		const topHtml = await fetchHtml("https://www.n14.jp/");
		const frameConfig = parseNarutoTopFrameConfig(topHtml);

		return frameConfig.initDay || "";
	} catch (error) {
		console.warn(`[venue-extras] naruto active day failed: ${error.message}`);
		return "";
	}
}

function parseNarutoOriginalExhibitionBase(html) {
	const $ = load(html);
	const text = compactText($("body").text());

	const startIndex = text.indexOf("オリジナル展示データ");

	if (startIndex < 0) {
		return [];
	}

	const endCandidates = [
		text.indexOf("電気…", startIndex),
		text.indexOf("直前予想", startIndex),
		text.indexOf("提供：", startIndex),
	].filter((index) => index > startIndex);

	const endIndex = endCandidates.length ? Math.min(...endCandidates) : text.length;
	const sectionText = text.slice(startIndex, endIndex);

	const rows = [];
	const seenFrames = new Set();

	const prefecturePattern =
		"(北海道|青 森|岩 手|宮 城|秋 田|山 形|福 島|茨 城|栃 木|群 馬|埼 玉|千 葉|東 京|神奈川|新 潟|富 山|石 川|福 井|山 梨|長 野|岐 阜|静 岡|愛 知|三 重|滋 賀|京 都|大 阪|兵 庫|奈 良|和歌山|鳥 取|島 根|岡 山|広 島|山 口|徳 島|香 川|愛 媛|高 知|福 岡|佐 賀|長 崎|熊 本|大 分|宮 崎|鹿児島|沖 縄)";

	const profilePattern = new RegExp(
		`${prefecturePattern}\\/${prefecturePattern}\\/\\d{2}`,
	);

	const isIntegerValue = (value) => /^\d+$/.test(compactText(value));
	const isDecimalValue = (value) => /^[0-9]+(?:\.[0-9]+)?$/.test(compactText(value));
	const isTiltValue = (value) => {
		const normalized = compactText(value);
		return normalized === "-.-" || /^[+-]?[0-9]+(?:\.[0-9])?$/.test(normalized);
	};
	const isWeightAdjustmentValue = (value) => /^[+-]?[0-9]+(?:\.[0-9])$/.test(compactText(value));

	const rowPattern = /(?:^|\s)([1-6]\s+[AB]\d\/\d{4}.*?)(?=\s+[1-6]\s+[AB]\d\/\d{4}|$)/g;
	let match = rowPattern.exec(sectionText);

	while (match) {
		const rowText = compactText(match[1]);

		const headMatch = rowText.match(/^([1-6])\s+([AB]\d)\/(\d{4})(.+)$/);

		if (!headMatch) {
			match = rowPattern.exec(sectionText);
			continue;
		}

		const frameNo = Number.parseInt(headMatch[1], 10);

		if (!frameNo || seenFrames.has(frameNo)) {
			match = rowPattern.exec(sectionText);
			continue;
		}

		const bodyText = compactText(headMatch[4]);
		const profileMatch = profilePattern.exec(bodyText);

		if (!profileMatch) {
			match = rowPattern.exec(sectionText);
			continue;
		}

		const playerName = compactText(bodyText.slice(0, profileMatch.index));
		const profile = compactText(profileMatch[0]);
		const afterProfileText = compactText(
			bodyText.slice(profileMatch.index + profileMatch[0].length),
		);

		const afterProfileMatch = afterProfileText.match(/^([0-9]{2}\.[0-9])\s+(.+)$/);

		if (!afterProfileMatch) {
			match = rowPattern.exec(sectionText);
			continue;
		}

		const tokens = compactText(afterProfileMatch[2]).split(" ").filter(Boolean);

		let weightAdjustment = "";

		if (
			tokens.length >= 4 &&
			isWeightAdjustmentValue(tokens[0]) &&
			isIntegerValue(tokens[1]) &&
			isDecimalValue(tokens[2]) &&
			isTiltValue(tokens[3])
		) {
			weightAdjustment = tokens.shift() ?? "";
		}

		const motorNo = normalizeNarutoMotorNo(tokens.shift() ?? "");
		const motorTwoRate = compactText(tokens.shift() ?? "");
		const tilt = compactText(tokens.shift() ?? "");

		if (!playerName || !motorNo || !isDecimalValue(motorTwoRate) || !isTiltValue(tilt)) {
			match = rowPattern.exec(sectionText);
			continue;
		}

		const remainingTokens = tokens.map((token) => compactText(token)).filter(Boolean);
		const exhibitionEvaluationIndex = remainingTokens.findIndex((token) => /^[A-D]$/.test(token));

		const exhibitionEvaluation =
			exhibitionEvaluationIndex >= 0 ? remainingTokens[exhibitionEvaluationIndex] : "";

		const previousRaceInfo =
			exhibitionEvaluationIndex >= 0
				? remainingTokens.slice(0, exhibitionEvaluationIndex).join(" ")
				: remainingTokens.join(" ");

		const partsReplacement =
			exhibitionEvaluationIndex >= 0
				? remainingTokens.slice(exhibitionEvaluationIndex + 1).join(" ")
				: "";

		rows.push({
			frameNo,
			playerName,
			className: headMatch[2],
			registerNo: headMatch[3],
			profile,
			weight: afterProfileMatch[1],
			weightAdjustment,
			motorNo,
			motorTwoRate,
			tilt,
			previousRaceInfo,
			exhibitionEvaluation,
			partsReplacement,
			exhibitionTime: "",
			oneLapTime: "",
			turnTime: "",
			straightTime: "",
			memo: partsReplacement
				? `鳴門公式HP 直前情報から取得 / 部品交換: ${partsReplacement}`
				: "鳴門公式HP 直前情報から取得",
			source: NARUTO_SOURCE,
		});

		seenFrames.add(frameNo);
		match = rowPattern.exec(sectionText);
	}

	if (!rows.length) {
		console.log("[venue-extras debug] naruto original exhibition sample:", sectionText.slice(0, 900));
	}

	return rows
		.filter((row) => row.frameNo >= 1 && row.frameNo <= 6)
		.slice(0, 6)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseNarutoRacerIdentity($, cell) {
	const items = $(cell)
		.find("li")
		.map((_, item) => normalizeNarutoCell($(item).text()))
		.get()
		.filter(Boolean);

	const [classAndRegister = "", playerName = "", profile = ""] = items;
	const [className = "", registerNo = ""] = classAndRegister.split("/");

	return {
		className,
		registerNo,
		playerName,
		profile,
	};
}

function parseNarutoOriginalExhibitionTimes(html) {
	const $ = load(html);
	const rows = [];

	$("table tbody").each((_, tbody) => {
		const trList = $(tbody).find("tr");

		for (let index = 0; index < trList.length; index += 2) {
			const firstCells = $(trList[index]).children("th, td").toArray();
			const secondCells = index + 1 < trList.length
				? $(trList[index + 1]).children("th, td").toArray()
				: [];

			if (firstCells.length < 8) {
				continue;
			}

			const frameNo = parseFrameNo(normalizeNarutoCell($(firstCells[0]).text()));
			if (!frameNo) {
				continue;
			}

			const identity = parseNarutoRacerIdentity($, firstCells[1]);
			if (!identity.playerName) {
				continue;
			}

			rows.push({
				frameNo,
				...identity,
				weight: normalizeNarutoCell($(firstCells[2]).text()),
				weightAdjustment: secondCells.length ? normalizeNarutoCell($(secondCells[0]).text()) : "",
				tilt: normalizeNarutoCell($(firstCells[3]).text()),
				exhibitionTime: normalizeNarutoCell($(firstCells[4]).text()),
				oneLapTime: normalizeNarutoCell($(firstCells[5]).text()),
				turnTime: normalizeNarutoCell($(firstCells[6]).text()),
				straightTime: normalizeNarutoCell($(firstCells[7]).text()),
				source: NARUTO_SOURCE,
			});
		}
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function mergeNarutoOriginalExhibitionRows(baseRows, timeRows) {
	const usedTimeIndexes = new Set();
	const mergedRows = baseRows.map((baseRow) => {
		const matchedIndex = timeRows.findIndex((timeRow, index) => {
			if (usedTimeIndexes.has(index)) {
				return false;
			}

			return (
				(timeRow.frameNo && timeRow.frameNo === baseRow.frameNo)
				|| (timeRow.registerNo && baseRow.registerNo && timeRow.registerNo === baseRow.registerNo)
				|| (
					timeRow.playerName
					&& baseRow.playerName
					&& normalizeNarutoCell(timeRow.playerName) === normalizeNarutoCell(baseRow.playerName)
				)
			);
		});

		if (matchedIndex < 0) {
			return baseRow;
		}

		usedTimeIndexes.add(matchedIndex);
		const timeRow = timeRows[matchedIndex];

		return {
			...timeRow,
			...baseRow,
			weight: timeRow.weight || baseRow.weight,
			weightAdjustment: timeRow.weightAdjustment || baseRow.weightAdjustment,
			tilt: timeRow.tilt || baseRow.tilt,
			exhibitionTime: timeRow.exhibitionTime || baseRow.exhibitionTime,
			oneLapTime: timeRow.oneLapTime || baseRow.oneLapTime,
			turnTime: timeRow.turnTime || baseRow.turnTime,
			straightTime: timeRow.straightTime || baseRow.straightTime,
			source: NARUTO_SOURCE,
		};
	});

	for (const [index, timeRow] of timeRows.entries()) {
		if (usedTimeIndexes.has(index)) {
			continue;
		}

		mergedRows.push({
			frameNo: timeRow.frameNo,
			playerName: timeRow.playerName,
			className: timeRow.className,
			registerNo: timeRow.registerNo,
			profile: timeRow.profile,
			weight: timeRow.weight,
			weightAdjustment: timeRow.weightAdjustment,
			motorNo: "",
			motorTwoRate: "",
			tilt: timeRow.tilt,
			previousRaceInfo: "",
			exhibitionEvaluation: "",
			partsReplacement: "",
			exhibitionTime: timeRow.exhibitionTime,
			oneLapTime: timeRow.oneLapTime,
			turnTime: timeRow.turnTime,
			straightTime: timeRow.straightTime,
			memo: "鳴門公式HP オリジナル展示データから取得",
			source: NARUTO_SOURCE,
		});
	}

	return mergedRows
		.filter((row) => row.frameNo >= 1 && row.frameNo <= 6)
		.sort((left, right) => left.frameNo - right.frameNo);
}

function parseNarutoFrameHistory(html) {
	const $ = load(html);
	const rows = [];

	$("table tbody").each((_, tbody) => {
		const trList = $(tbody).find("tr");
		if (trList.length < 2) {
			return;
		}

		const firstCells = $(trList[0]).children("th, td").toArray();
		const secondCells = $(trList[1]).children("th, td").toArray();

		if (firstCells.length < 6) {
			return;
		}

		const frameNo = parseFrameNo(normalizeNarutoCell($(firstCells[0]).text()));
		if (!frameNo) {
			return;
		}

		const identity = parseNarutoRacerIdentity($, firstCells[1]);
		if (!identity.playerName) {
			return;
		}

		rows.push({
			frameNo,
			...identity,
			courseHistory: firstCells.slice(3, -3).map((cell) => normalizeNarutoCell($(cell).text())),
			finishHistory: secondCells.slice(1).map((cell) => normalizeNarutoCell($(cell).text())),
			frameWinRate: normalizeNarutoCell($(firstCells[firstCells.length - 3]).text()),
			frameAverageStart: normalizeNarutoCell($(firstCells[firstCells.length - 2]).text()),
			frameStartOrder: normalizeNarutoCell($(firstCells[firstCells.length - 1]).text()),
			source: NARUTO_SOURCE,
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseNarutoRecentPerformance(html) {
	const $ = load(html);
	const rows = [];

	$("table tbody").each((_, tbody) => {
		const trList = $(tbody).find("tr");
		if (trList.length < 2) {
			return;
		}

		for (let rowIndex = 0; rowIndex + 1 < trList.length; rowIndex += 2) {
			const firstCells = $(trList[rowIndex]).children("th, td").toArray();
			const secondCells = $(trList[rowIndex + 1]).children("th, td").toArray();

			if (firstCells.length < 5) {
				continue;
			}

			const frameNo = parseFrameNo(normalizeNarutoCell($(firstCells[0]).text()));
			if (!frameNo) {
				continue;
			}

			const identity = parseNarutoRacerIdentity($, firstCells[1]);
			if (!identity.playerName) {
				continue;
			}

			const histories = firstCells.slice(2).map((cell, index) => ({
				label: normalizeNarutoCell($(cell).text()),
				results: normalizeNarutoCell($(secondCells[index]).text()),
			})).filter((history) => history.label || history.results);

			rows.push({
				frameNo,
				...identity,
				histories,
				source: NARUTO_SOURCE,
			});
		}
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseNarutoScoreRateGuide(html) {
	const $ = load(html);
	const table = $("table.par-table01").first().get(0) ?? findTableByKeywords($, ["得点率", "順位", "1着", "6着"]);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table)
		.find("tbody tr")
		.each((_, rowElement) => {
			const cells = $(rowElement).children("td,th").toArray();
			if (cells.length < 11) {
				return;
			}

			const frameNo = parseFrameNo(normalizeNarutoCell($(cells[0]).text()));
			if (!frameNo) {
				return;
			}

			const identity = parseNarutoRacerIdentity($, cells[1]);
			rows.push({
				frameNo,
				registrationNo: identity.registerNo,
				playerName: identity.playerName,
				className: identity.className,
				averageStart: "",
				winRate: "",
				secondRate: "",
				localWinRate: "",
				localSecondRate: "",
				motorNo: "",
				motorSecondRate: "",
				scoreRate: normalizeNarutoCell($(cells[2]).text()),
				scoreRank: normalizeNarutoCell($(cells[3]).text()),
				scoreAfterFirst: normalizeNarutoCell($(cells[4]).text()),
				scoreAfterSecond: normalizeNarutoCell($(cells[5]).text()),
				scoreAfterThird: normalizeNarutoCell($(cells[6]).text()),
				scoreAfterFourth: normalizeNarutoCell($(cells[7]).text()),
				scoreAfterFifth: normalizeNarutoCell($(cells[8]).text()),
				scoreAfterSixth: normalizeNarutoCell($(cells[9]).text()),
				scoreBorderMemo: normalizeNarutoCell($(cells[10]).text()),
				source: NARUTO_SOURCE,
			});
		});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseNarutoSectionResults(html) {
	const $ = load(html);
	const table = $("table.par-table01.table1.group").first().get(0) ?? findTableByKeywords($, ["節間成績", "ST", "着"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex + 3 < trList.length; rowIndex += 4) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		const secondCells = $(trList[rowIndex + 1]).children("td,th").toArray();
		const thirdCells = $(trList[rowIndex + 2]).children("td,th").toArray();
		const fourthCells = $(trList[rowIndex + 3]).children("td,th").toArray();
		const frameNo = parseFrameNo(normalizeNarutoCell($(firstCells[0]).text()));

		if (!frameNo) {
			continue;
		}

		const raceNumbers = firstCells.slice(3).map((cell) => normalizeNarutoCell($(cell).text())).slice(0, 12);
		const courses = secondCells.slice(1).map((cell) => normalizeNarutoCell($(cell).text())).slice(0, 12);
		const startTimings = thirdCells.slice(1).map((cell) => normalizeNarutoCell($(cell).text())).slice(0, 12);
		const finishOrders = fourthCells.slice(1).map((cell) => normalizeNarutoCell($(cell).text())).slice(0, 12);
		const sectionResults = raceNumbers
			.map((raceNo, index) => ({
				raceNo,
				course: courses[index] ?? "",
				startTiming: startTimings[index] ?? "",
				finishOrder: finishOrders[index] ?? "",
			}))
			.filter((item) => item.raceNo && item.raceNo !== "-")
			.map((item) => `${item.raceNo}R ${item.course && item.course !== "-" ? `${item.course}コース` : ""} ${item.startTiming && item.startTiming !== "-" ? `ST${item.startTiming}` : ""} ${item.finishOrder && item.finishOrder !== "-" ? `${item.finishOrder}着` : ""}`.replace(/\s+/g, " ").trim())
			.join(" / ");

		rows.push({
			frameNo,
			sectionResults,
			source: NARUTO_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseNarutoAbilityIndex(html) {
	const $ = load(html);
	const table = $("table.par-table01.nouryoku").first().get(0) ?? findTableByKeywords($, ["能力指数", "能力値", "枠番相性", "スタート力"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tbody tr").toArray();

	for (let rowIndex = 0; rowIndex + 1 < trList.length; rowIndex += 2) {
		const firstCells = $(trList[rowIndex]).children("td,th").toArray();
		if (firstCells.length < 5) {
			continue;
		}

		const frameNo = parseFrameNo(normalizeNarutoCell($(firstCells[0]).text()));
		if (!frameNo) {
			continue;
		}

		rows.push({
			frameNo,
			abilityValue: normalizeNarutoCell($(firstCells[2]).text()),
			frameCompatibility: normalizeNarutoCell($(firstCells[3]).text()),
			startPower: normalizeNarutoCell($(firstCells[4]).text()),
			source: NARUTO_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

async function fetchNarutoRacerPerformance({ day, raceNo }) {
	const urls = [0, 1, 2].map((kind) =>
		toNarutoYosouUrlWithKind({
			day,
			raceNo,
			type: "group-racer-data",
			kind,
		}),
	);

	const results = await Promise.allSettled(urls.map((url) => fetchHtml(url)));

	const byFramePast10 = results[0]?.status === "fulfilled"
		? parseNarutoFrameHistory(results[0].value)
		: [];
	const narutoRecent = results[1]?.status === "fulfilled"
		? parseNarutoRecentPerformance(results[1].value)
		: [];
	const nationalRecent = results[2]?.status === "fulfilled"
		? parseNarutoRecentPerformance(results[2].value)
		: [];

	if (!byFramePast10.length && !narutoRecent.length && !nationalRecent.length) {
		return null;
	}

	return {
		byFramePast10,
		narutoRecent,
		nationalRecent,
	};
}

async function fetchNarutoRaceExtra({ day, raceNo }) {
	const cyokuzenUrl = toNarutoYosouUrl({
		day,
		raceNo,
		type: "group-cyokuzen",
	});
	const originalDataUrl = toNarutoYosouUrlWithKind({
		day,
		raceNo,
		type: "group-cyokuzen",
		kind: 2,
	});
	const scoreUrl = toNarutoYosouUrl({
		day,
		raceNo,
		type: "tokuhayami",
	});
	const sectionUrl = toNarutoYosouUrlWithKind({
		day,
		raceNo,
		type: "group-syussou",
		kind: 1,
	});
	const abilityUrl = toNarutoYosouUrlWithKind({
		day,
		raceNo,
		type: "group-syussou",
		kind: 3,
	});

	try {
		const settled = await Promise.allSettled([
			fetchHtml(cyokuzenUrl),
			fetchHtml(originalDataUrl),
			fetchNarutoRacerPerformance({ day, raceNo }),
			fetchHtml(scoreUrl),
			fetchHtml(sectionUrl),
			fetchHtml(abilityUrl),
		]);
		const cyokuzenHtml = settled[0]?.status === "fulfilled" ? settled[0].value : "";
		const originalDataHtml = settled[1]?.status === "fulfilled" ? settled[1].value : "";
		const narutoRacerPerformance = settled[2]?.status === "fulfilled"
			? settled[2].value
			: null;
		const scoreHtml = settled[3]?.status === "fulfilled" ? settled[3].value : "";
		const sectionHtml = settled[4]?.status === "fulfilled" ? settled[4].value : "";
		const abilityHtml = settled[5]?.status === "fulfilled" ? settled[5].value : "";

		const originalExhibition = mergeNarutoOriginalExhibitionRows(
			cyokuzenHtml ? parseNarutoOriginalExhibitionBase(cyokuzenHtml) : [],
			originalDataHtml ? parseNarutoOriginalExhibitionTimes(originalDataHtml) : [],
		);
		const abilityIndex = abilityHtml ? parseNarutoAbilityIndex(abilityHtml) : [];
		const sectionResultsByFrame = new Map(
			(sectionHtml ? parseNarutoSectionResults(sectionHtml) : []).map((row) => [row.frameNo, row.sectionResults]),
		);
		const scoreQuickLook = scoreHtml
			? parseNarutoScoreRateGuide(scoreHtml).map((row) => ({
				...row,
				sectionResults: sectionResultsByFrame.get(row.frameNo) ?? "",
			}))
			: [];
		const officialBeforeInfo = scoreQuickLook.length > 0
			? {
				status: "available",
				source: NARUTO_SOURCE,
				scoreQuickLook,
			}
			: null;

		if (!originalExhibition.length && !narutoRacerPerformance && !officialBeforeInfo && !abilityIndex.length) {
			console.log(`[venue-extras] naruto ${raceNo}R: no official rows yet`);
			return {
				raceNo,
				originalExhibition: [],
				narutoRacerPerformance: null,
				officialBeforeInfo: null,
				abilityIndex: [],
			};
		}

		console.log(
			`[venue-extras] naruto ${raceNo}R: ${originalExhibition.length} original rows${narutoRacerPerformance ? " + racer performance" : ""}${officialBeforeInfo ? ` + score ${scoreQuickLook.length}` : ""}${abilityIndex.length ? ` + ability ${abilityIndex.length}` : ""}`,
		);

		return {
			raceNo,
			originalExhibition,
			narutoRacerPerformance,
			officialBeforeInfo,
			abilityIndex,
		};
	} catch (error) {
		console.warn(`[venue-extras] naruto ${raceNo}R official extras failed: ${error.message}`);

		return {
			raceNo,
			originalExhibition: [],
			narutoRacerPerformance: null,
			officialBeforeInfo: null,
			abilityIndex: [],
		};
	}
}

function createNarutoRaceMotorSummary(race, motorData) {
	const racers = Array.isArray(race?.racers) ? race.racers : [];

	return racers
		.map((racer) => {
			const frameNo = Number(racer?.frameNo ?? racer?.frame ?? racer?.boatNumber);
			const motorNo = normalizeNarutoMotorNo(racer?.motorNo ?? racer?.motorNumber);
			const motor = motorData.find((item) => item.motorNo === motorNo);

			if (!frameNo || !motorNo || !motor) {
				return null;
			}

			const decidingMoves = motor.decidingMoves
				? `逃げ${motor.decidingMoves.escape || 0} / まくり${motor.decidingMoves.turn || 0} / 差し${motor.decidingMoves.difference || 0} / まくり差し${motor.decidingMoves.turnDifference || 0}`
				: "";

			return {
				frameNo,
				motorNo,
				previousUser: `モーター${motor.motorNo}`,
				recentResults: `2連率 ${motor.twoRate}% / 勝率 ${motor.winRate} / 平均展示 ${motor.averageExhibitionTime}`,
				motorGrade: normalizeNarutoMotorGrade(motor.twoRate),
				comment: `鳴門公式モーターデータ：1着${motor.firstCount} / 2着${motor.secondCount} / 3着${motor.thirdCount} / 出走${motor.starts} / 優出${motor.finals} / 優勝${motor.championships} / 最高${motor.bestTime}${decidingMoves ? ` / ${decidingMoves}` : ""}`,
				source: NARUTO_SOURCE,
			};
		})
		.filter(Boolean)
		.sort((left, right) => left.frameNo - right.frameNo);
}

async function createNarutoVenue(feed, date) {
	const narutoVenue = findVenue(feed, NARUTO_VENUE_NAME);

	if (!narutoVenue) {
		console.log("[venue-extras] naruto: not held today");
		return null;
	}

	try {
		const [motorHtml, tideHtml, waterSurfaceHtml] = await Promise.all([
			fetchHtml(NARUTO_MOTOR_DATA_URL),
			fetchHtml(NARUTO_TIDE_URL),
			fetchHtml(NARUTO_WATER_SURFACE_URL),
		]);

		const motorData = parseNarutoMotorData(motorHtml);
		const tideInfo = parseNarutoTideInfo(tideHtml, date);
		const waterSurfaceInfo = parseNarutoWaterSurfaceInfo(waterSurfaceHtml);
		const races = getRaceList(narutoVenue);
		const raceExtras = [];
		const activeYosouDay = await fetchNarutoActiveYosouDay();
		const yosouDay = activeYosouDay || toNarutoDay(date);

		if (activeYosouDay && activeYosouDay !== toNarutoDay(date)) {
			console.log(`[venue-extras] naruto: active yosou day ${activeYosouDay} differs from feed date ${toNarutoDay(date)}`);
		}

		for (const race of races) {
			const motorSummary = createNarutoRaceMotorSummary(race, motorData);
			const raceOfficialExtra = await fetchNarutoRaceExtra({
				day: yosouDay,
				raceNo: race.raceNo,
			});

			const originalExhibition = raceOfficialExtra?.originalExhibition ?? [];
			const narutoRacerPerformance = raceOfficialExtra?.narutoRacerPerformance ?? null;
			const officialBeforeInfo = raceOfficialExtra?.officialBeforeInfo ?? null;
			const abilityIndex = raceOfficialExtra?.abilityIndex ?? [];

			if (!motorSummary.length && !originalExhibition.length && !narutoRacerPerformance && !officialBeforeInfo && !abilityIndex.length && !tideInfo && !waterSurfaceInfo) {
				continue;
			}

			raceExtras.push({
				raceNo: race.raceNo,
				status: "available",
				source: NARUTO_SOURCE,
				sourceType: "official-venue-motor-tide-water-cyokuzen",
				officialBeforeInfo,
				abilityIndex,
				originalExhibition,
				narutoRacerPerformance,
				motorSummary,
				tideInfo,
				waterSurfaceInfo,
			});

			await sleep(REQUEST_INTERVAL_MS);
		}

		if (!raceExtras.length) {
			console.log("[venue-extras] naruto: held today, but no venue rows are available yet");

			return {
				venueCode: String(narutoVenue.venueCode ?? "14"),
				venueName: NARUTO_VENUE_NAME,
				source: NARUTO_SOURCE,
				isAvailable: false,
				status: "waiting-naruto-data",
				note: "鳴門公式HPの会場独自データ照合がまだできませんでした。",
				races: [],
			};
		}

		const narutoCyokuzenRaceCount = raceExtras.filter((raceExtra) =>
	Array.isArray(raceExtra.originalExhibition) && raceExtra.originalExhibition.length > 0,
).length;

console.log(
	`[venue-extras] naruto: ${raceExtras.length} races + ${motorData.length} motor rows${tideInfo ? " + tide" : ""}${waterSurfaceInfo ? " + water surface" : ""}${narutoCyokuzenRaceCount ? ` + ${narutoCyokuzenRaceCount} cyokuzen races` : ""}`,
);

		return {
			venueCode: String(narutoVenue.venueCode ?? "14"),
			venueName: NARUTO_VENUE_NAME,
			source: NARUTO_SOURCE,
			isAvailable: true,
			note: "鳴門公式HPのモーターデータ・潮見表・水面特性から、会場独自データを取得",
			tideInfo,
			waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] naruto failed: ${error.message}`);

		return {
			venueCode: String(narutoVenue.venueCode ?? "14"),
			venueName: NARUTO_VENUE_NAME,
			source: NARUTO_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `鳴門公式HPの取得に失敗しました: ${error.message}`,
			races: [],
		};
	}
}

function normalizeTokonameCell(value) {
	return compactText(value).replace(/\s+/g, " ");
}

function readTokonameTableRows(html, tableIndex = 0) {
	if (!html) {
		return [];
	}

	const $ = load(html);
	const table = $("table").eq(tableIndex);
	if (!table.length) {
		return [];
	}

	const rows = [];
	table.find("> tbody > tr, > tr").each((_, row) => {
		const cells = $(row)
			.children("th,td")
			.map((__, cell) => normalizeTokonameCell($(cell).text()))
			.get();
		if (cells.length && cells.some(Boolean)) {
			rows.push(cells);
		}
	});

	return rows;
}

function parseTokonameScoreRateGuide(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 10 || !/^\d+$/.test(cells[2] ?? "")) {
			return [];
		}

		return [{
			scoreRank: cells[0] ?? "",
			className: cells[1] ?? "",
			registrationNo: cells[2] ?? "",
			playerName: cells[3] ?? "",
			branch: cells[4] ?? "",
			scoreRate: cells[5] ?? "",
			score: cells[6] ?? "",
			deduction: cells[7] ?? "",
			starts: cells[8] ?? "",
			sectionResults: cells[9] ?? "",
			raceSchedule: [cells[10], cells[11]].filter(Boolean).join(" / "),
			note: cells[12] ?? "",
			source: TOKONAME_SOURCE,
		}];
	});
}

function parseTokonameTimerank(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 10 || !/^\d+$/.test(cells[1] ?? "")) {
			return [];
		}

		return [{
			rank: cells[0] ?? "",
			registrationNo: cells[1] ?? "",
			playerName: cells[2] ?? "",
			className: cells[3] ?? "",
			branch: cells[4] ?? "",
			motorNo: cells[5] ?? "",
			motorSecondRate: cells[6] ?? "",
			boatNo: cells[7] ?? "",
			boatSecondRate: cells[8] ?? "",
			preinspectionTime: cells[9] ?? "",
			source: TOKONAME_SOURCE,
		}];
	});
}

function parseTokonameMotorData(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 7 || !/^\d+$/.test(cells[2] ?? "")) {
			return [];
		}

		return [{
			rank: cells[0] ?? "",
			previousRank: cells[1] ?? "",
			motorNo: cells[2] ?? "",
			motorSecondRate: cells[3] ?? "",
			motorWinRate: cells[4] ?? "",
			finals: cells[5] ?? "",
			championships: cells[6] ?? "",
			source: TOKONAME_SOURCE,
		}];
	});
}

function parseTokonameBoatData(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 11 || !/^\d+$/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			boatNo: cells[0] ?? "",
			sets: cells[1] ?? "",
			boatSecondRate: cells[2] ?? "",
			boatWinRate: cells[3] ?? "",
			accidentRate: cells[4] ?? "",
			firstCount: cells[5] ?? "",
			secondCount: cells[6] ?? "",
			thirdCount: cells[7] ?? "",
			starts: cells[8] ?? "",
			finals: cells[9] ?? "",
			championships: cells[10] ?? "",
			source: TOKONAME_SOURCE,
		}];
	});
}

function parseTokonameCourseResults(html) {
	const rows = readTokonameTableRows(html);
	const results = [];
	let currentFrameNo = null;
	let currentPlayerName = "";

	for (const cells of rows) {
		if (cells.length >= 11) {
			const maybeFrameNo = parseFrameNo(cells[0]);
			if (maybeFrameNo && cells[1] && /^\d+$/.test(cells[2] ?? "")) {
				currentFrameNo = maybeFrameNo;
				currentPlayerName = cells[1];
				results.push({
					frameNo: currentFrameNo,
					playerName: currentPlayerName,
					course: cells[2] ?? "",
					entryRate: cells[3] ?? "",
					averageStart: cells[4] ?? "",
					firstRate: cells[5] ?? "",
					secondRate: cells[6] ?? "",
					thirdRate: cells[7] ?? "",
					fourthRate: cells[8] ?? "",
					fifthRate: cells[9] ?? "",
					sixthRate: cells[10] ?? "",
					source: TOKONAME_SOURCE,
				});
				continue;
			}
		}

		if (currentFrameNo && cells.length >= 9 && /^\d+$/.test(cells[0] ?? "")) {
			results.push({
				frameNo: currentFrameNo,
				playerName: currentPlayerName,
				course: cells[0] ?? "",
				entryRate: cells[1] ?? "",
				averageStart: cells[2] ?? "",
				firstRate: cells[3] ?? "",
				secondRate: cells[4] ?? "",
				thirdRate: cells[5] ?? "",
				fourthRate: cells[6] ?? "",
				fifthRate: cells[7] ?? "",
				sixthRate: cells[8] ?? "",
				source: TOKONAME_SOURCE,
			});
		}
	}

	return results;
}

function parseTokonameSectionResults(html) {
	const rows = readTokonameTableRows(html);
	return rows.flatMap((cells) => {
		const frameNo = parseFrameNo(cells[0]);
		if (!frameNo || cells.length < 3) {
			return [];
		}

		return [{
			frameNo,
			playerName: cells[1] ?? "",
			results: cells.slice(2).filter(Boolean),
			sectionResults: cells.slice(2).filter(Boolean).join(" / "),
			source: TOKONAME_SOURCE,
		}];
	});
}

function parseTokonameCurrentYosouContext(html, fallbackDate) {
	const feedDay = compactText(fallbackDate).replaceAll("-", "");
	const topDay = compactText(html?.match(/init_day\s*=\s*["'](\d{8})["']/)?.[1] ?? "");
	const day = feedDay || topDay;
	const hasCyokuzenFrame = String(html ?? "").includes("group-cyokuzen");

	return {
		day,
		hasCyokuzenFrame,
	};
}

function toTokonameOriginalExhibitionUrl(day, raceNo) {
	const params = new URLSearchParams({
		day,
		race: String(Number(raceNo)),
		kind: "2",
		if: "1",
	});
	return `${TOKONAME_YOSOU_BASE_URL}?${params.toString()}`;
}

function parseTokonamePlayerCell($, cell) {
	const classAndRegistration = normalizeTokonameCell($(cell).find(".com-toban").text());
	const [className = "", registrationNo = ""] = classAndRegistration.split("/").map((part) => normalizeTokonameCell(part));
	const playerName = normalizeTokonameCell($(cell).find(".com-rname").text());
	const profileParts = normalizeTokonameCell($(cell).find(".com-subinfo").text()).split("/").map((part) => normalizeTokonameCell(part));

	return {
		className,
		registrationNo,
		playerName,
		branch: profileParts[0] ?? "",
		hometown: profileParts[1] ?? "",
		age: profileParts[2] ?? "",
	};
}

function parseTokonameOriginalExhibition(html, sourceUrl) {
	if (!html) {
		return [];
	}

	const $ = load(html);
	const table = findTableByKeywords($, ["\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf", "\u4e00\u5468", "\u307e\u308f\u308a\u8db3", "\u76f4\u7dda"])
		?? findTableByKeywords($, ["\u4e00\u5468", "\u307e\u308f\u308a\u8db3", "\u76f4\u7dda"])
		?? $("table").toArray().find((candidate) =>
			$(candidate).find(".col6").length > 0 &&
			$(candidate).find(".col7").length > 0 &&
			$(candidate).find(".col8").length > 0
		);

	if (!table) {
		return [];
	}

	const rows = [];
	$(table).find("tbody tr, tr").each((_, row) => {
		const frameNo = parseFrameNo($(row).children("td.col1, th.col1").first().text());
		if (!frameNo) {
			return;
		}

		const player = parseTokonamePlayerCell($, $(row).children(".col2").first());
		const adjustmentRow = $(row).next("tr");
		const weight = normalizeTokonameCell($(row).children(".col3").first().text());
		const adjustment = normalizeTokonameCell(adjustmentRow.children(".col3").first().text());
		const tilt = normalizeTokonameCell($(row).children(".col4").first().text());
		const exhibitionTime = normalizeTokonameCell($(row).children(".col5").first().text());
		const oneLapTime = normalizeTokonameCell($(row).children(".col6").first().text());
		const turnTime = normalizeTokonameCell($(row).children(".col7").first().text());
		const straightTime = normalizeTokonameCell($(row).children(".col8").first().text());

		rows.push({
			frameNo,
			className: player.className,
			registrationNo: player.registrationNo,
			registerNo: player.registrationNo,
			playerName: player.playerName,
			racerName: player.playerName,
			branch: player.branch,
			hometown: player.hometown,
			age: player.age,
			weight,
			weightAdjustment: adjustment,
			adjustment,
			tilt,
			exhibitionTime,
			oneLapTime,
			lapTime: oneLapTime,
			turnTime,
			straightTime,
			exhibitionEvaluation: "",
			memo: "\u5e38\u6ed1\u516c\u5f0f\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf",
			note: "\u5e38\u6ed1\u516c\u5f0f\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf",
			source: sourceUrl,
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseTokonameWaterSurfaceInfo(html) {
	if (!html) {
		return null;
	}

	const $ = load(html);
	const firstTable = readTokonameTableRows(html, 0);
	const courseArrivalRows = readTokonameTableRows(html, 1).flatMap((cells) => {
		if (cells.length < 12 || !/^\d+$/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			course: cells[0] ?? "",
			firstRate: cells[1] ?? "",
			secondRate: cells[2] ?? "",
			thirdRate: cells[3] ?? "",
			fourthRate: cells[4] ?? "",
			fifthRate: cells[5] ?? "",
			sixthRate: cells[6] ?? "",
			escape: cells[7] ?? "",
			turn: cells[8] ?? "",
			difference: cells[9] ?? "",
			turnDifference: cells[10] ?? "",
			comeFromBehind: cells[11] ?? "",
			benefit: cells[12] ?? "",
		}];
	});
	const frameCourseRows = readTokonameTableRows(html, 2).flatMap((cells) => {
		if (cells.length < 7 || !/^\d+$/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			frameNo: Number.parseInt(cells[0], 10),
			course1: cells[1] ?? "",
			course2: cells[2] ?? "",
			course3: cells[3] ?? "",
			course4: cells[4] ?? "",
			course5: cells[5] ?? "",
			course6: cells[6] ?? "",
		}];
	});
	const waterQuality = firstTable[1]?.[0] ?? "";
	const waterLevel = firstTable[1]?.[1] ?? "";
	const tiltTrend = firstTable[3]?.[0] ?? "";
	const featureSummary = firstTable[3]?.[1] ?? "";
	const bodyText = normalizeTokonameCell($("body").text());
	const surfaceSummary = [
		waterQuality ? `\u6c34\u8cea: ${waterQuality}` : "",
		waterLevel ? `\u6d41\u308c/\u6c34\u4f4d: ${waterLevel}` : "",
		tiltTrend ? `\u30c1\u30eb\u30c8: ${tiltTrend}` : "",
	].filter(Boolean).join(" / ");
	const courseSummary = [
		courseArrivalRows.length ? "\u30b3\u30fc\u30b9\u5225\u5165\u7740\u7387/\u6c7a\u307e\u308a\u624b\u3042\u308a" : "",
		frameCourseRows.length ? "\u67a0\u756a\u5225\u30b3\u30fc\u30b9\u53d6\u5f97\u7387\u3042\u308a" : "",
		bodyText.includes("\u5b63\u7bc0\u5225\u30b3\u30fc\u30b9\u30c7\u30fc\u30bf") ? "\u5b63\u7bc0\u5225\u30b3\u30fc\u30b9\u30c7\u30fc\u30bf\u3042\u308a" : "",
	].filter(Boolean).join(" / ");

	return {
		surfaceSummary,
		featureSummary,
		courseSummary,
		waterQuality,
		waterLevelChange: waterLevel,
		tiltTrend,
		courseArrivalRates: courseArrivalRows,
		frameCourseRates: frameCourseRows,
		source: TOKONAME_SOURCE,
		sourceUrl: TOKONAME_WATER_SURFACE_URL,
	};
}

function toAshiyaRaceIndexUrl(date) {
	const day = compactText(date).replaceAll("-", "");
	return day ? `${ASHIYA_RACE_INDEX_URL}&targetday=${day}` : ASHIYA_RACE_INDEX_URL;
}

function toAshiyaCourseUrl(raceNo) {
	return `${ASHIYA_COURSE_URL}&race=${Number(raceNo)}`;
}

function toAshiyaMotorHistoryUrl(motorNo) {
	const params = new URLSearchParams({
		page: "index_motor_histdtl",
		motor_no: compactText(motorNo),
		select: "4",
	});
	return `https://www.boatrace-ashiya.com/modules/datafile/?${params.toString()}`;
}

function normalizeAshiyaName(value) {
	return compactText(value).replace(/\s+/g, "");
}

function parseAshiyaRaceIndex(html) {
	const rowsByRaceNo = new Map();
	for (const cells of readTokonameTableRows(html)) {
		const raceNo = Number.parseInt(String(cells[0] ?? "").replace(/[^\d]/g, ""), 10);
		if (!Number.isFinite(raceNo) || raceNo < 1 || raceNo > 12 || cells.length < 7) {
			continue;
		}

		rowsByRaceNo.set(raceNo, cells.slice(1, 7).map((playerName, index) => ({
			frameNo: index + 1,
			playerName: compactText(playerName),
			source: ASHIYA_SOURCE,
		})));
	}

	return rowsByRaceNo;
}

function parseAshiyaTimerank(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 9 || !/^\d+$/.test(cells[1] ?? "")) {
			return [];
		}

		return [{
			rank: cells[0] ?? "",
			registrationNo: cells[1] ?? "",
			playerName: cells[2] ?? "",
			className: cells[3] ?? "",
			motorNo: cells[4] ?? "",
			motorSecondRate: cells[5] ?? "",
			boatNo: cells[6] ?? "",
			boatSecondRate: cells[7] ?? "",
			preinspectionTime: cells[8] ?? "",
			source: ASHIYA_SOURCE,
		}];
	});
}

function parseAshiyaScoreRateGuide(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 9 || !/^\d+$/.test(cells[1] ?? "")) {
			return [];
		}

		return [{
			scoreRank: cells[0] ?? "",
			registrationNo: cells[1] ?? "",
			playerName: cells[2] ?? "",
			className: cells[3] ?? "",
			scoreRate: cells[4] ?? "",
			score: cells[5] ?? "",
			deduction: cells[6] ?? "",
			starts: cells[7] ?? "",
			sectionResults: cells[8] ?? "",
			remarks: cells[9] ?? "",
			source: ASHIYA_SOURCE,
		}];
	});
}

function parseAshiyaRacerComments(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 4 || !/^\d+$/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			registrationNo: cells[0] ?? "",
			playerName: cells[1] ?? "",
			className: cells[2] ?? "",
			comment: cells[3] ?? "",
			source: ASHIYA_SOURCE,
		}];
	});
}

function parseAshiyaMotorData(html) {
	return readTokonameTableRows(html, 0).flatMap((cells) => {
		if (cells.length < 7 || !/^\d+$/.test(cells[2] ?? "")) {
			return [];
		}

		return [{
			rank: cells[0] ?? "",
			previousRank: cells[1] ?? "",
			motorNo: cells[2] ?? "",
			motorSecondRate: cells[3] ?? "",
			motorWinRate: cells[4] ?? "",
			finals: cells[5] ?? "",
			championships: cells[6] ?? "",
			source: ASHIYA_SOURCE,
		}];
	});
}

function parseAshiyaBoatData(html) {
	return readTokonameTableRows(html).flatMap((cells) => {
		if (cells.length < 12 || !/^\d+$/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			boatNo: cells[0] ?? "",
			boatSecondRate: cells[1] ?? "",
			boatWinRate: cells[2] ?? "",
			sets: cells[3] ?? "",
			accidentRate: cells[4] ?? "",
			calculationPeriod: cells[5] ?? "",
			firstCount: cells[6] ?? "",
			secondCount: cells[7] ?? "",
			thirdCount: cells[8] ?? "",
			starts: cells[9] ?? "",
			finals: cells[10] ?? "",
			championships: cells[11] ?? "",
			source: ASHIYA_SOURCE,
		}];
	});
}

function parseAshiyaCourseResults(html) {
	const results = [];
	let current = null;

	for (const cells of readTokonameTableRows(html)) {
		if (cells.length >= 11) {
			const frameNo = parseFrameNo(cells[0]);
			if (frameNo && cells[1] && /^\d+$/.test(cells[2] ?? "")) {
				current = {
					frameNo,
					playerName: cells[1] ?? "",
					courseRows: [],
					source: ASHIYA_SOURCE,
				};
				results.push(current);
				current.courseRows.push({
					courseNo: Number.parseInt(cells[2], 10),
					entryRate: cells[3] ?? "",
					averageStart: cells[4] ?? "",
					firstRate: cells[5] ?? "",
					secondRate: cells[6] ?? "",
					thirdRate: cells[7] ?? "",
					fourthRate: cells[8] ?? "",
					fifthRate: cells[9] ?? "",
					sixthRate: cells[10] ?? "",
				});
				continue;
			}
		}

		if (current && cells.length >= 9 && /^\d+$/.test(cells[0] ?? "")) {
			current.courseRows.push({
				courseNo: Number.parseInt(cells[0], 10),
				entryRate: cells[1] ?? "",
				averageStart: cells[2] ?? "",
				firstRate: cells[3] ?? "",
				secondRate: cells[4] ?? "",
				thirdRate: cells[5] ?? "",
				fourthRate: cells[6] ?? "",
				fifthRate: cells[7] ?? "",
				sixthRate: cells[8] ?? "",
			});
		}
	}

	return results;
}

function parseAshiyaMotorHistory(html, motorNo) {
	const rows = [];
	let currentDateLabel = "";
	for (const cells of readTokonameTableRows(html, 0)) {
		const first = cells[0] ?? "";
		const second = cells[1] ?? "";
		const firstIsRace = /\d+R/.test(first);
		const secondIsRace = /\d+R/.test(second);
		if (cells.length < 7 || (!firstIsRace && !secondIsRace)) {
			continue;
		}

		if (!firstIsRace && first && first !== "-") {
			currentDateLabel = first;
		}

		if (first === "-" && second === "-") {
			continue;
		}

		const offset = secondIsRace ? 1 : 0;

		rows.push({
			dateLabel: offset ? currentDateLabel : "",
			raceName: cells[offset] ?? "",
			course: cells[offset + 1] ?? "",
			startTiming: cells[offset + 2] ?? "",
			finishOrder: cells[offset + 3] ?? "",
			windDirection: cells[offset + 4] ?? "",
			windSpeed: cells[offset + 5] ?? "",
			exhibitionTime: cells[offset + 6] ?? "",
			partsExchange: cells[offset + 7] ?? "",
			comment: cells[offset + 8] ?? "",
			motorNo: compactText(motorNo),
			source: ASHIYA_SOURCE,
		});
	}

	return rows.slice(0, 8);
}

function parseAshiyaWaterSurfaceInfo(html) {
	if (!html) {
		return null;
	}

	const firstTable = readTokonameTableRows(html, 0);
	const courseArrivalRows = readTokonameTableRows(html, 1).flatMap((cells) => {
		if (cells.length < 12 || !/^\d+/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			course: cells[0] ?? "",
			firstRate: cells[1] ?? "",
			secondRate: cells[2] ?? "",
			thirdRate: cells[3] ?? "",
			fourthRate: cells[4] ?? "",
			fifthRate: cells[5] ?? "",
			sixthRate: cells[6] ?? "",
			escape: cells[7] ?? "",
			turn: cells[8] ?? "",
			difference: cells[9] ?? "",
			turnDifference: cells[10] ?? "",
			comeFromBehind: cells[11] ?? "",
			benefit: cells[12] ?? "",
		}];
	});
	const frameCourseRows = readTokonameTableRows(html, 2).flatMap((cells) => {
		if (cells.length < 7 || !/^\d+/.test(cells[0] ?? "")) {
			return [];
		}

		return [{
			frameNo: Number.parseInt(cells[0], 10),
			course1: cells[1] ?? "",
			course2: cells[2] ?? "",
			course3: cells[3] ?? "",
			course4: cells[4] ?? "",
			course5: cells[5] ?? "",
			course6: cells[6] ?? "",
		}];
	});
	const waterQuality = firstTable[0]?.[1] ?? "";
	const waterLevel = firstTable[1]?.[1] ?? "";
	const tiltTrend = firstTable[2]?.[1] ?? "";
	const featureSummary = firstTable[3]?.[1] ?? "";
	const raceFeature = firstTable[4]?.[1] ?? "";
	const surfaceSummary = [
		waterQuality ? `水質: ${waterQuality}` : "",
		waterLevel ? `流れ/水位: ${waterLevel}` : "",
		tiltTrend ? `チルト: ${tiltTrend}` : "",
	].filter(Boolean).join(" / ");
	const courseSummary = [
		courseArrivalRows.length ? "コース別入着率/決まり手あり" : "",
		frameCourseRows.length ? "枠番別コース取得率あり" : "",
	].filter(Boolean).join(" / ");

	return {
		surfaceSummary,
		featureSummary: [featureSummary, raceFeature].filter(Boolean).join(" / "),
		courseSummary,
		waterQuality,
		waterLevelChange: waterLevel,
		tiltTrend,
		courseArrivalRates: courseArrivalRows,
		frameCourseRates: frameCourseRows,
		source: ASHIYA_SOURCE,
		sourceUrl: ASHIYA_WATER_SURFACE_URL,
	};
}

function parseAshiyaCyokuzenBeforeInfo(html, entries) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const table = $(".category-cyokuzen.cyokuzen table").first().get(0) ?? findTableByKeywords($, ["展示タイム", "体重", "チルト", "調整"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tr").toArray();
	for (let index = 0; index < trList.length; index += 1) {
		const cells = $(trList[index]).children("td,th").toArray();
		if (cells.length < 6) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo) {
			continue;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		const adjustmentCells = $(trList[index + 1] ?? []).children ? $(trList[index + 1]).children("td,th").toArray() : [];
		const adjustment = adjustmentCells.length === 1 ? readCellText($, adjustmentCells[0]) : "";
		rows.push({
			frameNo,
			registrationNo: entry.registrationNo || "",
			playerName: entry.playerName || `枠${frameNo}`,
			className: entry.className || readCellText($, cells[1]),
			exhibitionTime: readCellText($, cells[3]),
			weight: readCellText($, cells[4]),
			tilt: readCellText($, cells[5]),
			weightAdjustment: adjustment,
			adjustment,
			source: ASHIYA_SOURCE,
		});

		if (adjustment) {
			index += 1;
		}
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseAshiyaCyokuzenPreviousRace(html) {
	const $ = load(html);
	const table = $(".category-cyokuzen.zenso table").first().get(0) ?? findTableByKeywords($, ["前走成績", "部品交換"]);

	if (!table) {
		return [];
	}

	const rows = [];
	let pendingFrameNo = null;
	let pendingPartsExchange = "";

	$(table).find("tbody tr").each((_, rowElement) => {
		const cells = $(rowElement).children("td,th").toArray();
		if (!cells.length) {
			return;
		}

		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (frameNo) {
			pendingFrameNo = frameNo;
			pendingPartsExchange = readCellText($, cells[2]);
			return;
		}

		if (!pendingFrameNo || cells.length < 4) {
			return;
		}

		rows.push({
			frameNo: pendingFrameNo,
			partsExchange: pendingPartsExchange,
			previousRaceNo: readCellText($, cells[0]),
			previousRaceCourse: readCellText($, cells[1]),
			previousRaceStartTiming: readCellText($, cells[2]),
			previousRaceFinishOrder: readCellText($, cells[3]),
			source: ASHIYA_SOURCE,
		});

		pendingFrameNo = null;
		pendingPartsExchange = "";
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseAshiyaCyokuzenStartExhibition(html, entries) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const table = $("table.par-table01.tenji").first().get(0) ?? $(".category-cyokuzen.tenji_content table").first().get(0) ?? findTableByKeywords($, ["今節平均ST", "スタート展示", "スタート順"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const startTimings = $(table).find(".st_area").toArray().map((element) => compactText($(element).text()));
	const trList = $(table).find("tbody tr").toArray();
	for (let index = 0; index < trList.length; index += 2) {
		const mainCells = $(trList[index]).children("td,th").toArray();
		const subCells = $(trList[index + 1]).children("td,th").toArray();
		if (mainCells.length < 3) {
			continue;
		}

		const course = parseFrameNo(readCellText($, mainCells[0]));
		const frameNo = parseFrameNo(readCellText($, mainCells[1]));
		if (!course || !frameNo) {
			continue;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		rows.push({
			course,
			frameNo,
			playerName: entry.playerName || `枠${frameNo}`,
			className: entry.className || "",
			registerNo: entry.registrationNo || "",
			currentAverageStart: readCellText($, mainCells[2]),
			startTiming: startTimings[course - 1] || "",
			startOrder: subCells.length ? readCellText($, subCells[subCells.length - 1]) : "",
			source: ASHIYA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.course - right.course);
}

function parseAshiyaCyokuzenWeather(html) {
	const $ = load(html);
	const table = $(".category-cyokuzen.tenji_content table").eq(1).get(0) ?? findTableByKeywords($, ["天候", "風向", "風速", "波高", "気温", "水温"]);

	if (!table) {
		return null;
	}

	const cells = $(table).find("tbody tr").first().children("td,th").toArray();
	if (cells.length < 6) {
		return null;
	}

	return normalizeVenueWeatherCondition({
		weather: readCellText($, cells[0]),
		windDirection: readCellText($, cells[1]),
		windDirectionText: readCellText($, cells[1]),
		windSpeed: readCellText($, cells[2]),
		waveHeight: readCellText($, cells[3]),
		temperature: readCellText($, cells[4]),
		airTemperature: readCellText($, cells[4]),
		waterTemperature: readCellText($, cells[5]),
		source: ASHIYA_SOURCE,
		sourceLabel: "芦屋公式 水面気象",
	});
}

function parseAshiyaCyokuzenOriginalExhibition(html, entries) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const table = $(".category-cyokuzen.oriten table").first().get(0) ?? findTableByKeywords($, ["一周", "まわり足", "直線", "調整"]);

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tr").toArray();
	for (let index = 0; index < trList.length; index += 1) {
		const cells = $(trList[index]).children("td,th").toArray();
		if (cells.length < 7) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo) {
			continue;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		const adjustmentCells = $(trList[index + 1] ?? []).children ? $(trList[index + 1]).children("td,th").toArray() : [];
		const adjustment = adjustmentCells.length === 1 ? readCellText($, adjustmentCells[0]) : "";
		rows.push({
			frameNo,
			registrationNo: entry.registrationNo || "",
			registerNo: entry.registrationNo || "",
			playerName: entry.playerName || `枠${frameNo}`,
			racerName: entry.playerName || `枠${frameNo}`,
			className: entry.className || "",
			weight: readCellText($, cells[1]),
			tilt: readCellText($, cells[2]),
			exhibitionTime: readCellText($, cells[3]),
			oneLapTime: readCellText($, cells[4]),
			lapTime: readCellText($, cells[4]),
			turnTime: readCellText($, cells[5]),
			straightTime: readCellText($, cells[6]),
			weightAdjustment: adjustment,
			adjustment,
			motorNo: entry.motorNo || "",
			exhibitionEvaluation: "",
			memo: "芦屋公式 オリジナル展示データから取得",
			source: ASHIYA_SOURCE,
		});

		if (adjustment) {
			index += 1;
		}
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseAshiyaFrameLast10(html, entries) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const table = $(".category-waku10 table").first().get(0) ?? findTableByKeywords($, ["枠番別データ", "平均ST", "スタート順"]);

	if (!table) {
		return [];
	}

	const rows = [];
	for (const tbody of $(table).find("tbody").toArray()) {
		const trList = $(tbody).find("tr").toArray();
		if (trList.length < 2) {
			continue;
		}

		const firstCells = $(trList[0]).children("td,th").toArray();
		const secondCells = $(trList[1]).children("td,th").toArray();
		if (firstCells.length < 4 || secondCells.length < 10) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo) {
			continue;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		rows.push({
			frameNo,
			registerNo: entry.registrationNo || "",
			registrationNo: entry.registrationNo || "",
			playerName: entry.playerName || `枠${frameNo}`,
			className: entry.className || "",
			profile: "",
			courseHistory: Array.from({ length: 10 }, () => ""),
			finishHistory: secondCells.slice(0, 10).map((cell) => readCellText($, cell)),
			startTimingHistory: Array.from({ length: 10 }, () => ""),
			frameWinRate: readCellText($, firstCells[firstCells.length - 3]),
			frameAverageStart: readCellText($, firstCells[firstCells.length - 2]),
			frameStartOrder: readCellText($, firstCells[firstCells.length - 1]),
			source: ASHIYA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseAshiyaSyussouRacerComments(html, entries) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const table = $("table").toArray().find((element) => {
		const text = compactText($(element).text());
		return text.includes("選手コメント") && text.includes("モーター") && !text.includes("フォーカス");
	});

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tr").toArray();
	for (let index = 0; index < trList.length; index += 1) {
		const cells = $(trList[index]).children("td,th").toArray();
		if (cells.length < 5) {
			continue;
		}

		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo) {
			continue;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		const secondRowCells = $(trList[index + 1] ?? []).children("td,th").toArray();
		const motorSecondRate = secondRowCells.length === 1 ? readCellText($, secondRowCells[0]) : "";
		rows.push({
			frameNo,
			registrationNo: entry.registrationNo || "",
			playerName: entry.playerName || `枠${frameNo}`,
			className: entry.className || readCellText($, cells[1]),
			motorNo: readCellText($, cells[3]) || entry.motorNo || "",
			motorSecondRate,
			comment: readCellText($, cells[4]),
			source: ASHIYA_SOURCE,
		});

		if (motorSecondRate) {
			index += 1;
		}
	}

	return rows.filter((row) => row.comment).sort((left, right) => left.frameNo - right.frameNo);
}

function parseAshiyaSyussouCourseResults(html, entries) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const table = $("table.table1").first().get(0) ?? $("table").toArray().find((element) => {
		const text = compactText($(element).text());
		return text.includes("初日") && text.includes("進") && text.includes("ST") && text.includes("着");
	});

	if (!table) {
		return [];
	}

	const rows = [];
	const trList = $(table).find("tr").toArray();
	for (let index = 1; index < trList.length; index += 4) {
		const raceCells = $(trList[index]).children("td,th").toArray().map((cell) => readCellText($, cell));
		const courseCells = $(trList[index + 1] ?? []).children("td,th").toArray().map((cell) => readCellText($, cell));
		const startCells = $(trList[index + 2] ?? []).children("td,th").toArray().map((cell) => readCellText($, cell));
		const finishCells = $(trList[index + 3] ?? []).children("td,th").toArray().map((cell) => readCellText($, cell));
		const frameNo = parseFrameNo(raceCells[0]);
		if (!frameNo) {
			continue;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		const raceHistory = raceCells.slice(2).filter(Boolean);
		const courseHistory = courseCells.slice(1).filter(Boolean);
		const startTimingHistory = startCells.slice(1).filter(Boolean);
		const finishHistory = finishCells.slice(1).filter(Boolean);
		rows.push({
			frameNo,
			registrationNo: entry.registrationNo || "",
			playerName: entry.playerName || `枠${frameNo}`,
			className: entry.className || "",
			raceHistory: raceHistory.slice(-10),
			courseHistory: courseHistory.slice(-10),
			startTimingHistory: startTimingHistory.slice(-10),
			finishHistory: finishHistory.slice(-10),
			averageStart: entry.averageStart || "",
			source: ASHIYA_SOURCE,
		});
	}

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function getAshiyaFeedEntries(race) {
	return (Array.isArray(race?.racers) ? race.racers : []).map((racer) => ({
		frameNo: Number(racer.frameNo ?? racer.frame ?? racer.boatNumber),
		registrationNo: compactText(racer.registrationNo ?? racer.racerId),
		playerName: compactText(racer.playerName ?? racer.name ?? racer.boatRacerName),
		className: compactText(racer.class ?? racer.grade ?? racer.className),
		averageStart: compactText(racer.averageStart ?? racer.avgSt ?? racer.st),
		winRate: compactText(racer.winRate ?? racer.winningRate),
		secondRate: compactText(racer.secondRate ?? racer.twoRate),
		localWinRate: compactText(racer.localWinRate),
		localSecondRate: compactText(racer.localSecondRate),
		motorNo: compactText(racer.motorNo ?? racer.motorNumber),
		motorSecondRate: compactText(racer.motorSecondRate ?? racer.motorTwoRate),
		boatNo: compactText(racer.boatNo ?? racer.boatMotorNo ?? racer.boatEquipmentNo),
		boatSecondRate: compactText(racer.boatSecondRate ?? racer.boatTwoRate),
	})).filter((entry) => entry.frameNo >= 1 && entry.frameNo <= 6);
}

function createAshiyaRaceEntries(race, raceIndexRows, timerankRows) {
	const feedByFrame = new Map(getAshiyaFeedEntries(race).map((entry) => [entry.frameNo, entry]));
	const timerankByName = new Map(timerankRows.map((row) => [normalizeAshiyaName(row.playerName), row]));

	return Array.from({ length: 6 }, (_, index) => {
		const frameNo = index + 1;
		const raceIndexRow = (raceIndexRows ?? []).find((row) => row.frameNo === frameNo) ?? {};
		const feedRow = feedByFrame.get(frameNo) ?? {};
		const playerName = compactText(raceIndexRow.playerName ?? feedRow.playerName);
		const timerank = timerankByName.get(normalizeAshiyaName(playerName)) ?? {};

		return {
			frameNo,
			registrationNo: timerank.registrationNo || feedRow.registrationNo || "",
			playerName,
			className: timerank.className || feedRow.className || "",
			averageStart: feedRow.averageStart || "",
			winRate: feedRow.winRate || "",
			secondRate: feedRow.secondRate || "",
			localWinRate: feedRow.localWinRate || "",
			localSecondRate: feedRow.localSecondRate || "",
			motorNo: timerank.motorNo || feedRow.motorNo || "",
			motorSecondRate: timerank.motorSecondRate || feedRow.motorSecondRate || "",
			boatNo: timerank.boatNo || feedRow.boatNo || "",
			boatSecondRate: timerank.boatSecondRate || feedRow.boatSecondRate || "",
			preinspectionTime: timerank.preinspectionTime || "",
		};
	}).filter((entry) => entry.playerName || entry.registrationNo);
}

function createAshiyaBeforeInfo(race, entries) {
	const byFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	return buildOfficialBeforeInfoExhibitionRows(race).map((row) => {
		const entry = byFrame.get(row.frameNo) ?? {};
		return {
			...row,
			playerName: entry.playerName || row.playerName,
			registrationNo: entry.registrationNo || "",
			className: entry.className || "",
			motorNo: entry.motorNo || "",
			boatNo: entry.boatNo || "",
			source: `${BOATRACE_OFFICIAL_SOURCE}+${ASHIYA_SOURCE}`,
		};
	});
}

function createAshiyaStartExhibition(race, beforeInfo) {
	return buildOfficialBeforeInfoStartExhibitionRows(race, beforeInfo).map((row) => {
		const beforeRow = beforeInfo.find((item) => item.frameNo === row.frameNo) ?? {};
		return {
			...row,
			playerName: beforeRow.playerName || "",
			className: beforeRow.className || "",
			registerNo: beforeRow.registrationNo || "",
			exhibitionTime: beforeRow.exhibitionTime || "",
			source: `${BOATRACE_OFFICIAL_SOURCE}+${ASHIYA_SOURCE}`,
		};
	});
}

function createAshiyaScoreRows(entries, scoreRows) {
	const scoreByRegistration = new Map(scoreRows.map((row) => [row.registrationNo, row]));
	const scoreByName = new Map(scoreRows.map((row) => [normalizeAshiyaName(row.playerName), row]));
	return entries.map((entry) => {
		const score = scoreByRegistration.get(entry.registrationNo) ?? scoreByName.get(normalizeAshiyaName(entry.playerName)) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo || score.registrationNo || "",
			playerName: entry.playerName || score.playerName || "",
			className: entry.className || score.className || "",
			averageStart: entry.averageStart,
			winRate: entry.winRate,
			secondRate: entry.secondRate,
			localWinRate: entry.localWinRate,
			localSecondRate: entry.localSecondRate,
			motorNo: entry.motorNo,
			motorSecondRate: entry.motorSecondRate,
			scoreRank: score.scoreRank || "",
			scoreRate: score.scoreRate || "",
			score: score.score || "",
			deduction: score.deduction || "",
			starts: score.starts || "",
			sectionResults: score.sectionResults || "",
			remarks: score.remarks || "",
			source: score.source || ASHIYA_SOURCE,
		};
	});
}

function createAshiyaMotorSummary(entries, motorRows, boatRows, motorHistoryByNo) {
	const motorByNo = new Map(motorRows.map((row) => [row.motorNo, row]));
	const boatByNo = new Map(boatRows.map((row) => [row.boatNo, row]));

	return entries.map((entry) => {
		const motor = motorByNo.get(entry.motorNo) ?? {};
		const boat = boatByNo.get(entry.boatNo) ?? {};
		const historyEntries = motorHistoryByNo.get(entry.motorNo) ?? [];
		const comment = [
			`モーター2連率 ${motor.motorSecondRate || entry.motorSecondRate || "-"}`,
			`モーター勝率 ${motor.motorWinRate || "-"}`,
			`ボート ${entry.boatNo || "-"} / 2連率 ${boat.boatSecondRate || entry.boatSecondRate || "-"}`,
			entry.preinspectionTime ? `前検 ${entry.preinspectionTime}` : "",
			motor.finals ? `優出 ${motor.finals}` : "",
			motor.championships ? `優勝 ${motor.championships}` : "",
			historyEntries.length ? "使用履歴あり" : "",
		].filter(Boolean).join(" / ");

		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			className: entry.className,
			motorNo: entry.motorNo,
			motorSecondRate: motor.motorSecondRate || entry.motorSecondRate || "",
			motorWinRate: motor.motorWinRate || "",
			boatNo: entry.boatNo,
			boatSecondRate: boat.boatSecondRate || entry.boatSecondRate || "",
			boatWinRate: boat.boatWinRate || "",
			preinspectionTime: entry.preinspectionTime,
			finals: motor.finals || "",
			championships: motor.championships || "",
			starts: boat.starts || "",
			currentUser: entry.playerName,
			previousUser: historyEntries[0]?.comment || "",
			recentResults: historyEntries.slice(0, 3).map((item) =>
				[item.dateLabel, item.raceName, item.finishOrder ? `${item.finishOrder}着` : "", item.exhibitionTime ? `展示${item.exhibitionTime}` : ""]
					.filter(Boolean)
					.join(" ")
			).filter(Boolean).join(" / "),
			historyEntries,
			comment,
			source: ASHIYA_SOURCE,
		};
	});
}

function createAshiyaOriginalExhibition(entries, beforeInfo) {
	const beforeByFrame = new Map(beforeInfo.map((row) => [row.frameNo, row]));
	return entries.map((entry) => {
		const before = beforeByFrame.get(entry.frameNo) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			registerNo: entry.registrationNo,
			playerName: entry.playerName,
			racerName: entry.playerName,
			className: entry.className,
			weight: before.weight || "",
			weightAdjustment: before.weightAdjustment || before.adjustment || "",
			adjustment: before.adjustment || before.weightAdjustment || "",
			tilt: before.tilt || "",
			exhibitionTime: before.exhibitionTime || "",
			motorNo: entry.motorNo,
			oneLapTime: "",
			lapTime: "",
			turnTime: "",
			straightTime: "",
			exhibitionEvaluation: "",
			memo: "芦屋公式HTMLでは一周/まわり足/直線の安定掲載を確認できないため未取得",
			source: `${BOATRACE_OFFICIAL_SOURCE}+${ASHIYA_SOURCE}`,
		};
	}).filter((row) => row.exhibitionTime || row.tilt || row.motorNo);
}

async function createAshiyaVenue(feed, date) {
	const ashiyaVenue = findVenue(feed, ASHIYA_VENUE_NAME);
	if (!ashiyaVenue) {
		console.log("[venue-extras] ashiya: not held today");
		return null;
	}

	try {
		const ashiyaSpBootstrap = await fetchAshiyaHtml("https://www.boatrace-ashiya.com/sp/index.php?page=yosou-yosou").catch(() => ({ text: "", cookie: "" }));
		const ashiyaCookie = ashiyaSpBootstrap.cookie;
		const [
			raceIndexHtml,
			timerankHtml,
			scoreHtml,
			commentsHtml,
			motorHtml,
			boatHtml,
			waterHtml,
		] = await Promise.all([
			fetchHtml(toAshiyaRaceIndexUrl(date)).catch(() => ""),
			fetchHtml(ASHIYA_TIMERANK_URL).catch(() => ""),
			fetchHtml(ASHIYA_SCORE_RATE_URL).catch(() => ""),
			fetchHtml(ASHIYA_RACER_COMMENTS_URL).catch(() => ""),
			fetchHtml(ASHIYA_MOTOR_DATA_URL).catch(() => ""),
			fetchHtml(ASHIYA_BOAT_DATA_URL).catch(() => ""),
			fetchHtml(ASHIYA_WATER_SURFACE_URL).catch(() => ""),
		]);
		const raceIndexByRaceNo = parseAshiyaRaceIndex(raceIndexHtml);
		const timerankRows = parseAshiyaTimerank(timerankHtml);
		const scoreRows = parseAshiyaScoreRateGuide(scoreHtml);
		const commentRows = parseAshiyaRacerComments(commentsHtml);
		const motorRows = parseAshiyaMotorData(motorHtml);
		const boatRows = parseAshiyaBoatData(boatHtml);
		const waterSurfaceInfo = parseAshiyaWaterSurfaceInfo(waterHtml);
		const races = getRaceList(ashiyaVenue);
		const courseRowsByRaceNo = new Map();
		const cyokuzenByRaceNo = new Map();
		const waku10ByRaceNo = new Map();
		const syussouByRaceNo = new Map();
		for (const race of races) {
			const raceNo = Number(race.raceNo);
			const [courseHtml, cyokuzenHtml, waku10Html, syussouHtml] = await Promise.all([
				fetchHtml(toAshiyaCourseUrl(raceNo)).catch(() => ""),
				fetchAshiyaHtml(toAshiyaRaceTabUrl({ date, raceNo, req: "cyokuzen", run: 0 }), { cookie: ashiyaCookie }).then((result) => result.text).catch(() => ""),
				fetchAshiyaHtml(toAshiyaRaceTabUrl({ date, raceNo, req: "waku10", run: 0 }), { cookie: ashiyaCookie }).then((result) => result.text).catch(() => ""),
				fetchAshiyaHtml(toAshiyaRaceTabUrl({ date, raceNo, req: "syussou", run: 0 }), { cookie: ashiyaCookie }).then((result) => result.text).catch(() => ""),
			]);
			courseRowsByRaceNo.set(raceNo, parseAshiyaCourseResults(courseHtml));
			cyokuzenByRaceNo.set(raceNo, cyokuzenHtml);
			waku10ByRaceNo.set(raceNo, waku10Html);
			syussouByRaceNo.set(raceNo, syussouHtml);
			await sleep(REQUEST_INTERVAL_MS);
		}

		const motorNos = new Set(timerankRows.map((row) => row.motorNo).filter(Boolean));
		const motorHistoryByNo = new Map();
		for (const motorNo of motorNos) {
			const historyHtml = await fetchHtml(toAshiyaMotorHistoryUrl(motorNo)).catch(() => "");
			motorHistoryByNo.set(motorNo, parseAshiyaMotorHistory(historyHtml, motorNo));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const commentByRegistration = new Map(commentRows.map((row) => [row.registrationNo, row]));
		const commentByName = new Map(commentRows.map((row) => [normalizeAshiyaName(row.playerName), row]));
		const raceExtras = races.map((race) => {
			const raceNo = Number(race.raceNo);
			const entries = createAshiyaRaceEntries(race, raceIndexByRaceNo.get(raceNo) ?? [], timerankRows);
			const cyokuzenHtml = cyokuzenByRaceNo.get(raceNo) ?? "";
			const waku10Html = waku10ByRaceNo.get(raceNo) ?? "";
			const syussouHtml = syussouByRaceNo.get(raceNo) ?? "";
			const cyokuzenBeforeRows = parseAshiyaCyokuzenBeforeInfo(cyokuzenHtml, entries);
			const previousRaceRows = parseAshiyaCyokuzenPreviousRace(cyokuzenHtml);
			const cyokuzenBeforeByFrame = new Map(cyokuzenBeforeRows.map((row) => [row.frameNo, row]));
			const previousRaceByFrame = new Map(previousRaceRows.map((row) => [row.frameNo, row]));
			const beforeInfo = createAshiyaBeforeInfo(race, entries).map((row) => ({
				...row,
				weight: cyokuzenBeforeByFrame.get(row.frameNo)?.weight || row.weight || "",
				weightAdjustment: cyokuzenBeforeByFrame.get(row.frameNo)?.weightAdjustment || row.weightAdjustment || "",
				adjustment: cyokuzenBeforeByFrame.get(row.frameNo)?.adjustment || row.adjustment || row.weightAdjustment || "",
				partsExchange: previousRaceByFrame.get(row.frameNo)?.partsExchange || row.partsExchange || "",
				memo: previousRaceByFrame.get(row.frameNo)
					? [
						previousRaceByFrame.get(row.frameNo)?.previousRaceNo ? `前走 ${previousRaceByFrame.get(row.frameNo)?.previousRaceNo}R` : "",
						previousRaceByFrame.get(row.frameNo)?.previousRaceCourse ? `コース ${previousRaceByFrame.get(row.frameNo)?.previousRaceCourse}` : "",
						previousRaceByFrame.get(row.frameNo)?.previousRaceStartTiming ? `ST ${previousRaceByFrame.get(row.frameNo)?.previousRaceStartTiming}` : "",
						previousRaceByFrame.get(row.frameNo)?.previousRaceFinishOrder ? `${previousRaceByFrame.get(row.frameNo)?.previousRaceFinishOrder}着` : "",
					].filter(Boolean).join(" / ")
					: row.memo || "",
			}));
			const parsedStartExhibition = parseAshiyaCyokuzenStartExhibition(cyokuzenHtml, entries);
			const startExhibition = parsedStartExhibition.length ? parsedStartExhibition : createAshiyaStartExhibition(race, beforeInfo);
			const scoreQuickLook = createAshiyaScoreRows(entries, scoreRows);
			const motorSummary = createAshiyaMotorSummary(entries, motorRows, boatRows, motorHistoryByNo);
			const parsedOriginalExhibition = parseAshiyaCyokuzenOriginalExhibition(cyokuzenHtml, entries);
			const originalExhibition = parsedOriginalExhibition.length ? parsedOriginalExhibition : createAshiyaOriginalExhibition(entries, beforeInfo);
			const ashiyaFrameLast10 = parseAshiyaFrameLast10(waku10Html, entries);
			const parsedAshiyaCourseResults = (courseRowsByRaceNo.get(raceNo) ?? []).map((row) => {
				const entry = entries.find((item) => item.frameNo === row.frameNo) ?? {};
				return {
					...row,
					registrationNo: entry.registrationNo || "",
					className: entry.className || "",
					playerName: entry.playerName || row.playerName,
				};
			});
			const syussouCourseResults = parseAshiyaSyussouCourseResults(syussouHtml, entries);
			const ashiyaCourseResults = parsedAshiyaCourseResults.length ? parsedAshiyaCourseResults : syussouCourseResults;
			const syussouRacerComments = parseAshiyaSyussouRacerComments(syussouHtml, entries);
			const parsedRacerComments = entries.flatMap((entry) => {
				const comment = commentByRegistration.get(entry.registrationNo) ?? commentByName.get(normalizeAshiyaName(entry.playerName));
				return comment?.comment ? [{
					frameNo: entry.frameNo,
					registrationNo: entry.registrationNo || comment.registrationNo || "",
					playerName: entry.playerName || comment.playerName || "",
					comment: comment.comment,
					source: ASHIYA_SOURCE,
				}] : [];
			});
			const racerComments = parsedRacerComments.length ? parsedRacerComments : syussouRacerComments;
			const weatherCondition = normalizeVenueWeatherCondition(parseAshiyaCyokuzenWeather(cyokuzenHtml) ?? race?.weatherActual ?? ashiyaVenue?.weatherActual ?? null, {
				source: BOATRACE_OFFICIAL_SOURCE,
			});

			return {
				raceNo: race.raceNo,
				status: scoreQuickLook.length || motorSummary.length || ashiyaCourseResults.length || ashiyaFrameLast10.length || waterSurfaceInfo ? "available" : "waiting-ashiya-data",
				source: ASHIYA_SOURCE,
				sourceType: "ashiya-official-extras",
				officialBeforeInfo: {
					status: beforeInfo.length || startExhibition.length || scoreQuickLook.length ? "available" : "waiting",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${ASHIYA_SOURCE}`,
					exhibitionRows: beforeInfo,
					startExhibition,
					scoreQuickLook,
					weatherActual: weatherCondition,
					weatherCondition,
				},
				beforeInfo,
				startExhibition,
				originalExhibition,
				motorSummary,
				scoreRateGuide: scoreQuickLook,
				ashiyaScoreRateGuide: scoreQuickLook,
				ashiyaSectionResults: scoreQuickLook,
				ashiyaCourseResults,
				ashiyaMotorData: motorSummary,
				ashiyaBoatData: motorSummary,
				ashiyaMotorHistory: motorSummary,
				ashiyaFrameLast10,
				racerComments,
				waterSurfaceInfo,
				weatherCondition,
			};
		});
		const firstRace = raceExtras[0] ?? null;
		console.log(
			`[ashiya extras] before=${firstRace?.beforeInfo?.length ?? 0} start=${firstRace?.startExhibition?.length ?? 0} original=${firstRace?.originalExhibition?.length ?? 0} motor=${firstRace?.motorSummary?.length ?? 0} boat=${firstRace?.ashiyaBoatData?.length ?? 0} score=${firstRace?.ashiyaScoreRateGuide?.length ?? 0} frame10=${firstRace?.ashiyaFrameLast10?.length ?? 0} course=${firstRace?.ashiyaCourseResults?.length ? "ok" : "none"} comments=${firstRace?.racerComments?.length ?? 0} water=${waterSurfaceInfo ? "ok" : "none"} weather=${firstRace?.weatherCondition ? "ok" : "none"}`,
		);

		return {
			venueCode: String(ashiyaVenue.venueCode ?? "21"),
			venueName: ASHIYA_VENUE_NAME,
			source: ASHIYA_SOURCE,
			isAvailable: raceExtras.some((race) => race.status === "available"),
			status: raceExtras.some((race) => race.status === "available") ? "available" : "waiting-ashiya-data",
			note: "芦屋公式SP/PC HTMLから直前情報、オリジナル展示、枠番別10走、得点率、進入コース別、選手コメント、モーター/ボート/水面特性を取得。",
			waterSurfaceInfo,
			ashiyaWaterSurfaceInfo: waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] ashiya failed: ${error.message}`);
		return {
			venueCode: String(ashiyaVenue.venueCode ?? "21"),
			venueName: ASHIYA_VENUE_NAME,
			source: ASHIYA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `Ashiya official extras fetch failed: ${error.message}`,
			races: [],
		};
	}
}

function parseKiryuProfile(value) {
	const text = compactText(value);
	const registrationMatch = text.match(/^(\d{4})/);
	const registrationNo = registrationMatch?.[1] ?? "";
	const rest = registrationNo ? text.slice(registrationNo.length).trim() : text;
	const classMatch = rest.match(/([AB]\d)\//);
	const className = classMatch?.[1] ?? "";
	const playerName = classMatch ? rest.slice(0, classMatch.index).trim() : rest;
	const profile = classMatch ? rest.slice(classMatch.index ?? 0).trim() : "";

	return {
		registrationNo,
		registerNo: registrationNo,
		playerName,
		className,
		profile,
	};
}

function parseKiryuYosouHeader(html) {
	const $ = load(html);
	const text = compactText($("body").text());
	const match = text.match(/(\d+)R\s+([^\s]+)\s+締切時刻\s*([0-9:]+)/);
	return {
		raceNo: match?.[1] ?? "",
		raceTitle: match?.[2] ?? "",
		deadline: match?.[3] ?? "",
	};
}

function parseKiryuCyokuzen(html) {
	const $ = load(html);
	const beforeInfo = [];
	const originalExhibition = [];

	$("table.cyokuzen tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		const frameNo = parseFrameNo(cells[0]);
		if (!frameNo || !cells[1]) {
			return;
		}

		const profile = parseKiryuProfile(cells[1]);
		const partsExchange = cells.find((value) => /リング|ピストン|電気|キャブ|シリンダ|シャフト|ペラ|ギヤ|キャリボ/.test(value)) ?? "";
		const weight = cells[2] ?? "";
		const tilt = cells[3] ?? "";
		const exhibitionTime = cells[4] ?? "";
		const halfLapTime = cells[5] ?? "";
		const turnTime = cells[6] ?? "";
		const straightTime = cells[7] ?? "";

		beforeInfo.push({
			frameNo,
			registrationNo: profile.registrationNo,
			registerNo: profile.registrationNo,
			playerName: profile.playerName,
			racerName: profile.playerName,
			className: profile.className,
			weight,
			weightAdjustment: "",
			adjustment: "",
			tilt,
			exhibitionTime,
			partsExchange,
			memo: partsExchange ? `部品交換: ${partsExchange}` : "",
			source: KIRYU_SOURCE,
		});

		originalExhibition.push({
			frameNo,
			registrationNo: profile.registrationNo,
			registerNo: profile.registrationNo,
			playerName: profile.playerName,
			racerName: profile.playerName,
			className: profile.className,
			weight,
			weightAdjustment: "",
			adjustment: "",
			tilt,
			exhibitionTime,
			halfLapTime,
			turnTime,
			straightTime,
			partsExchange,
			memo: halfLapTime ? "桐生公式独自計測: 半周 / まわり足 / 直線" : "",
			source: KIRYU_SOURCE,
		});
	});

	const startExhibition = [];
	$("table.start.table_01 tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		const frameNo = parseFrameNo(cells[0]);
		if (!frameNo || !cells[1]) {
			return;
		}

		const profile = parseKiryuProfile(cells[1]);
		const startTiming = cells.find((value) => /^F?\.\d+/.test(value)) ?? "";
		const course = readRaceFrameNo(cells[2]) ?? frameNo;
		const style = cells.find((value, index) => index >= 3 && /^[SD]$/.test(value)) ?? "";
		startExhibition.push({
			course,
			frameNo,
			playerName: profile.playerName,
			className: profile.className,
			registerNo: profile.registrationNo,
			registrationNo: profile.registrationNo,
			currentAverageStart: "",
			style,
			startTiming,
			startOrder: "",
			source: KIRYU_SOURCE,
		});
	});

	const weatherEntries = new Map();
	$("table.start.table_02 tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells[0] && cells[1]) {
			weatherEntries.set(cells[0], cells[1]);
		}
	});
	const weatherHeader = readCellText($, $("table.start.table_01 th").filter((_, cell) => /水面気象状況/.test($(cell).text())).first());
	const displayTime = weatherHeader.match(/(\d{1,2}:\d{2})/)?.[1] ?? "";
	const weatherCondition = normalizeVenueWeatherCondition({
		weather: weatherEntries.get("天候") ?? "",
		windDirection: weatherEntries.get("風向") ?? "",
		windSpeed: weatherEntries.get("風速") ?? "",
		waveHeight: weatherEntries.get("波高") ?? "",
		airTemperature: weatherEntries.get("気温") ?? "",
		waterTemperature: weatherEntries.get("水温") ?? "",
		displayTime,
	}, { source: KIRYU_SOURCE });

	return {
		beforeInfo: beforeInfo.sort((left, right) => left.frameNo - right.frameNo),
		originalExhibition: originalExhibition.sort((left, right) => left.frameNo - right.frameNo),
		startExhibition: startExhibition.sort((left, right) => left.course - right.course),
		weatherCondition,
	};
}

function parseKiryuSyussou(html) {
	const $ = load(html);
	const rows = [];
	const sectionResults = [];

	const tableRows = $("table.table1").first().children("tbody, thead").children("tr").toArray();
	if (!tableRows.length) {
		tableRows.push(...$("table.table1").first().children("tr").toArray());
	}
	for (let index = 0; index < tableRows.length; index += 1) {
		const cells = $(tableRows[index]).children("th,td").map((_, cell) => readCellText($, cell)).get();
		const frameNo = parseFrameNo(cells[1]);
		if (!frameNo || !/^\d{4}/.test(cells[2] ?? "")) {
			continue;
		}

		const profile = parseKiryuProfile(cells[2]);
		const courseCells = $(tableRows[index + 1]).children("th,td").map((_, cell) => readCellText($, cell)).get();
		const startCells = $(tableRows[index + 2]).children("th,td").map((_, cell) => readCellText($, cell)).get();
		const finishCells = $(tableRows[index + 3]).children("th,td").map((_, cell) => readCellText($, cell)).get();
		const raceNumbers = cells.slice(10, 22);
		const courses = courseCells[0] === "進" ? courseCells.slice(1, 13) : [];
		const startTimings = startCells.includes("ST") ? startCells.slice(startCells.indexOf("ST") + 1, startCells.indexOf("ST") + 13) : [];
		const finishOrders = finishCells[0] === "着" ? finishCells.slice(1, 13) : [];

		const row = {
			frameNo,
			registrationNo: profile.registrationNo,
			registerNo: profile.registrationNo,
			playerName: profile.playerName,
			className: profile.className,
			profile: profile.profile,
			averageStart: cells[4] ?? "",
			nationalWinRate: cells[5] ?? "",
			localWinRate: cells[6] ?? "",
			motorNo: cells[7] ?? "",
			boatNo: cells[8] ?? "",
			nationalSecondRate: startCells[0] ?? "",
			localSecondRate: startCells[1] ?? "",
			motorSecondRate: startCells[2] ?? "",
			boatSecondRate: startCells[3] ?? "",
			quickRaceNo: cells[cells.length - 1] ?? "",
			raceNumbers,
			courses,
			startTimings,
			finishOrders,
			source: KIRYU_SOURCE,
		};
		rows.push(row);
		sectionResults.push({
			frameNo,
			registrationNo: row.registrationNo,
			playerName: row.playerName,
			className: row.className,
			raceNumbers,
			courses,
			startTimings,
			finishOrders,
			source: KIRYU_SOURCE,
		});
	}

	return {
		entries: rows.sort((left, right) => left.frameNo - right.frameNo),
		sectionResults: sectionResults.sort((left, right) => left.frameNo - right.frameNo),
	};
}

function parseKiryuWaku10Course(html, entries = []) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const frameLast10 = [];
	const rows = $("table.waku10 tr").toArray();

	for (let index = 0; index < rows.length; index += 1) {
		const cells = $(rows[index]).children("th,td").map((_, cell) => readCellText($, cell)).get();
		const frameNo = parseFrameNo(cells[0]);
		if (!frameNo) {
			continue;
		}

		const finishCells = $(rows[index + 1]).children("th,td").map((_, cell) => readCellText($, cell)).get();
		const entry = entryByFrame.get(frameNo) ?? {};
		const courseHistory = cells.slice(3, 13);
		const finishHistory = finishCells[0] === "着順" ? finishCells.slice(1, 11) : [];
		frameLast10.push({
			frameNo,
			registrationNo: entry.registrationNo ?? "",
			playerName: entry.playerName ?? cells[1] ?? "",
			className: entry.className ?? "",
			courseHistory,
			finishHistory,
			startTimingHistory: Array.from({ length: 10 }, () => ""),
			frameWinRate: cells[13] ?? "",
			frameAverageStart: cells[14] ?? "",
			source: KIRYU_SOURCE,
		});
	}

	const courseResults = [];
	let currentFrameNo = null;
	let currentPlayerName = "";
	$("table").not(".waku10").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (!cells.length || cells[0] === "艇番") {
			return;
		}

		if (parseFrameNo(cells[0]) && cells.length >= 8) {
			currentFrameNo = Number(cells[0]);
			currentPlayerName = cells[1] ?? "";
			const entry = entryByFrame.get(currentFrameNo) ?? {};
			courseResults.push({
				frameNo: currentFrameNo,
				registrationNo: entry.registrationNo ?? "",
				playerName: entry.playerName ?? currentPlayerName,
				className: entry.className ?? "",
				course: cells[2] ?? "",
				entryRate: cells[3] ?? "",
				averageStart: cells[4] ?? "",
				firstRate: cells[5] ?? "",
				secondRate: cells[6] ?? "",
				thirdRate: cells[7] ?? "",
				source: KIRYU_SOURCE,
			});
			return;
		}

		if (currentFrameNo && cells.length >= 6) {
			const entry = entryByFrame.get(currentFrameNo) ?? {};
			courseResults.push({
				frameNo: currentFrameNo,
				registrationNo: entry.registrationNo ?? "",
				playerName: entry.playerName ?? currentPlayerName,
				className: entry.className ?? "",
				course: cells[0] ?? "",
				entryRate: cells[1] ?? "",
				averageStart: cells[2] ?? "",
				firstRate: cells[3] ?? "",
				secondRate: cells[4] ?? "",
				thirdRate: cells[5] ?? "",
				source: KIRYU_SOURCE,
			});
		}
	});

	return { frameLast10, courseResults };
}

function parseKiryuScoreRateGuide(html, entries = []) {
	const $ = load(html);
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const rows = [];

	$("table.mt_20 tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		const frameNo = parseFrameNo(cells[0]);
		if (!frameNo || !cells[1]) {
			return;
		}

		const profile = parseKiryuProfile(cells[1]);
		const entry = entryByFrame.get(frameNo) ?? {};
		rows.push({
			frameNo,
			registrationNo: profile.registrationNo || entry.registrationNo || "",
			registerNo: profile.registrationNo || entry.registrationNo || "",
			playerName: profile.playerName || entry.playerName || "",
			className: profile.className || entry.className || "",
			averageStart: entry.averageStart || "",
			winRate: entry.nationalWinRate || "",
			secondRate: entry.nationalSecondRate || "",
			localWinRate: entry.localWinRate || "",
			localSecondRate: entry.localSecondRate || "",
			motorNo: entry.motorNo || "",
			motorSecondRate: entry.motorSecondRate || "",
			scoreRate: cells[2] ?? "",
			rank: cells[3] ?? "",
			pointIfFirst: cells[4] ?? "",
			pointIfSecond: cells[5] ?? "",
			pointIfThird: cells[6] ?? "",
			pointIfFourth: cells[7] ?? "",
			pointIfFifth: cells[8] ?? "",
			pointIfSixth: cells[9] ?? "",
			quickRaceNo: cells[10] ?? entry.quickRaceNo ?? "",
			source: KIRYU_SOURCE,
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseKiryuTimerank(html) {
	const $ = load(html);
	const rows = [];

	$("table.table tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 6 || !/^\d+/.test(cells[0])) {
			return;
		}

		rows.push({
			rank: cells[0] ?? "",
			registrationNo: cells[1] ?? "",
			playerName: cells[2] ?? "",
			motorNo: cells[3] ?? "",
			motorSecondRate: cells[4] ?? "",
			boatNo: cells[5] ?? "",
			boatSecondRate: cells[6] ?? "",
			preInspectionTime: cells[7] ?? "",
			source: KIRYU_SOURCE,
		});
	});

	return rows;
}

function parseKiryuMotorRank(html) {
	const $ = load(html);
	const rows = [];

	$("table.table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		const motorNo = cells[0];
		if (!/^\d+$/.test(motorNo ?? "")) {
			return;
		}

		rows.push({
			motorNo,
			calculationPeriod: cells[1] ?? "",
			seriesCount: cells[2] ?? "",
			motorSecondRate: cells[3] ?? "",
			motorWinRate: cells[4] ?? "",
			accidentRate: cells[5] ?? "",
			firstCount: cells[6] ?? "",
			secondCount: cells[7] ?? "",
			thirdCount: cells[8] ?? "",
			starts: cells[9] ?? "",
			finals: cells[10] ?? "",
			championships: cells[11] ?? "",
			source: KIRYU_SOURCE,
		});
	});

	return rows;
}

function parseKiryuBoatRank(html) {
	const $ = load(html);
	const rows = [];

	$("table.table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		const boatNo = cells[0];
		if (!/^\d+$/.test(boatNo ?? "")) {
			return;
		}

		rows.push({
			boatNo,
			calculationPeriod: cells[1] ?? "",
			seriesCount: cells[2] ?? "",
			boatSecondRate: cells[3] ?? "",
			boatWinRate: cells[4] ?? "",
			accidentRate: cells[5] ?? "",
			firstCount: cells[6] ?? "",
			secondCount: cells[7] ?? "",
			thirdCount: cells[8] ?? "",
			starts: cells[9] ?? "",
			finals: cells[10] ?? "",
			championships: cells[11] ?? "",
			source: KIRYU_SOURCE,
		});
	});

	return rows;
}

function parseKiryuMotorHistory(html, motorNo) {
	const $ = load(html);
	const rows = [];

	$("table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 4 || cells[0] === "使用期間") {
			return;
		}

		rows.push({
			motorNo: String(motorNo),
			dateRange: cells[0] ?? "",
			grade: cells[1] ?? "",
			playerName: cells[2] ?? "",
			results: cells[3] ?? "",
			source: KIRYU_SOURCE,
		});
	});

	return rows.slice(0, 5);
}

function parseKiryuWaterSurfaceInfo(html) {
	const $ = load(html);
	const pointRows = {};
	$("table.point tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		for (let index = 0; index < cells.length; index += 2) {
			if (cells[index] && cells[index + 1]) {
				pointRows[cells[index]] = cells[index + 1];
			}
		}
	});

	const courseRates = [];
	const courseTable = $("table.course").first();
	const firstRates = $(courseTable).find("tr").eq(2).children("th,td").map((_, cell) => readCellText($, cell)).get().slice(1);
	const secondRates = $(courseTable).find("tr").eq(3).children("th,td").map((_, cell) => readCellText($, cell)).get().slice(1);
	const thirdRates = $(courseTable).find("tr").eq(4).children("th,td").map((_, cell) => readCellText($, cell)).get().slice(1);
	for (let index = 0; index < 6; index += 1) {
		courseRates.push({
			course: String(index + 1),
			firstRate: firstRates[index] ?? "",
			secondRate: secondRates[index] ?? "",
			thirdRate: thirdRates[index] ?? "",
		});
	}

	const text = [
		pointRows["水面特性"] ? `水面特性: ${pointRows["水面特性"]}` : "",
		pointRows["レースの特性"] ? `レース特性: ${pointRows["レースの特性"]}` : "",
	].filter(Boolean).join(" / ");

	return {
		source: KIRYU_SOURCE,
		surfaceSummary: [
			pointRows["水質"] ? `水質 ${pointRows["水質"]}` : "",
			pointRows["流れ：水位変化"] ? `水位変化 ${pointRows["流れ：水位変化"]}` : "",
			pointRows["チルト角度"] ? `チルト ${pointRows["チルト角度"]}` : "",
		].filter(Boolean).join(" / "),
		featureSummary: text,
		courseSummary: courseRates.map((row) => `${row.course}コース 1着${row.firstRate}% 2着${row.secondRate}% 3着${row.thirdRate}%`).join(" / "),
		waterQuality: pointRows["水質"] ?? "",
		waterLevelChange: pointRows["流れ：水位変化"] ?? "",
		tiltRange: pointRows["チルト角度"] ?? "",
		waterSurface: pointRows["水面特性"] ?? "",
		raceCharacteristics: pointRows["レースの特性"] ?? "",
		courseRates,
		description: text,
		summary: text,
	};
}

function createKiryuMotorSummary(entries, timerankRows, motorRows, boatRows, motorHistoryByNo = new Map()) {
	const timerankByRegistration = new Map(timerankRows.map((row) => [row.registrationNo, row]));
	const timerankByName = new Map(timerankRows.map((row) => [row.playerName.replace(/\s+/g, ""), row]));
	const motorByNo = new Map(motorRows.map((row) => [row.motorNo, row]));
	const boatByNo = new Map(boatRows.map((row) => [row.boatNo, row]));

	return entries.map((entry) => {
		const timerank = timerankByRegistration.get(entry.registrationNo) ?? timerankByName.get(entry.playerName.replace(/\s+/g, "")) ?? {};
		const motorNo = entry.motorNo || timerank.motorNo || "";
		const boatNo = entry.boatNo || timerank.boatNo || "";
		const motor = motorByNo.get(motorNo) ?? {};
		const boat = boatByNo.get(boatNo) ?? {};
		const historyEntries = motorHistoryByNo.get(motorNo) ?? [];
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			motorNo,
			motorSecondRate: entry.motorSecondRate || timerank.motorSecondRate || motor.motorSecondRate || "",
			motorWinRate: motor.motorWinRate || "",
			finals: motor.finals || "",
			championships: motor.championships || "",
			boatNo,
			boatSecondRate: entry.boatSecondRate || timerank.boatSecondRate || boat.boatSecondRate || "",
			boatWinRate: boat.boatWinRate || "",
			preInspectionTime: timerank.preInspectionTime || "",
			currentUser: entry.playerName,
			previousUser: historyEntries[0]?.playerName ?? "",
			recentResults: historyEntries.map((item) => [item.dateRange, item.playerName, item.results].filter(Boolean).join(" ")).join(" / ") || (motor.calculationPeriod ? `算出期間 ${motor.calculationPeriod}` : ""),
			historyEntries,
			comment: [
				motor.motorWinRate ? `モーター勝率 ${motor.motorWinRate}` : "",
				timerank.preInspectionTime ? `前検 ${timerank.preInspectionTime}` : "",
				boat.boatWinRate ? `ボート勝率 ${boat.boatWinRate}` : "",
			].filter(Boolean).join(" / "),
			source: KIRYU_SOURCE,
		};
	});
}

async function createKiryuVenue(feed, date) {
	const kiryuVenue = findVenue(feed, KIRYU_VENUE_NAME);
	if (!kiryuVenue) {
		console.log("[venue-extras] kiryu: not held today");
		return null;
	}

	try {
		const [timerankHtml, motorHtml, boatHtml, waterHtml] = await Promise.all([
			fetchKiryuHtml(KIRYU_TIMERANK_URL).catch(() => ""),
			fetchKiryuHtml("https://www.kiryu-kyotei.com/modules/datafile/?page=index_mrankdtl&start=13&dtl=13").catch(async () => fetchKiryuHtml(KIRYU_MOTOR_RANK_URL).catch(() => "")),
			fetchKiryuHtml(KIRYU_BOAT_RANK_URL).catch(() => ""),
			fetchKiryuHtml(KIRYU_WATER_SURFACE_URL).catch(() => ""),
		]);
		const timerankRows = parseKiryuTimerank(timerankHtml);
		const motorRows = parseKiryuMotorRank(motorHtml);
		const boatRows = parseKiryuBoatRank(boatHtml);
		const waterSurfaceInfo = parseKiryuWaterSurfaceInfo(waterHtml);
		const races = getRaceList(kiryuVenue);
		const raceHtmlByNo = new Map();

		for (const race of races) {
			const raceNo = Number(race.raceNo);
			const [syussouHtml, cyokuzenHtml, waku10Html, tokuhayamiHtml] = await Promise.all([
				fetchKiryuHtml(toKiryuYosouUrl({ date, raceNo, type: "syussou" })).catch(() => ""),
				fetchKiryuHtml(toKiryuYosouUrl({ date, raceNo, type: "cyokuzen" })).catch(() => ""),
				fetchKiryuHtml(toKiryuYosouUrl({ date, raceNo, type: "waku10_cource" })).catch(() => ""),
				fetchKiryuHtml(toKiryuYosouUrl({ date, raceNo, type: "tokuhayami" })).catch(() => ""),
			]);
			raceHtmlByNo.set(raceNo, { syussouHtml, cyokuzenHtml, waku10Html, tokuhayamiHtml });
			await sleep(REQUEST_INTERVAL_MS);
		}

		const parsedSyussouByRaceNo = new Map();
		const motorNos = new Set();
		for (const race of races) {
			const raceNo = Number(race.raceNo);
			const parsedSyussou = parseKiryuSyussou(raceHtmlByNo.get(raceNo)?.syussouHtml ?? "");
			parsedSyussouByRaceNo.set(raceNo, parsedSyussou);
			for (const entry of parsedSyussou.entries) {
				if (entry.motorNo) {
					motorNos.add(entry.motorNo);
				}
			}
		}
		const motorHistoryByNo = new Map();
		for (const motorNo of motorNos) {
			const historyHtml = await fetchKiryuHtml(toKiryuMotorHistoryUrl(motorNo)).catch(() => "");
			motorHistoryByNo.set(motorNo, parseKiryuMotorHistory(historyHtml, motorNo));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const raceExtras = races.map((race) => {
			const raceNo = Number(race.raceNo);
			const html = raceHtmlByNo.get(raceNo) ?? {};
			const { entries, sectionResults } = parsedSyussouByRaceNo.get(raceNo) ?? { entries: [], sectionResults: [] };
			const cyokuzen = parseKiryuCyokuzen(html.cyokuzenHtml ?? "");
			const { frameLast10, courseResults } = parseKiryuWaku10Course(html.waku10Html ?? "", entries);
			const scoreQuickLook = parseKiryuScoreRateGuide(html.tokuhayamiHtml ?? "", entries);
			const motorSummary = createKiryuMotorSummary(entries, timerankRows, motorRows, boatRows, motorHistoryByNo);
			const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
			const beforeInfo = cyokuzen.beforeInfo.map((row) => ({
				...row,
				motorNo: entryByFrame.get(row.frameNo)?.motorNo ?? "",
			}));
			const originalExhibition = cyokuzen.originalExhibition.map((row) => ({
				...row,
				motorNo: entryByFrame.get(row.frameNo)?.motorNo ?? "",
			}));
			const weatherCondition = normalizeVenueWeatherCondition(cyokuzen.weatherCondition ?? race?.weatherActual ?? kiryuVenue?.weatherActual ?? null, {
				source: KIRYU_SOURCE,
			});

			return {
				raceNo: race.raceNo,
				status: cyokuzen.beforeInfo.length || scoreQuickLook.length || motorSummary.length || frameLast10.length ? "available" : "waiting-kiryu-data",
				source: KIRYU_SOURCE,
				sourceType: "kiryu-official-extras",
				officialBeforeInfo: {
					status: cyokuzen.beforeInfo.length || cyokuzen.startExhibition.length || scoreQuickLook.length ? "available" : "waiting",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${KIRYU_SOURCE}`,
					exhibitionRows: beforeInfo,
					startExhibition: cyokuzen.startExhibition,
					scoreQuickLook,
					weatherActual: weatherCondition,
					weatherCondition,
				},
				beforeInfo,
				startExhibition: cyokuzen.startExhibition,
				originalExhibition,
				motorSummary,
				scoreQuickLook,
				scoreRateGuide: scoreQuickLook,
				kiryuScoreRateGuide: scoreQuickLook,
				kiryuSectionResults: sectionResults,
				kiryuFrameLast10: frameLast10,
				kiryuCourseResults: courseResults,
				kiryuMotorData: motorSummary,
				kiryuBoatData: motorSummary,
				kiryuMotorHistory: motorSummary,
				kiryuPreInspectionRank: timerankRows,
				waterSurfaceInfo,
				kiryuWaterSurfaceInfo: waterSurfaceInfo,
				weatherCondition,
			};
		});

		const firstRace = raceExtras[0] ?? null;
		console.log(
			`[kiryu extras] before=${firstRace?.beforeInfo?.length ?? 0} start=${firstRace?.startExhibition?.length ?? 0} original=${firstRace?.originalExhibition?.length ?? 0} motor=${firstRace?.motorSummary?.length ?? 0} boat=${firstRace?.kiryuBoatData?.length ?? 0} score=${firstRace?.kiryuScoreRateGuide?.length ?? 0} frame10=${firstRace?.kiryuFrameLast10?.length ?? 0} course=${firstRace?.kiryuCourseResults?.length ? "ok" : "none"} water=${waterSurfaceInfo ? "ok" : "none"} weather=${firstRace?.weatherCondition ? "ok" : "none"}`,
		);

		return {
			venueCode: String(kiryuVenue.venueCode ?? "01"),
			venueName: KIRYU_VENUE_NAME,
			source: KIRYU_SOURCE,
			isAvailable: raceExtras.some((race) => race.status === "available"),
			status: raceExtras.some((race) => race.status === "available") ? "available" : "waiting-kiryu-data",
			note: "桐生公式HTMLから直前情報、スタート展示、独自展示、得点率早見、枠番別10走、進入コース別、モーター/ボート、水面特性を取得。",
			waterSurfaceInfo,
			kiryuWaterSurfaceInfo: waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] kiryu failed: ${error.message}`);
		return {
			venueCode: String(kiryuVenue.venueCode ?? "01"),
			venueName: KIRYU_VENUE_NAME,
			source: KIRYU_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `Kiryu official extras fetch failed: ${error.message}`,
			races: [],
		};
	}
}

function getMiyajimaRaceEntries(race) {
	const racers = Array.isArray(race?.racers) ? race.racers : [];
	return racers.map((racer) => ({
		frameNo: Number(racer.frameNo ?? racer.frame ?? racer.lane ?? racer.boatNumber),
		registrationNo: compactText(racer.registrationNo ?? racer.racerId),
		registerNo: compactText(racer.registrationNo ?? racer.racerId),
		playerName: compactText(racer.playerName ?? racer.name ?? racer.boatRacerName),
		racerName: compactText(racer.playerName ?? racer.name ?? racer.boatRacerName),
		className: compactText(racer.class ?? racer.grade ?? racer.className),
		branch: compactText(racer.branch),
		averageStart: compactText(racer.averageStart ?? racer.avgSt ?? racer.st),
		winRate: compactText(racer.winRate ?? racer.winningRate),
		secondRate: compactText(racer.secondRate ?? racer.twoRate),
		localWinRate: compactText(racer.localWinRate),
		localSecondRate: compactText(racer.localSecondRate),
		motorNo: compactText(racer.motorNo ?? racer.motorNumber),
		motorSecondRate: compactText(racer.motorSecondRate ?? racer.motorTwoRate),
		boatNo: compactText(racer.boatNo ?? racer.boatMotorNo ?? racer.boatEquipmentNo),
		boatSecondRate: compactText(racer.boatSecondRate ?? racer.boatTwoRate),
	})).filter((row) => row.frameNo >= 1 && row.frameNo <= 6);
}

function parseMiyajimaTimerank(html) {
	const $ = load(html);
	const rows = [];

	$("table.raceinfotable").first().find("tr").each((_, row) => {
		const cells = $(row).find("td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 9 || !/^\d+$/.test(cells[0]) || !/^\d{4}$/.test(cells[1])) {
			return;
		}

		rows.push({
			rank: cells[0],
			registrationNo: cells[1],
			registerNo: cells[1],
			playerName: cells[2],
			racerName: cells[2],
			className: cells[3],
			motorNo: cells[4],
			motorSecondRate: cells[5],
			boatNo: cells[6],
			boatSecondRate: cells[7],
			preInspectionTime: cells[8],
			source: MIYAJIMA_SOURCE,
		});
	});

	return rows;
}

function parseMiyajimaScoreRateRows(html) {
	const $ = load(html);
	const rows = [];

	$("table.raceinfotable").first().find("tr").each((_, row) => {
		const cells = $(row).find("td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 8 || !/^\d+$/.test(cells[0]) || !/^\d{4}$/.test(cells[1])) {
			return;
		}

		rows.push({
			rank: cells[0],
			registrationNo: cells[1],
			playerName: cells[2],
			className: cells[3],
			scoreRate: cells[4],
			starts: cells[5],
			score: cells[6],
			deduction: cells[7],
			sectionResults: cells.slice(8, -1).filter(Boolean).join(" / "),
			remarks: cells.at(-1) ?? "",
			source: MIYAJIMA_SOURCE,
		});
	});

	return rows;
}

function parseMiyajimaRaceDataLinks(html) {
	const $ = load(html);
	const links = {};

	$("a[href*='shussou/pdf_file/']").each((_, anchor) => {
		const href = $(anchor).attr("href");
		const label = compactText($(anchor).closest(".thum02").find(".txt").text()) || compactText($(anchor).text());
		if (!href || !label) {
			return;
		}

		const url = new URL(href, MIYAJIMA_TOP_URL).href;
		const key = label.includes("\u9078\u624b\u7bc0\u9593\u6210\u7e3e\u8868") ? "sectionResults" :
			label.includes("\u5c55\u793a\u822a\u8d70\u60c5\u5831\u5c65\u6b74\u4e00\u89a7\u8868") ? "exhibitionHistory" :
			label.includes("\u4f53\u91cd\u5c65\u6b74\u4e00\u89a7\u8868") ? "weightHistory" :
			label.includes("\u6700\u8fd1\u7bc0\u9078\u624b\u6210\u7e3e\u8868\uff08\u5f53\u5730\uff09") ? "localRecent3" :
			label.includes("\u6700\u8fd1\u7bc0\u9078\u624b\u6210\u7e3e\u8868\uff08\u5168\u56fd\uff09") ? "nationalRecent3" :
			label.includes("\u524d\u691c\u822a\u8d70\u30bf\u30a4\u30e0") ? "preInspectionLapTimes" :
			label.includes("\u30e2\u30fc\u30bf\u30fc\u6210\u7e3e\u96c6\u8a08\u8868") ? "motorStats" :
			label.includes("\u30e2\u30fc\u30bf\u30fc\u524d\u56de\u6210\u7e3e\u8868") ? "motorHistory" :
			label.includes("\u30dc\u30fc\u30c8\u6210\u7e3e\u96c6\u8a08\u8868") ? "boatStats" :
			label.includes("\u30dc\u30fc\u30c8\u524d\u56de\u6210\u7e3e\u8868") ? "boatHistory" :
			label.includes("\u9078\u624b\u6210\u7e3e\u8868") ? "racerStats" :
			label.includes("\u9078\u624b\u5225\u6210\u7e3e") ? "racerStartStats" :
			"other";

		if (key !== "other" && !links[key]) {
			links[key] = { label, url, source: MIYAJIMA_SOURCE };
		}
	});

	return links;
}

function toMiyajimaOfficialDate(month, day, targetDate) {
	const target = normalizeTargetDate(targetDate);
	const targetYear = Number.parseInt(target.slice(0, 4), 10);
	const targetMonth = Number.parseInt(target.slice(5, 7), 10);
	let year = Number.isFinite(targetYear) ? targetYear : new Date().getFullYear();
	const parsedMonth = Number.parseInt(month, 10);
	const parsedDay = Number.parseInt(day, 10);

	if (!Number.isInteger(parsedMonth) || !Number.isInteger(parsedDay)) {
		return "";
	}

	if (targetMonth === 12 && parsedMonth === 1) {
		year += 1;
	} else if (targetMonth === 1 && parsedMonth === 12) {
		year -= 1;
	}

	return `${year}-${String(parsedMonth).padStart(2, "0")}-${String(parsedDay).padStart(2, "0")}`;
}

function detectMiyajimaOfficialState(htmlByKey, targetDate) {
	const texts = Object.entries(htmlByKey)
		.map(([key, html]) => {
			const $ = load(html || "");
			const text = $("body").text().replace(/\s+/g, " ").trim();
			return { key, text, title: $("title").text().trim() };
		});
	const combinedText = texts.map((item) => `${item.title} ${item.text}`).join(" ");
	const headerDateMatch = combinedText.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*[^\s]{0,3}\s*(非開催|開催|本日|明日|レース)?/);
	const officialTargetDate = headerDateMatch ? toMiyajimaOfficialDate(headerDateMatch[1], headerDateMatch[2], targetDate) : "";
	const normalizedTargetDate = normalizeTargetDate(targetDate);
	const isNonRaceDay = /非開催|発売はありません|本場[①-⑫0-9]*\s*発売はありません/.test(combinedText);
	const isTomorrowPreview = /明日の情報|翌日開催|翌日/.test(combinedText) ||
		(Boolean(officialTargetDate) && officialTargetDate > normalizedTargetDate);
	const hasRaceCard = /出走表|レース番号|枠番|登番/.test(combinedText) && /1R|2R|3R|4R|5R|6R|7R|8R|9R|10R|11R|12R/.test(combinedText);
	const hasResult = /レース結果|払戻|決まり手|3連単/.test(combinedText);
	const officialDisplayMode = isNonRaceDay
		? "non-race-day"
		: isTomorrowPreview
			? "tomorrow-preview"
			: hasResult
				? "ended"
				: hasRaceCard
					? officialTargetDate === normalizedTargetDate ? "today" : "partial"
					: "partial";
	const warnings = [];

	if (!officialTargetDate) {
		warnings.push("miyajima official target date could not be detected");
	} else if (officialTargetDate !== normalizedTargetDate) {
		warnings.push(`miyajima official target date ${officialTargetDate} differs from feed date ${normalizedTargetDate}`);
	}

	if (officialDisplayMode === "tomorrow-preview") {
		warnings.push("miyajima official page is showing tomorrow preview; active merge is disabled unless target date matches");
	}
	if (officialDisplayMode === "non-race-day") {
		warnings.push("miyajima official page is non-race-day");
	}

	return {
		officialDisplayMode,
		officialTargetDate: officialTargetDate || normalizedTargetDate,
		mergeAllowed: Boolean(officialTargetDate) && officialTargetDate === normalizedTargetDate && !isNonRaceDay,
		warnings,
		pageSummaries: texts.map((item) => ({ key: item.key, title: item.title, hasBody: item.text.length > 0 })),
	};
}

function createMiyajimaSourceStatus({ state, timerankRows, scoreRows, racedataLinks, weatherCondition }) {
	const dateBlocked = !state.mergeAllowed;
	const blockedStatus = state.officialDisplayMode === "non-race-day" ? "non-race-day" : "tomorrow-preview";

	return {
		entryTable: dateBlocked ? blockedStatus : "available",
		officialBeforeInfo: dateBlocked ? blockedStatus : "available",
		startExhibition: dateBlocked ? blockedStatus : "pending",
		originalExhibition: dateBlocked ? blockedStatus : "pending",
		motorSummary: dateBlocked ? blockedStatus : timerankRows.length ? "available" : "parse-empty",
		scoreQuickLook: dateBlocked ? blockedStatus : scoreRows.length ? "available" : "parse-empty",
		miyajimaScoreRateGuide: dateBlocked ? blockedStatus : scoreRows.length ? "available" : "parse-empty",
		miyajimaSectionResults: dateBlocked ? blockedStatus : racedataLinks.sectionResults ? "available" : "pending",
		miyajimaFrameLast10: dateBlocked ? blockedStatus : racedataLinks.racerStats ? "available" : "pending",
		miyajimaNationalRecent3: dateBlocked ? blockedStatus : racedataLinks.nationalRecent3 ? "available" : "pending",
		miyajimaLocalRecent3: dateBlocked ? blockedStatus : racedataLinks.localRecent3 ? "available" : "pending",
		miyajimaCourseResults: dateBlocked ? blockedStatus : "available",
		miyajimaMotorHistory: dateBlocked ? blockedStatus : timerankRows.length ? "available" : "parse-empty",
		miyajimaPreInspectionRank: dateBlocked ? blockedStatus : timerankRows.length ? "available" : "parse-empty",
		motorLotteryAndPrecheck: dateBlocked ? blockedStatus : timerankRows.length ? "available" : "parse-empty",
		scoreRanking: dateBlocked ? blockedStatus : scoreRows.length ? "available" : "parse-empty",
		frameCourseAcquisitionRates: dateBlocked ? blockedStatus : "available",
		courseSummary: dateBlocked ? blockedStatus : "available",
		waterSurfaceInfo: dateBlocked ? blockedStatus : "available",
		weatherCondition: dateBlocked ? blockedStatus : weatherCondition ? "available" : "pending",
	};
}

async function fetchMiyajimaWeatherCondition() {
	try {
		const text = await fetchHtml(MIYAJIMA_WEATHER_LIVE_URL);
		const parsed = JSON.parse(text);
		const item = Array.isArray(parsed?.Items) ? parsed.Items[0] : null;
		if (!item) {
			return null;
		}

		return normalizeVenueWeatherCondition({
			windDirection: item.Dm ? `${item.Dm}\u00b0` : "",
			windDirectionText: item.Dm ? `${item.Dm}\u00b0` : "",
			windSpeed: item.Sm !== undefined ? `${item.Sm}m/s` : "",
			temperature: item.Ta !== undefined ? `${item.Ta}\u2103` : "",
			airTemperature: item.Ta !== undefined ? `${item.Ta}\u2103` : "",
			waterTemperature: item.Th !== undefined ? `${item.Th}\u2103` : "",
			pressure: item.Pa !== undefined ? `${item.Pa}hPa` : "",
			humidity: item.Ua !== undefined ? `${item.Ua}%` : "",
			rainfall: item.Ra !== undefined ? `${item.Ra}mm` : "",
			observedAt: compactText(item.logtime),
			updatedAt: compactText(item.logtime),
			source: MIYAJIMA_SOURCE,
			sourceUrl: MIYAJIMA_WEATHER_LIVE_URL,
			sourceLabel: "\u5bae\u5cf6\u516c\u5f0f\u6c34\u9762\u6c17\u8c61\u60c5\u5831LIVE",
		}, {
			source: MIYAJIMA_SOURCE,
			sourceUrl: MIYAJIMA_WEATHER_LIVE_URL,
			sourceLabel: "\u5bae\u5cf6\u516c\u5f0f\u6c34\u9762\u6c17\u8c61\u60c5\u5831LIVE",
		});
	} catch (error) {
		console.warn(`[venue-extras] miyajima weather failed: ${error.message}`);
		return null;
	}
}

function createMiyajimaMotorSummary(entries, timerankRows) {
	const byRegistration = new Map(timerankRows.map((row) => [row.registrationNo, row]));
	const byMotorNo = new Map(timerankRows.map((row) => [row.motorNo, row]));

	return entries.map((entry) => {
		const timerank = byRegistration.get(entry.registrationNo) ?? byMotorNo.get(entry.motorNo) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			className: entry.className,
			motorNo: timerank.motorNo || entry.motorNo,
			motorSecondRate: timerank.motorSecondRate || entry.motorSecondRate,
			motorWinRate: "",
			boatNo: timerank.boatNo || entry.boatNo,
			boatSecondRate: timerank.boatSecondRate || entry.boatSecondRate,
			boatWinRate: "",
			preInspectionTime: timerank.preInspectionTime || "",
			previousUser: "",
			recentResults: timerank.rank ? `\u524d\u691c\u9806\u4f4d ${timerank.rank}` : "",
			motorGrade: "",
			comment: timerank.preInspectionTime ? `\u524d\u691c\u30bf\u30a4\u30e0 ${timerank.preInspectionTime}` : "",
			source: MIYAJIMA_SOURCE,
		};
	}).filter((row) => row.motorNo || row.boatNo || row.preInspectionTime);
}

function createMiyajimaScoreRows(entries, scoreRows, officialRows = []) {
	const byRegistration = new Map(scoreRows.map((row) => [row.registrationNo, row]));
	const officialByFrame = new Map(officialRows.map((row) => [row.frameNo, row]));

	return entries.map((entry) => {
		const score = byRegistration.get(entry.registrationNo) ?? {};
		const official = officialByFrame.get(entry.frameNo) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			className: entry.className,
			branch: entry.branch,
			averageStart: entry.averageStart || official.averageStart || "",
			winRate: entry.winRate || official.winRate || "",
			secondRate: entry.secondRate || official.secondRate || "",
			localWinRate: entry.localWinRate || official.localWinRate || "",
			localSecondRate: entry.localSecondRate || official.localSecondRate || "",
			motorNo: entry.motorNo || official.motorNo || "",
			motorSecondRate: entry.motorSecondRate || official.motorSecondRate || "",
			scoreRate: score.scoreRate || official.scoreRate || "",
			score: score.score || "",
			deduction: score.deduction || "",
			starts: score.starts || "",
			sectionResults: score.sectionResults || "",
			remarks: score.remarks || "",
			source: score.source || BOATRACE_OFFICIAL_SOURCE,
		};
	});
}

function createMiyajimaOriginalExhibition(entries, beforeInfo) {
	const beforeByFrame = new Map(beforeInfo.map((row) => [row.frameNo, row]));
	return entries.map((entry) => {
		const before = beforeByFrame.get(entry.frameNo) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			registerNo: entry.registrationNo,
			playerName: entry.playerName,
			racerName: entry.playerName,
			className: entry.className,
			weight: before.weight || "",
			weightAdjustment: before.weightAdjustment || before.adjustment || "",
			adjustment: before.adjustment || before.weightAdjustment || "",
			tilt: before.tilt || "",
			exhibitionTime: before.exhibitionTime || "",
			motorNo: entry.motorNo,
			lapTime: "",
			turnTime: "",
			straightTime: "",
			originalTime: "",
			lapMemo: "\u5bae\u5cf6\u516c\u5f0fHTML\u3067\u306f\u5468\u56de\u30bf\u30a4\u30e0/\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30bf\u30a4\u30e0\u306e\u30c6\u30ad\u30b9\u30c8\u8868\u306f\u672a\u78ba\u8a8d",
			sourceLabel: "\u5bae\u5cf6\u516c\u5f0f\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30bf\u30a4\u30e0",
			source: `${BOATRACE_OFFICIAL_SOURCE}+${MIYAJIMA_SOURCE}`,
		};
	}).filter((row) => row.exhibitionTime || row.tilt || row.motorNo);
}

function createMiyajimaAvailabilityRows(entries, key, link) {
	if (!link) {
		return [];
	}

	return entries.map((entry) => ({
		frameNo: entry.frameNo,
		registrationNo: entry.registrationNo,
		playerName: entry.playerName,
		className: entry.className,
		sourceLabel: link.label,
		sourceUrl: link.url,
		source: MIYAJIMA_SOURCE,
		status: "available-official-pdf",
	}));
}

function createMiyajimaCourseRows(entries) {
	return entries.map((entry) => ({
		frameNo: entry.frameNo,
		registrationNo: entry.registrationNo,
		playerName: entry.playerName,
		className: entry.className,
		courseRows: Array.from({ length: 6 }, (_, index) => ({
			courseNo: index + 1,
			entryRate: "",
			averageStart: "",
			firstRate: "",
			secondRate: "",
			thirdRate: "",
			fourthRate: "",
			fifthRate: "",
			sixthRate: "",
		})),
		source: MIYAJIMA_SOURCE,
		sourceLabel: "\u5bae\u5cf6\u516c\u5f0f\u7af6\u8d70\u6c34\u9762\u30fb\u9032\u5165\u30b3\u30fc\u30b9\u5225\u60c5\u5831",
	}));
}

async function createMiyajimaVenue(feed, date) {
	const miyajimaVenue = findVenue(feed, MIYAJIMA_VENUE_NAME);
	if (!miyajimaVenue) {
		console.log("[venue-extras] miyajima: not held today");
		return null;
	}

	try {
		const [topHtml, racecardHtml, timerankHtml, scoreHtml, racedataHtml, resultsHtml, surfaceHtml, weatherCondition] = await Promise.all([
			fetchHtml(MIYAJIMA_TOP_URL).catch(() => ""),
			fetchHtml(MIYAJIMA_RACECARD_URL).catch(() => ""),
			fetchHtml(MIYAJIMA_TIMERANK_URL).catch(() => ""),
			fetchHtml(MIYAJIMA_SCORE_RATE_URL).catch(() => ""),
			fetchHtml(MIYAJIMA_RACEDATA_URL).catch(() => ""),
			fetchHtml(MIYAJIMA_RESULTS_URL).catch(() => ""),
			fetchHtml(MIYAJIMA_SURFACE_URL).catch(() => ""),
			fetchMiyajimaWeatherCondition(),
		]);

		const officialState = detectMiyajimaOfficialState({
			top: topHtml,
			racecard: racecardHtml,
			racedata: racedataHtml,
			timerank: timerankHtml,
			score: scoreHtml,
			results: resultsHtml,
			surface: surfaceHtml,
		}, date);
		const timerankRows = parseMiyajimaTimerank(timerankHtml);
		const scoreRows = parseMiyajimaScoreRateRows(scoreHtml);
		const racedataLinks = parseMiyajimaRaceDataLinks(racedataHtml);
		const sourceStatus = createMiyajimaSourceStatus({ state: officialState, timerankRows, scoreRows, racedataLinks, weatherCondition });
		const activeTimerankRows = officialState.mergeAllowed ? timerankRows : [];
		const activeScoreRows = officialState.mergeAllowed ? scoreRows : [];
		const activeRacedataLinks = officialState.mergeAllowed ? racedataLinks : {};
		const races = getRaceList(miyajimaVenue);
		const waterSurfaceInfo = {
			surfaceSummary: "\u5bae\u5cf6\u516c\u5f0f\u306e\u6c34\u9762\u6c17\u8c61LIVE\u3068\u7af6\u8d70\u6c34\u9762\u30fb\u9032\u5165\u30b3\u30fc\u30b9\u5225\u60c5\u5831\u3092\u78ba\u8a8d\u5bfe\u8c61\u3068\u3057\u3066\u4fdd\u5b58",
			featureSummary: "\u6c17\u8c61LIVE\u304b\u3089\u98a8\u901f\u30fb\u6c17\u6e29\u30fb\u6c34\u6e29\u30fb\u6c17\u5727\u30fb\u6e7f\u5ea6\u30fb\u96e8\u91cf\u3092\u53d6\u5f97",
			courseSummary: "\u9032\u5165\u30b3\u30fc\u30b9\u5225\u60c5\u5831\u306f\u5bae\u5cf6\u516c\u5f0f\u5c0e\u7dda\u78ba\u8a8d\u6e08\u307f",
			source: MIYAJIMA_SOURCE,
		};

		const raceExtras = races.map((race) => {
			const entries = getMiyajimaRaceEntries(race);
			const baseOfficialBeforeInfo = buildOfficialBeforeInfoForRace(race);
			const beforeInfo = baseOfficialBeforeInfo.exhibitionRows.map((row) => {
				const entry = entries.find((item) => item.frameNo === row.frameNo) ?? {};
				return {
					...row,
					playerName: entry.playerName || row.playerName,
					registrationNo: entry.registrationNo || "",
					registerNo: entry.registrationNo || "",
					className: entry.className || "",
					weight: row.weight || "",
					weightAdjustment: row.weightAdjustment || "",
					adjustment: row.adjustment || row.weightAdjustment || "",
					motorNo: entry.motorNo || "",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${MIYAJIMA_SOURCE}`,
				};
			});
			const startExhibition = baseOfficialBeforeInfo.startExhibition.map((row) => {
				const entry = entries.find((item) => item.frameNo === row.frameNo) ?? {};
				return {
					...row,
					playerName: entry.playerName || "",
					className: entry.className || "",
					registerNo: entry.registrationNo || "",
					exhibitionTime: beforeInfo.find((item) => item.frameNo === row.frameNo)?.exhibitionTime || "",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${MIYAJIMA_SOURCE}`,
				};
			});
			const scoreQuickLook = createMiyajimaScoreRows(entries, activeScoreRows, baseOfficialBeforeInfo.scoreQuickLook);
			const motorSummary = createMiyajimaMotorSummary(entries, activeTimerankRows);
			const originalExhibition = createMiyajimaOriginalExhibition(entries, beforeInfo);
			const miyajimaFrameLast10 = createMiyajimaAvailabilityRows(entries, "frameLast10", activeRacedataLinks.racerStats);
			const miyajimaNationalRecent3 = createMiyajimaAvailabilityRows(entries, "nationalRecent3", activeRacedataLinks.nationalRecent3);
			const miyajimaLocalRecent3 = createMiyajimaAvailabilityRows(entries, "localRecent3", activeRacedataLinks.localRecent3);
			const miyajimaSectionResults = createMiyajimaAvailabilityRows(entries, "sectionResults", activeRacedataLinks.sectionResults);
			const miyajimaCourseResults = officialState.mergeAllowed ? createMiyajimaCourseRows(entries) : [];
			const mergedWeather = mergeVenueWeatherCondition(
				baseOfficialBeforeInfo.weatherCondition ?? race?.weatherActual ?? miyajimaVenue?.weatherActual,
				weatherCondition,
			);
			const raceSourceStatus = {
				entryTable: sourceStatus.entryTable,
				officialBeforeInfo: sourceStatus.officialBeforeInfo,
				startExhibition: sourceStatus.startExhibition,
				originalExhibition: sourceStatus.originalExhibition,
				motorSummary: sourceStatus.motorSummary,
				scoreQuickLook: sourceStatus.scoreQuickLook,
				miyajimaScoreRateGuide: sourceStatus.miyajimaScoreRateGuide,
				miyajimaSectionResults: sourceStatus.miyajimaSectionResults,
				miyajimaFrameLast10: sourceStatus.miyajimaFrameLast10,
				miyajimaNationalRecent3: sourceStatus.miyajimaNationalRecent3,
				miyajimaLocalRecent3: sourceStatus.miyajimaLocalRecent3,
				miyajimaCourseResults: sourceStatus.miyajimaCourseResults,
				miyajimaMotorHistory: sourceStatus.miyajimaMotorHistory,
				waterSurfaceInfo: sourceStatus.waterSurfaceInfo,
				weatherCondition: sourceStatus.weatherCondition,
			};
			const isRaceAvailable = officialState.mergeAllowed && (beforeInfo.length || startExhibition.length || motorSummary.length || scoreQuickLook.length);

			return {
				raceNo: race.raceNo,
				status: isRaceAvailable ? "available" : officialState.officialDisplayMode,
				source: MIYAJIMA_SOURCE,
				sourceType: "miyajima-official-extras",
				sourceStatus: raceSourceStatus,
				warnings: officialState.warnings,
				officialDisplayMode: officialState.officialDisplayMode,
				officialTargetDate: officialState.officialTargetDate,
				officialBeforeInfo: {
					...baseOfficialBeforeInfo,
					status: isRaceAvailable && (beforeInfo.length || startExhibition.length || scoreQuickLook.length) ? "available" : officialState.officialDisplayMode,
					source: `${BOATRACE_OFFICIAL_SOURCE}+${MIYAJIMA_SOURCE}`,
					exhibitionRows: beforeInfo,
					startExhibition,
					scoreQuickLook,
					weatherActual: mergedWeather,
					weatherCondition: mergedWeather,
				},
				beforeInfo,
				startExhibition,
				originalExhibition,
				motorSummary,
				scoreRateGuide: scoreQuickLook,
				miyajimaScoreRateGuide: scoreQuickLook,
				miyajimaSectionResults,
				miyajimaFrameLast10,
				miyajimaNationalRecent3,
				miyajimaLocalRecent3,
				miyajimaCourseResults,
				miyajimaMotorData: motorSummary,
				miyajimaBoatData: motorSummary,
				miyajimaMotorHistory: motorSummary,
				waterSurfaceInfo,
				miyajimaWaterSurfaceInfo: waterSurfaceInfo,
				weatherCondition: mergedWeather,
			};
		});

		const firstRace = raceExtras[0] ?? null;
		console.log(
			`[miyajima extras] before=${firstRace?.beforeInfo?.length ?? 0} start=${firstRace?.startExhibition?.length ?? 0} original=${firstRace?.originalExhibition?.length ?? 0} motor=${firstRace?.motorSummary?.length ?? 0} boat=${firstRace?.miyajimaBoatData?.length ?? 0} score=${firstRace?.miyajimaScoreRateGuide?.length ?? 0} frame10=${firstRace?.miyajimaFrameLast10?.length ?? 0} national3=${firstRace?.miyajimaNationalRecent3?.length ?? 0} local3=${firstRace?.miyajimaLocalRecent3?.length ?? 0} course=${firstRace?.miyajimaCourseResults?.length ? "ok" : "none"} water=${waterSurfaceInfo ? "ok" : "none"} weather=${firstRace?.weatherCondition ? "ok" : "none"}`,
		);

		return {
			venueCode: String(miyajimaVenue.venueCode ?? "17"),
			venueName: MIYAJIMA_VENUE_NAME,
			source: MIYAJIMA_SOURCE,
			isAvailable: officialState.mergeAllowed && raceExtras.some((race) => race.status === "available"),
			status: officialState.mergeAllowed && raceExtras.some((race) => race.status === "available") ? "available" : officialState.officialDisplayMode,
			sourceStatus,
			warnings: officialState.warnings,
			officialDisplayMode: officialState.officialDisplayMode,
			officialTargetDate: officialState.officialTargetDate,
			officialPageSummaries: officialState.pageSummaries,
			note: "Miyajima official extras from before info, timerank, score rank, race data links, and weather live.",
			motorLotteryAndPrecheck: activeTimerankRows,
			scoreRanking: activeScoreRows,
			frameCourseAcquisitionRates: officialState.mergeAllowed ? createMiyajimaCourseRows(getMiyajimaRaceEntries(races[0])).flatMap((row) => row.courseRows ?? []) : [],
			courseSummary: officialState.mergeAllowed ? {
				source: MIYAJIMA_SOURCE,
				sourceLabel: "\u5bae\u5cf6\u516c\u5f0f\u7af6\u8d70\u6c34\u9762\u30fb\u9032\u5165\u30b3\u30fc\u30b9\u5225\u60c5\u5831",
				summary: "\u5bae\u5cf6\u516c\u5f0f\u306e\u5c0e\u7dda\u3092\u4fdd\u5b58\u3002\u6570\u5024\u8868\u306f\u516c\u5f0fHTML\u304b\u3089\u5b89\u5168\u306b\u62bd\u51fa\u3067\u304d\u308b\u5834\u5408\u306e\u307f\u62e1\u5f35\u3059\u308b\u3002",
			} : null,
			miyajimaOfficialLinks: activeRacedataLinks,
			waterSurfaceInfo,
			miyajimaWaterSurfaceInfo: waterSurfaceInfo,
			weatherCondition,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] miyajima failed: ${error.message}`);
		return {
			venueCode: String(miyajimaVenue.venueCode ?? "17"),
			venueName: MIYAJIMA_VENUE_NAME,
			source: MIYAJIMA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `Miyajima official extras fetch failed: ${error.message}`,
			races: [],
		};
	}
}

function getAmagasakiRaceEntries(race) {
	const racers = Array.isArray(race?.racers) ? race.racers : [];
	return racers.map((racer) => ({
		frameNo: Number(racer.frameNo ?? racer.frame ?? racer.boatNumber),
		registrationNo: compactText(racer.registrationNo ?? racer.racerId),
		registerNo: compactText(racer.registrationNo ?? racer.racerId),
		playerName: compactText(racer.playerName ?? racer.name ?? racer.boatRacerName),
		racerName: compactText(racer.playerName ?? racer.name ?? racer.boatRacerName),
		className: compactText(racer.class ?? racer.grade ?? racer.className),
		branch: compactText(racer.branch),
		averageStart: compactText(racer.averageStart ?? racer.avgSt ?? racer.st),
		winRate: compactText(racer.winRate ?? racer.winningRate),
		secondRate: compactText(racer.secondRate ?? racer.twoRate),
		localWinRate: compactText(racer.localWinRate),
		localSecondRate: compactText(racer.localSecondRate),
		motorNo: compactText(racer.motorNo ?? racer.motorNumber),
		motorSecondRate: compactText(racer.motorSecondRate ?? racer.motorTwoRate),
		boatNo: compactText(racer.boatNo ?? racer.boatMotorNo ?? racer.boatEquipmentNo),
		boatSecondRate: compactText(racer.boatSecondRate ?? racer.boatTwoRate),
	})).filter((row) => row.frameNo >= 1 && row.frameNo <= 6);
}

function toAmagasakiCourseUrl(raceNo) {
	return `${AMAGASAKI_COURSE_URL}&race=${Number(raceNo)}`;
}

function parseAmagasakiTimerank(html) {
	const $ = load(html);
	const rows = [];

	$("table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 10 || !/^\d+$/.test(cells[0] ?? "") || !/^\d{4}$/.test(cells[1] ?? "")) {
			return;
		}

		rows.push({
			rank: cells[0],
			registrationNo: cells[1],
			registerNo: cells[1],
			playerName: cells[2],
			racerName: cells[2],
			className: cells[3],
			branch: cells[4],
			motorNo: cells[5],
			motorSecondRate: cells[6],
			boatNo: cells[7],
			boatSecondRate: cells[8],
			preInspectionTime: cells[9],
			source: AMAGASAKI_SOURCE,
		});
	});

	return rows;
}

function parseAmagasakiScoreRows(html) {
	const $ = load(html);
	const rows = [];

	$("table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 9 || !/^\d+$/.test(cells[0] ?? "") || !/^\d{4}$/.test(cells[2] ?? "")) {
			return;
		}

		rows.push({
			rank: cells[0],
			className: cells[1],
			registrationNo: cells[2],
			registerNo: cells[2],
			playerName: cells[3],
			racerName: cells[3],
			branch: cells[4],
			scoreRate: cells[5],
			score: cells[6],
			deduction: cells[7],
			starts: cells[8],
			sectionResults: cells[9] ?? "",
			remarks: cells[10] ?? "",
			source: AMAGASAKI_SOURCE,
		});
	});

	return rows;
}

function parseAmagasakiRaceCourseStats(html) {
	const $ = load(html);
	const rows = [];
	let current = null;

	$("table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 9 || cells[0] === "\u67a0") {
			return;
		}

		if (/^[1-6]$/.test(cells[0] ?? "") && cells.length >= 11) {
			current = {
				frameNo: Number(cells[0]),
				playerName: cells[1],
				racerName: cells[1],
				source: AMAGASAKI_SOURCE,
			};
			rows.push({
				...current,
				courseNo: Number(cells[2]),
				entryCourse: cells[2],
				entryRate: cells[3],
				averageStart: cells[4],
				firstRate: cells[5],
				secondRate: cells[6],
				thirdRate: cells[7],
				fourthRate: cells[8],
				fifthRate: cells[9],
				sixthRate: cells[10],
			});
			return;
		}

		if (current && /^[1-6]$/.test(cells[0] ?? "")) {
			rows.push({
				...current,
				courseNo: Number(cells[0]),
				entryCourse: cells[0],
				entryRate: cells[1] ?? "",
				averageStart: cells[2] ?? "",
				firstRate: cells[3] ?? "",
				secondRate: cells[4] ?? "",
				thirdRate: cells[5] ?? "",
				fourthRate: cells[6] ?? "",
				fifthRate: cells[7] ?? "",
				sixthRate: cells[8] ?? "",
			});
		}
	});

	return rows;
}

function groupAmagasakiCourseRows(rows, entries) {
	const byFrame = new Map();
	for (const row of rows) {
		const frameNo = readRaceFrameNo(row.frameNo);
		if (!frameNo) {
			continue;
		}
		const list = byFrame.get(frameNo) ?? [];
		list.push(row);
		byFrame.set(frameNo, list);
	}

	return entries.map((entry) => ({
		frameNo: entry.frameNo,
		registrationNo: entry.registrationNo,
		playerName: entry.playerName,
		className: entry.className,
		courseRows: (byFrame.get(entry.frameNo) ?? []).sort((left, right) => Number(left.courseNo) - Number(right.courseNo)),
		source: AMAGASAKI_SOURCE,
		sourceUrl: toAmagasakiCourseUrl(entry.raceNo ?? ""),
	})).filter((row) => row.courseRows.length > 0);
}

function createAmagasakiEntriesFromCourseRows(courseRows, timerankRows, scoreRows) {
	const timerankByName = new Map(timerankRows.map((row) => [row.playerName.replace(/\s+/g, ""), row]));
	const scoreByName = new Map(scoreRows.map((row) => [row.playerName.replace(/\s+/g, ""), row]));
	const byFrame = new Map();

	for (const row of courseRows) {
		const frameNo = readRaceFrameNo(row.frameNo);
		const playerName = compactText(row.playerName);
		if (!frameNo || !playerName || byFrame.has(frameNo)) {
			continue;
		}
		const normalizedName = playerName.replace(/\s+/g, "");
		const timerank = timerankByName.get(normalizedName) ?? {};
		const score = scoreByName.get(normalizedName) ?? {};
		byFrame.set(frameNo, {
			frameNo,
			registrationNo: timerank.registrationNo || score.registrationNo || "",
			registerNo: timerank.registrationNo || score.registrationNo || "",
			playerName,
			racerName: playerName,
			className: timerank.className || score.className || "",
			branch: timerank.branch || score.branch || "",
			averageStart: "",
			winRate: "",
			secondRate: "",
			localWinRate: "",
			localSecondRate: "",
			motorNo: timerank.motorNo || "",
			motorSecondRate: timerank.motorSecondRate || "",
			boatNo: timerank.boatNo || "",
			boatSecondRate: timerank.boatSecondRate || "",
		});
	}

	return Array.from(byFrame.values()).sort((left, right) => left.frameNo - right.frameNo);
}

function parseAmagasakiMotorRank(html) {
	const $ = load(html);
	const rows = [];

	$("table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 7 || !/^\d+$/.test(cells[0] ?? "") || !/^\d+$/.test(cells[2] ?? "")) {
			return;
		}

		rows.push({
			rank: cells[0],
			previousRank: cells[1],
			motorNo: cells[2],
			motorSecondRate: cells[3],
			motorWinRate: cells[4],
			finals: cells[5],
			championships: cells[6],
			source: AMAGASAKI_SOURCE,
		});
	});

	return rows;
}

function parseAmagasakiBoatData(html) {
	const $ = load(html);
	const rows = [];

	$("table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 11 || !/^\d+$/.test(cells[0] ?? "")) {
			return;
		}

		rows.push({
			boatNo: cells[0],
			seriesCount: cells[1],
			boatSecondRate: cells[2],
			boatWinRate: cells[3],
			accidentRate: cells[4],
			firstCount: cells[5],
			secondCount: cells[6],
			thirdCount: cells[7],
			starts: cells[8],
			finals: cells[9],
			championships: cells[10],
			source: AMAGASAKI_SOURCE,
		});
	});

	return rows;
}

function parseAmagasakiDemeRows(html) {
	const $ = load(html);
	const rows = [];

	$("table").slice(0, 2).each((tableIndex, table) => {
		$(table).find("tr").each((_, row) => {
			const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
			if (cells.length < 4 || !/^\d+$/.test(cells[0] ?? "")) {
				return;
			}

			rows.push({
				rank: cells[0],
				combination: cells[1],
				shareRate: cells[2],
				averagePayout: cells[3],
				group: tableIndex === 0 ? "top10" : "top20",
				source: AMAGASAKI_SOURCE,
			});
		});
	});

	return rows;
}

function parseAmagasakiResultList(html) {
	const $ = load(html);
	const rows = [];

	$("table").first().find("tr").each((_, row) => {
		const cells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		if (cells.length < 5 || !/^\d+R$/.test(cells[0] ?? "")) {
			return;
		}

		rows.push({
			raceNo: Number.parseInt(cells[0], 10),
			twoExactaCombination: cells[1] ?? "",
			twoExactaPayout: cells[2] ?? "",
			trifectaCombination: cells[3] ?? "",
			trifectaPayout: cells[4] ?? "",
			remarks: cells[5] ?? "",
			source: AMAGASAKI_SOURCE,
		});
	});

	return rows;
}

function parseAmagasakiPdfLinks(html) {
	const $ = load(html);
	const links = {};
	$("a[href]").each((_, anchor) => {
		const href = $(anchor).attr("href");
		const label = readCellText($, anchor);
		if (!href || !/\.pdf(?:\?|$)/i.test(href)) {
			return;
		}
		const url = new URL(href, AMAGASAKI_PDF_URL).href;
		if (label.includes("1R") || label.includes("12R")) {
			links.raceCardPdf = { label, url, source: AMAGASAKI_SOURCE };
		} else if (label.includes("\u524d\u65e5\u4e88\u60f3")) {
			links.preRacePredictionPdf = { label, url, source: AMAGASAKI_SOURCE };
		} else if (label.includes("\u8868\u7d19") || label.includes("\u88cf\u9762")) {
			links.coverPdf = { label, url, source: AMAGASAKI_SOURCE };
		}
	});
	return links;
}

function parseAmagasakiWaterSurfaceInfo(html) {
	const $ = load(html);
	const table0 = $("table").first();
	const cells = table0.find("tr").map((_, row) =>
		$(row).children("th,td").map((__, cell) => readCellText($, cell)).get()
	).get();
	const text = $("body").text().replace(/\s+/g, " ").trim();
	const waterQualityMatch = text.match(/\u6c34\u8cea\s*(\S+)/);
	const tiltMatch = text.match(/\u30c1\u30eb\u30c8\u89d2\u5ea6\s*([^\u6c34]+)/);
	const featureMatch = text.match(/\u6c34\u9762\u7279\u6027\s*([^\u30ec]{20,220})/);
	const raceFeatureMatch = text.match(/\u30ec\u30fc\u30b9\u306e\u7279\u5fb4\s*([^<]{20,260})/);
	const courseRates = [];
	const courseTable = $("table").eq(1);
	courseTable.find("tr").each((_, row) => {
		const rowCells = $(row).children("th,td").map((__, cell) => readCellText($, cell)).get();
		const courseMatch = (rowCells[0] ?? "").match(/^([1-6])\u30b3\u30fc\u30b9$/);
		if (!courseMatch || rowCells.length < 7) {
			return;
		}
		courseRates.push({
			course: courseMatch[1],
			firstRate: rowCells[1],
			secondRate: rowCells[2],
			thirdRate: rowCells[3],
			fourthRate: rowCells[4],
			fifthRate: rowCells[5],
			sixthRate: rowCells[6],
			source: AMAGASAKI_SOURCE,
		});
	});

	const surfaceSummary = [
		waterQualityMatch ? `\u6c34\u8cea ${waterQualityMatch[1]}` : "",
		tiltMatch ? `\u30c1\u30eb\u30c8 ${compactText(tiltMatch[1])}` : "",
	].filter(Boolean).join(" / ");
	const featureSummary = compactText(featureMatch?.[1] ?? "");
	const raceCharacteristics = compactText(raceFeatureMatch?.[1] ?? "");

	return {
		source: AMAGASAKI_SOURCE,
		sourceUrl: AMAGASAKI_WATER_SURFACE_URL,
		surfaceSummary,
		featureSummary,
		courseSummary: courseRates.map((row) => `${row.course}\u30b3\u30fc\u30b9 1\u7740${row.firstRate}% 2\u7740${row.secondRate}% 3\u7740${row.thirdRate}%`).join(" / "),
		waterQuality: waterQualityMatch?.[1] ?? "",
		tiltRange: tiltMatch ? compactText(tiltMatch[1]) : "",
		waterSurface: featureSummary,
		raceCharacteristics,
		courseRates,
		description: [surfaceSummary, featureSummary, raceCharacteristics].filter(Boolean).join(" / "),
		summary: [surfaceSummary, featureSummary].filter(Boolean).join(" / "),
		rawSummary: cells.length ? undefined : "",
	};
}

function createAmagasakiMotorSummary(entries, timerankRows, motorRows, boatRows) {
	const timerankByRegistration = new Map(timerankRows.map((row) => [row.registrationNo, row]));
	const timerankByName = new Map(timerankRows.map((row) => [row.playerName.replace(/\s+/g, ""), row]));
	const motorByNo = new Map(motorRows.map((row) => [row.motorNo, row]));
	const boatByNo = new Map(boatRows.map((row) => [row.boatNo, row]));

	return entries.map((entry) => {
		const timerank = timerankByRegistration.get(entry.registrationNo) ?? timerankByName.get(entry.playerName.replace(/\s+/g, "")) ?? {};
		const motorNo = entry.motorNo || timerank.motorNo || "";
		const boatNo = entry.boatNo || timerank.boatNo || "";
		const motor = motorByNo.get(motorNo) ?? {};
		const boat = boatByNo.get(boatNo) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			registerNo: entry.registrationNo,
			playerName: entry.playerName,
			racerName: entry.playerName,
			className: entry.className,
			motorNo,
			motorSecondRate: entry.motorSecondRate || timerank.motorSecondRate || motor.motorSecondRate || "",
			motorWinRate: motor.motorWinRate || "",
			boatNo,
			boatSecondRate: entry.boatSecondRate || timerank.boatSecondRate || boat.boatSecondRate || "",
			boatWinRate: boat.boatWinRate || "",
			preInspectionTime: timerank.preInspectionTime || "",
			finals: motor.finals || "",
			championships: motor.championships || "",
			comment: [
				timerank.rank ? `\u524d\u691c\u9806\u4f4d ${timerank.rank}` : "",
				timerank.preInspectionTime ? `\u524d\u691c ${timerank.preInspectionTime}` : "",
				motor.motorWinRate ? `\u30e2\u30fc\u30bf\u30fc\u52dd\u7387 ${motor.motorWinRate}` : "",
				boat.boatWinRate ? `\u30dc\u30fc\u30c8\u52dd\u7387 ${boat.boatWinRate}` : "",
			].filter(Boolean).join(" / "),
			source: AMAGASAKI_SOURCE,
		};
	}).filter((row) => row.motorNo || row.boatNo || row.preInspectionTime);
}

function createAmagasakiScoreRows(entries, scoreRows, officialRows = []) {
	const byRegistration = new Map(scoreRows.map((row) => [row.registrationNo, row]));
	const officialByFrame = new Map(officialRows.map((row) => [row.frameNo, row]));

	return entries.map((entry) => {
		const score = byRegistration.get(entry.registrationNo) ?? {};
		const official = officialByFrame.get(entry.frameNo) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			registerNo: entry.registrationNo,
			playerName: entry.playerName,
			racerName: entry.playerName,
			className: entry.className || score.className || official.className || "",
			branch: entry.branch || score.branch || "",
			averageStart: entry.averageStart || official.averageStart || "",
			winRate: entry.winRate || official.winRate || "",
			secondRate: entry.secondRate || official.secondRate || "",
			localWinRate: entry.localWinRate || official.localWinRate || "",
			localSecondRate: entry.localSecondRate || official.localSecondRate || "",
			motorNo: entry.motorNo || official.motorNo || "",
			motorSecondRate: entry.motorSecondRate || official.motorSecondRate || "",
			scoreRate: score.scoreRate || official.scoreRate || "",
			score: score.score || "",
			deduction: score.deduction || "",
			starts: score.starts || "",
			sectionResults: score.sectionResults || "",
			remarks: score.remarks || "",
			source: score.source || BOATRACE_OFFICIAL_SOURCE,
		};
	});
}

function createAmagasakiOriginalExhibition(entries, beforeInfo) {
	const beforeByFrame = new Map(beforeInfo.map((row) => [row.frameNo, row]));
	return entries.map((entry) => {
		const before = beforeByFrame.get(entry.frameNo) ?? {};
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			registerNo: entry.registrationNo,
			playerName: entry.playerName,
			racerName: entry.playerName,
			className: entry.className,
			weight: before.weight || "",
			weightAdjustment: before.weightAdjustment || before.adjustment || "",
			adjustment: before.adjustment || before.weightAdjustment || "",
			tilt: before.tilt || "",
			exhibitionTime: before.exhibitionTime || "",
			motorNo: entry.motorNo,
			boatNo: entry.boatNo,
			lapTime: before.lapTime || before.oneLapTime || "",
			oneLapTime: before.oneLapTime || before.lapTime || "",
			turnTime: before.turnTime || "",
			straightTime: "",
			originalTime: "",
			memo: "\u5c3c\u5d0e\u516c\u5f0f\u306f\u76f4\u7dda\u30bf\u30a4\u30e0\u975e\u63b2\u8f09\u306e\u305f\u3081\u7a7a\u6b04",
			sourceLabel: "\u5c3c\u5d0e\u516c\u5f0f\u76f4\u524d\u30fb\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a",
			source: `${BOATRACE_OFFICIAL_SOURCE}+${AMAGASAKI_SOURCE}`,
		};
	}).filter((row) => row.exhibitionTime || row.tilt || row.motorNo || row.oneLapTime || row.turnTime);
}

function createAmagasakiAvailabilityRows(entries, link, label) {
	if (!link) {
		return [];
	}

	return entries.map((entry) => ({
		frameNo: entry.frameNo,
		registrationNo: entry.registrationNo,
		playerName: entry.playerName,
		className: entry.className,
		sourceLabel: label || link.label,
		sourceUrl: link.url,
		source: AMAGASAKI_SOURCE,
		status: "available-official-pdf",
	}));
}

function createAmagasakiSourceStatus({ timerankRows, scoreRows, courseRowsByRaceNo, pdfLinks, motorRows, boatRows, demeRows, resultRows, waterSurfaceInfo }) {
	return {
		entryTable: "available",
		officialBeforeInfo: "available",
		startExhibition: "available",
		originalExhibition: "pending",
		originalStraightTime: "not-supported",
		motorSummary: timerankRows.length ? "available" : "parse-empty",
		scoreQuickLook: scoreRows.length ? "available" : "parse-empty",
		amagasakiScoreRateGuide: scoreRows.length ? "available" : "parse-empty",
		amagasakiSectionResults: pdfLinks.raceCardPdf ? "available-official-pdf" : "pending",
		amagasakiNationalRecent3: pdfLinks.raceCardPdf ? "available-official-pdf" : "pending",
		amagasakiLocalRecent3: pdfLinks.raceCardPdf ? "available-official-pdf" : "pending",
		amagasakiFrameLast10: pdfLinks.raceCardPdf ? "available-official-pdf" : "pending",
		amagasakiRacerComments: pdfLinks.preRacePredictionPdf ? "available-official-pdf" : "pending",
		amagasakiPreRacePrediction: pdfLinks.preRacePredictionPdf ? "available-official-pdf" : "pending",
		amagasakiCourseResults: Array.from(courseRowsByRaceNo.values()).some((rows) => rows.length) ? "available" : "parse-empty",
		motorLotteryAndPrecheck: timerankRows.length ? "available" : "parse-empty",
		scoreRanking: scoreRows.length ? "available" : "parse-empty",
		amagasakiMotorRanking: motorRows.length ? "available" : "parse-empty",
		amagasakiBoatData: boatRows.length ? "available" : "parse-empty",
		amagasakiDemeRanking: demeRows.length ? "available" : "parse-empty",
		amagasakiResultList: resultRows.length ? "available" : "parse-empty",
		waterSurfaceInfo: waterSurfaceInfo ? "available" : "parse-empty",
		weatherCondition: "available",
	};
}

async function createAmagasakiVenue(feed, date) {
	const amagasakiVenue = findVenue(feed, AMAGASAKI_VENUE_NAME);
	if (!amagasakiVenue) {
		console.log("[venue-extras] amagasaki: not held today");
		return null;
	}

	try {
		const [topHtml, timerankHtml, scoreHtml, resultHtml, pdfHtml, motorHtml, boatHtml, demeHtml, waterHtml] = await Promise.all([
			fetchHtml(AMAGASAKI_TOP_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_TIMERANK_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_SCORE_RATE_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_RESULT_LIST_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_PDF_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_MOTOR_DATA_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_BOAT_DATA_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_DEME_URL).catch(() => ""),
			fetchHtml(AMAGASAKI_WATER_SURFACE_URL).catch(() => ""),
		]);
		const races = getRaceList(amagasakiVenue);
		const courseRowsByRaceNo = new Map();
		for (const race of races) {
			const raceNo = Number(race.raceNo);
			const html = await fetchHtml(toAmagasakiCourseUrl(raceNo)).catch(() => "");
			courseRowsByRaceNo.set(raceNo, parseAmagasakiRaceCourseStats(html));
			await sleep(REQUEST_INTERVAL_MS);
		}

		const timerankRows = parseAmagasakiTimerank(timerankHtml);
		const scoreRows = parseAmagasakiScoreRows(scoreHtml);
		const resultRows = parseAmagasakiResultList(resultHtml);
		const pdfLinks = parseAmagasakiPdfLinks(pdfHtml);
		const motorRows = parseAmagasakiMotorRank(motorHtml);
		const boatRows = parseAmagasakiBoatData(boatHtml);
		const demeRows = parseAmagasakiDemeRows(demeHtml);
		const waterSurfaceInfo = parseAmagasakiWaterSurfaceInfo(waterHtml);
		const sourceStatus = createAmagasakiSourceStatus({
			timerankRows,
			scoreRows,
			courseRowsByRaceNo,
			pdfLinks,
			motorRows,
			boatRows,
			demeRows,
			resultRows,
			waterSurfaceInfo,
		});
		const pageSummaries = [
			["top", topHtml],
			["timerank", timerankHtml],
			["score", scoreHtml],
			["resultList", resultHtml],
			["pdf", pdfHtml],
			["motor", motorHtml],
			["boat", boatHtml],
			["deme", demeHtml],
			["water", waterHtml],
		].map(([key, html]) => {
			const $ = load(html || "");
			return { key, title: $("title").text().trim(), tables: $("table").length, hasBody: $("body").text().trim().length > 0 };
		});

		const raceExtras = races.map((race) => {
			const raceCourseRows = courseRowsByRaceNo.get(Number(race.raceNo)) ?? [];
			const feedEntries = getAmagasakiRaceEntries(race);
			const entries = feedEntries.length
				? feedEntries
				: createAmagasakiEntriesFromCourseRows(raceCourseRows, timerankRows, scoreRows);
			const baseOfficialBeforeInfo = buildOfficialBeforeInfoForRace(race);
			const beforeInfo = baseOfficialBeforeInfo.exhibitionRows.map((row) => {
				const entry = entries.find((item) => item.frameNo === row.frameNo) ?? {};
				return {
					...row,
					playerName: entry.playerName || row.playerName,
					registrationNo: entry.registrationNo || "",
					registerNo: entry.registrationNo || "",
					className: entry.className || "",
					weight: row.weight || "",
					weightAdjustment: row.weightAdjustment || "",
					adjustment: row.adjustment || row.weightAdjustment || "",
					motorNo: entry.motorNo || "",
					boatNo: entry.boatNo || "",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${AMAGASAKI_SOURCE}`,
				};
			});
			const startExhibition = baseOfficialBeforeInfo.startExhibition.map((row) => {
				const entry = entries.find((item) => item.frameNo === row.frameNo) ?? {};
				return {
					...row,
					playerName: entry.playerName || "",
					className: entry.className || "",
					registerNo: entry.registrationNo || "",
					exhibitionTime: beforeInfo.find((item) => item.frameNo === row.frameNo)?.exhibitionTime || "",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${AMAGASAKI_SOURCE}`,
				};
			});
			const entriesWithRace = entries.map((entry) => ({ ...entry, raceNo: race.raceNo }));
			const scoreQuickLook = createAmagasakiScoreRows(entries, scoreRows, baseOfficialBeforeInfo.scoreQuickLook);
			const motorSummary = createAmagasakiMotorSummary(entries, timerankRows, motorRows, boatRows);
			const originalExhibition = createAmagasakiOriginalExhibition(entries, beforeInfo);
			const hasOriginalTiming = originalExhibition.some((row) => row.oneLapTime || row.lapTime || row.turnTime);
			const amagasakiCourseResults = groupAmagasakiCourseRows(raceCourseRows, entriesWithRace);
			const amagasakiSectionResults = createAmagasakiAvailabilityRows(entries, pdfLinks.raceCardPdf, "\u5c3c\u5d0e\u516c\u5f0f\u51fa\u8d70\u8868PDF");
			const amagasakiNationalRecent3 = createAmagasakiAvailabilityRows(entries, pdfLinks.raceCardPdf, "\u5c3c\u5d0e\u516c\u5f0f\u5168\u56fd\u6210\u7e3e\u904e\u53bb3\u7bc0");
			const amagasakiLocalRecent3 = createAmagasakiAvailabilityRows(entries, pdfLinks.raceCardPdf, "\u5c3c\u5d0e\u516c\u5f0f\u5f53\u5730\u6210\u7e3e\u904e\u53bb3\u7bc0");
			const amagasakiFrameLast10 = createAmagasakiAvailabilityRows(entries, pdfLinks.raceCardPdf, "\u5c3c\u5d0e\u516c\u5f0f\u67a0\u756a\u5225\u904e\u53bb10\u8d70");
			const amagasakiRacerComments = createAmagasakiAvailabilityRows(entries, pdfLinks.preRacePredictionPdf, "\u5c3c\u5d0e\u516c\u5f0f\u9078\u624b\u30b3\u30e1\u30f3\u30c8\u30fb\u524d\u65e5\u4e88\u60f3PDF");
			const mergedWeather = mergeVenueWeatherCondition(
				baseOfficialBeforeInfo.weatherCondition ?? race?.weatherActual ?? amagasakiVenue?.weatherActual,
				null,
			);
			const raceSourceStatus = {
				entryTable: sourceStatus.entryTable,
				officialBeforeInfo: sourceStatus.officialBeforeInfo,
				startExhibition: startExhibition.length ? "available" : "pending",
				originalExhibition: hasOriginalTiming ? "available" : "pending",
				originalStraightTime: "not-supported",
				motorSummary: sourceStatus.motorSummary,
				scoreQuickLook: sourceStatus.scoreQuickLook,
				amagasakiScoreRateGuide: sourceStatus.amagasakiScoreRateGuide,
				amagasakiSectionResults: sourceStatus.amagasakiSectionResults,
				amagasakiNationalRecent3: sourceStatus.amagasakiNationalRecent3,
				amagasakiLocalRecent3: sourceStatus.amagasakiLocalRecent3,
				amagasakiFrameLast10: sourceStatus.amagasakiFrameLast10,
				amagasakiRacerComments: sourceStatus.amagasakiRacerComments,
				amagasakiPreRacePrediction: sourceStatus.amagasakiPreRacePrediction,
				amagasakiCourseResults: raceCourseRows.length ? "available" : "parse-empty",
				waterSurfaceInfo: sourceStatus.waterSurfaceInfo,
				weatherCondition: mergedWeather ? "available" : "pending",
			};
			const isRaceAvailable = beforeInfo.length || startExhibition.length || motorSummary.length || scoreQuickLook.length || amagasakiCourseResults.length;

			return {
				raceNo: race.raceNo,
				status: isRaceAvailable ? "available" : "waiting-amagasaki-data",
				source: AMAGASAKI_SOURCE,
				sourceType: "amagasaki-official-extras",
				sourceStatus: raceSourceStatus,
				entryTable: entries,
				officialBeforeInfo: {
					...baseOfficialBeforeInfo,
					status: isRaceAvailable && (beforeInfo.length || startExhibition.length || scoreQuickLook.length) ? "available" : "waiting",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${AMAGASAKI_SOURCE}`,
					exhibitionRows: beforeInfo,
					startExhibition,
					scoreQuickLook,
					weatherActual: mergedWeather,
					weatherCondition: mergedWeather,
				},
				beforeInfo,
				startExhibition,
				originalExhibition,
				motorSummary,
				scoreQuickLook,
				scoreRateGuide: scoreQuickLook,
				amagasakiScoreRateGuide: scoreQuickLook,
				amagasakiSectionResults,
				amagasakiNationalRecent3,
				amagasakiLocalRecent3,
				amagasakiFrameLast10,
				amagasakiRacerComments,
				amagasakiPreRacePrediction: amagasakiRacerComments,
				amagasakiCourseResults,
				amagasakiMotorData: motorSummary,
				amagasakiBoatData: motorSummary,
				waterSurfaceInfo,
				amagasakiWaterSurfaceInfo: waterSurfaceInfo,
				weatherCondition: mergedWeather,
			};
		});

		const firstRace = raceExtras[0] ?? null;
		const hasAnyOriginalTiming = raceExtras.some((race) =>
			(Array.isArray(race.originalExhibition) ? race.originalExhibition : []).some((row) => row.oneLapTime || row.lapTime || row.turnTime)
		);
		const venueSourceStatus = {
			...sourceStatus,
			originalExhibition: hasAnyOriginalTiming ? "available" : "pending",
			originalStraightTime: "not-supported",
		};
		console.log(
			`[amagasaki extras] before=${firstRace?.beforeInfo?.length ?? 0} start=${firstRace?.startExhibition?.length ?? 0} original=${firstRace?.originalExhibition?.length ?? 0} motor=${firstRace?.motorSummary?.length ?? 0} boat=${firstRace?.amagasakiBoatData?.length ?? 0} score=${firstRace?.amagasakiScoreRateGuide?.length ?? 0} frame10=${firstRace?.amagasakiFrameLast10?.length ?? 0} national3=${firstRace?.amagasakiNationalRecent3?.length ?? 0} local3=${firstRace?.amagasakiLocalRecent3?.length ?? 0} course=${firstRace?.amagasakiCourseResults?.length ? "ok" : "none"} water=${waterSurfaceInfo ? "ok" : "none"} straight=not-supported`,
		);

		return {
			venueCode: String(amagasakiVenue.venueCode ?? "13"),
			venueName: AMAGASAKI_VENUE_NAME,
			source: AMAGASAKI_SOURCE,
			isAvailable: raceExtras.some((race) => race.status === "available"),
			status: raceExtras.some((race) => race.status === "available") ? "available" : "waiting-amagasaki-data",
			sourceStatus: venueSourceStatus,
			officialDisplayMode: "today",
			officialTargetDate: normalizeTargetDate(date),
			officialPageSummaries: pageSummaries,
			note: "Amagasaki official extras from timerank, score ranking, race course stats, PDF links, motor/boat data, deme data, water surface, and BOATRACE official before info. Straight time is not provided by the Amagasaki official site.",
			motorLotteryAndPrecheck: timerankRows,
			scoreRanking: scoreRows,
			amagasakiMotorRanking: motorRows,
			amagasakiBoatData: boatRows,
			amagasakiDemeRanking: demeRows,
			amagasakiResultList: resultRows,
			amagasakiPdfLinks: pdfLinks,
			waterSurfaceInfo,
			amagasakiWaterSurfaceInfo: waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] amagasaki failed: ${error.message}`);
		return {
			venueCode: String(amagasakiVenue.venueCode ?? "13"),
			venueName: AMAGASAKI_VENUE_NAME,
			source: AMAGASAKI_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `Amagasaki official extras fetch failed: ${error.message}`,
			races: [],
		};
	}
}

function getTokonameRaceEntries(race) {
	const racers = Array.isArray(race?.racers) ? race.racers : [];
	return racers.map((racer) => ({
		frameNo: Number(racer.frameNo ?? racer.frame ?? racer.boatNumber),
		registrationNo: compactText(racer.registrationNo ?? racer.racerId),
		playerName: compactText(racer.playerName ?? racer.name ?? racer.boatRacerName),
		className: compactText(racer.class ?? racer.grade ?? racer.className),
		averageStart: compactText(racer.averageStart ?? racer.avgSt ?? racer.st),
		winRate: compactText(racer.winRate ?? racer.winningRate),
		secondRate: compactText(racer.secondRate ?? racer.twoRate),
		localWinRate: compactText(racer.localWinRate),
		localSecondRate: compactText(racer.localSecondRate),
		motorNo: compactText(racer.motorNo ?? racer.motorNumber),
		motorSecondRate: compactText(racer.motorSecondRate ?? racer.motorTwoRate),
		boatNo: compactText(racer.boatNo ?? racer.boatMotorNo ?? racer.boatEquipmentNo),
		boatSecondRate: compactText(racer.boatSecondRate ?? racer.boatTwoRate),
	})).filter((row) => row.frameNo >= 1 && row.frameNo <= 6);
}

function findTokonameRow(rows, entry, key) {
	return rows.find((row) =>
		(entry.registrationNo && row.registrationNo === entry.registrationNo) ||
		(entry[key] && row[key] === entry[key]) ||
		(entry.playerName && row.playerName === entry.playerName)
	) ?? null;
}

function createTokonameRaceScoreRows(race, scoreRows) {
	return getTokonameRaceEntries(race).map((entry) => {
		const scoreRow = findTokonameRow(scoreRows, entry, "registrationNo");
		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			className: entry.className || scoreRow?.className || "",
			averageStart: entry.averageStart,
			winRate: entry.winRate,
			secondRate: entry.secondRate,
			localWinRate: entry.localWinRate,
			localSecondRate: entry.localSecondRate,
			motorNo: entry.motorNo,
			motorSecondRate: entry.motorSecondRate,
			scoreRate: scoreRow?.scoreRate ?? "",
			scoreRank: scoreRow?.scoreRank ?? "",
			score: scoreRow?.score ?? "",
			deduction: scoreRow?.deduction ?? "",
			starts: scoreRow?.starts ?? "",
			sectionResults: scoreRow?.sectionResults ?? "",
			raceSchedule: scoreRow?.raceSchedule ?? "",
			source: scoreRow ? TOKONAME_SOURCE : BOATRACE_OFFICIAL_SOURCE,
		};
	});
}

function createTokonameCourseRows(race, courseRows) {
	const entries = getTokonameRaceEntries(race);
	const allowedFrames = new Set(entries.map((entry) => entry.frameNo));
	return courseRows
		.filter((row) => allowedFrames.has(row.frameNo))
		.map((row) => ({
			...row,
			playerName: entries.find((entry) => entry.frameNo === row.frameNo)?.playerName || row.playerName,
		}));
}

function createTokonameMotorSummary(race, timerankRows, motorRows, boatRows) {
	return getTokonameRaceEntries(race).map((entry) => {
		const timerank = findTokonameRow(timerankRows, entry, "registrationNo");
		const motor = motorRows.find((row) => row.motorNo === (timerank?.motorNo || entry.motorNo)) ?? null;
		const boat = boatRows.find((row) => row.boatNo === (timerank?.boatNo || entry.boatNo)) ?? null;
		const motorNo = timerank?.motorNo || entry.motorNo;
		const boatNo = timerank?.boatNo || entry.boatNo;
		const labels = [
			`\u30e2\u30fc\u30bf\u30fc2\u9023\u7387 ${motor?.motorSecondRate || timerank?.motorSecondRate || entry.motorSecondRate || "-"}`,
			`\u30e2\u30fc\u30bf\u30fc\u52dd\u7387 ${motor?.motorWinRate || "-"}`,
			`\u30dc\u30fc\u30c8 ${boatNo || "-"} / 2\u9023\u7387 ${boat?.boatSecondRate || timerank?.boatSecondRate || entry.boatSecondRate || "-"}`,
			timerank?.preinspectionTime ? `\u524d\u691c ${timerank.preinspectionTime}` : "",
			motor?.finals ? `\u512a\u51fa ${motor.finals}` : "",
			motor?.championships ? `\u512a\u52dd ${motor.championships}` : "",
			boat?.starts ? `\u30dc\u30fc\u30c8\u51fa\u8d70 ${boat.starts}` : "",
		].filter(Boolean);

		return {
			frameNo: entry.frameNo,
			registrationNo: entry.registrationNo,
			playerName: entry.playerName,
			className: entry.className,
			motorNo,
			motorSecondRate: motor?.motorSecondRate || timerank?.motorSecondRate || entry.motorSecondRate || "",
			motorWinRate: motor?.motorWinRate || "",
			boatNo,
			boatSecondRate: boat?.boatSecondRate || timerank?.boatSecondRate || entry.boatSecondRate || "",
			boatWinRate: boat?.boatWinRate || "",
			preinspectionTime: timerank?.preinspectionTime || "",
			finals: motor?.finals || "",
			championships: motor?.championships || "",
			starts: boat?.starts || "",
			currentUser: timerank?.playerName || entry.playerName,
			previousUser: "",
			comment: labels.join(" / "),
			source: TOKONAME_SOURCE,
		};
	});
}

function createTokonameOriginalExhibition(race, officialRows = []) {
	const exhibitionByFrame = new Map((Array.isArray(race?.exhibitions) ? race.exhibitions : []).map((row) => [Number(row.frameNo ?? row.frame ?? row.boatNumber), row]));
	return getTokonameRaceEntries(race).map((entry) => {
		const exhibition = exhibitionByFrame.get(entry.frameNo) ?? {};
		const officialRow = officialRows.find((row) =>
			row.frameNo === entry.frameNo ||
			(entry.registrationNo && row.registrationNo === entry.registrationNo) ||
			(entry.playerName && row.playerName === entry.playerName)
		) ?? null;
		const oneLapTime = officialRow?.oneLapTime ?? "";
		const turnTime = officialRow?.turnTime ?? "";
		const straightTime = officialRow?.straightTime ?? "";
		return {
			frameNo: entry.frameNo,
			registrationNo: officialRow?.registrationNo || entry.registrationNo,
			registerNo: officialRow?.registrationNo || entry.registrationNo,
			playerName: officialRow?.playerName || entry.playerName,
			racerName: officialRow?.playerName || entry.playerName,
			className: officialRow?.className || entry.className,
			branch: officialRow?.branch || "",
			hometown: officialRow?.hometown || "",
			age: officialRow?.age || "",
			weight: officialRow?.weight || compactText(exhibition.weight),
			weightAdjustment: officialRow?.weightAdjustment || compactText(exhibition.weightAdjustment ?? exhibition.adjustment),
			adjustment: officialRow?.weightAdjustment || compactText(exhibition.weightAdjustment ?? exhibition.adjustment),
			tilt: officialRow?.tilt || compactText(exhibition.tilt),
			exhibitionTime: officialRow?.exhibitionTime || compactText(exhibition.exhibitionTime ?? exhibition.displayTime ?? exhibition.time),
			motorNo: entry.motorNo,
			oneLapTime,
			lapTime: oneLapTime,
			turnTime,
			straightTime,
			exhibitionEvaluation: "",
			memo: officialRow ? "常滑公式オリジナル展示データ" : "\u5e38\u6ed1\u516c\u5f0f\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf\u516c\u958b\u5f85\u3061",
			note: officialRow ? "常滑公式オリジナル展示データ" : "",
			source: officialRow?.source || BOATRACE_OFFICIAL_SOURCE,
		};
	}).filter((row) => row.exhibitionTime || row.tilt || row.motorNo || row.oneLapTime || row.turnTime || row.straightTime);
}

async function createTokonameVenue(feed) {
	const tokonameVenue = findVenue(feed, TOKONAME_VENUE_NAME);
	if (!tokonameVenue) {
		console.log("[venue-extras] tokoname: not held today");
		return null;
	}

	try {
		const [
			topHtml,
			scoreHtml,
			timerankHtml,
			courseHtml,
			sectionHtml,
			motorHtml,
			boatHtml,
			waterHtml,
		] = await Promise.all([
			fetchTokonameHtml(TOKONAME_TOP_URL).catch(() => ""),
			fetchHtml(TOKONAME_SCORE_RATE_URL).catch(() => ""),
			fetchHtml(TOKONAME_TIMERANK_URL).catch(() => ""),
			fetchHtml(TOKONAME_COURSE_URL).catch(() => ""),
			fetchHtml(TOKONAME_SECTION_RESULTS_URL).catch(() => ""),
			fetchHtml(TOKONAME_MOTOR_DATA_URL).catch(() => ""),
			fetchHtml(TOKONAME_BOAT_DATA_URL).catch(() => ""),
			fetchHtml(TOKONAME_WATER_SURFACE_URL).catch(() => ""),
		]);
		const scoreRows = parseTokonameScoreRateGuide(scoreHtml);
		const timerankRows = parseTokonameTimerank(timerankHtml);
		const courseRows = parseTokonameCourseResults(courseHtml);
		const sectionRows = parseTokonameSectionResults(sectionHtml);
		const motorRows = parseTokonameMotorData(motorHtml);
		const boatRows = parseTokonameBoatData(boatHtml);
		const waterSurfaceInfo = parseTokonameWaterSurfaceInfo(waterHtml);
		const raceList = getRaceList(tokonameVenue);
		const yosouContext = parseTokonameCurrentYosouContext(topHtml, feed?.date);
		const originalRowsByRaceNo = new Map();
		for (const race of raceList) {
			const raceNo = Number(race.raceNo);
			if (!yosouContext.day || !yosouContext.hasCyokuzenFrame || !raceNo) {
				originalRowsByRaceNo.set(raceNo, []);
				continue;
			}

			const url = toTokonameOriginalExhibitionUrl(yosouContext.day, raceNo);
			const html = await fetchTokonameHtml(url).catch(() => "");
			originalRowsByRaceNo.set(raceNo, parseTokonameOriginalExhibition(html, url));
		}

		const raceExtras = raceList.map((race) => {
			const scoreQuickLook = createTokonameRaceScoreRows(race, scoreRows);
			const tokonameCourseResults = createTokonameCourseRows(race, courseRows);
			const motorSummary = createTokonameMotorSummary(race, timerankRows, motorRows, boatRows);
			const originalExhibition = createTokonameOriginalExhibition(race, originalRowsByRaceNo.get(Number(race.raceNo)) ?? []);
			const tokonameSectionResults = sectionRows.filter((row) => scoreQuickLook.some((score) => score.playerName && score.playerName === row.playerName));
			const beforeInfo = buildOfficialBeforeInfoExhibitionRows(race);
			const startExhibition = buildOfficialBeforeInfoStartExhibitionRows(race, beforeInfo);
			const weatherCondition = normalizeVenueWeatherCondition(race?.weatherActual ?? tokonameVenue?.weatherActual ?? null, {
				source: BOATRACE_OFFICIAL_SOURCE,
			});

			return {
				raceNo: race.raceNo,
				status: scoreQuickLook.length || motorSummary.length || waterSurfaceInfo ? "available" : "waiting-tokoname-data",
				source: TOKONAME_SOURCE,
				sourceType: "tokoname-official-extras",
				officialBeforeInfo: {
					status: "available",
					source: `${BOATRACE_OFFICIAL_SOURCE}+${TOKONAME_SOURCE}`,
					exhibitionRows: beforeInfo,
					startExhibition,
					scoreQuickLook,
					weatherActual: weatherCondition,
					weatherCondition,
				},
				beforeInfo,
				startExhibition,
				originalExhibition,
				motorSummary,
				scoreRateGuide: scoreQuickLook,
				tokonameScoreRateGuide: scoreQuickLook,
				tokonameCourseResults,
				tokonameSectionResults,
				tokonameMotorData: motorSummary,
				tokonameBoatData: motorSummary,
				waterSurfaceInfo,
				weatherCondition,
			};
		});
		const firstRace = raceExtras[0] ?? null;
		const originalRace = raceExtras.find((race) =>
			(Array.isArray(race.originalExhibition) ? race.originalExhibition : []).filter((row) => row.oneLapTime && row.turnTime && row.straightTime).length === 6
		) ?? null;
		const originalRows = originalRace?.originalExhibition ?? [];
		console.log(
			`[tokoname extras] before=${firstRace?.officialBeforeInfo?.scoreQuickLook?.length ?? 0} start=feed original=${firstRace?.originalExhibition?.length ?? 0} motor=${firstRace?.motorSummary?.length ?? 0} boat=${firstRace?.tokonameBoatData?.length ?? 0} score=${firstRace?.tokonameScoreRateGuide?.length ?? 0} course=${firstRace?.tokonameCourseResults?.length ? "ok" : "none"} water=${waterSurfaceInfo ? "ok" : "none"} weather=${firstRace?.weatherCondition ? "ok" : "none"}`,
		);
		console.log(
			`[tokoname original check] race=${originalRace?.raceNo ?? "-"} original=${originalRows.length} lap=${originalRows.filter((row) => row.oneLapTime).length} turn=${originalRows.filter((row) => row.turnTime).length} straight=${originalRows.filter((row) => row.straightTime).length} exhibition=${originalRows.filter((row) => row.exhibitionTime).length} source=${originalRows.some((row) => String(row.source ?? "").includes(TOKONAME_SOURCE)) ? "official" : "none"}`,
		);

		return {
			venueCode: String(tokonameVenue.venueCode ?? "08"),
			venueName: TOKONAME_VENUE_NAME,
			source: TOKONAME_SOURCE,
			isAvailable: raceExtras.some((race) => race.status === "available"),
			status: raceExtras.some((race) => race.status === "available") ? "available" : "waiting-tokoname-data",
			note: "\u5e38\u6ed1\u516c\u5f0fHP\u306e\u5f97\u70b9\u7387\u3001\u9032\u5165\u30b3\u30fc\u30b9\u5225\u6210\u7e3e\u3001\u30e2\u30fc\u30bf\u30fc/\u30dc\u30fc\u30c8\u30c7\u30fc\u30bf\u3001\u6c34\u9762\u7279\u6027\u3001\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf\u3092\u53d6\u5f97",
			waterSurfaceInfo,
			tokonameWaterSurfaceInfo: waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] tokoname failed: ${error.message}`);
		return {
			venueCode: String(tokonameVenue.venueCode ?? "08"),
			venueName: TOKONAME_VENUE_NAME,
			source: TOKONAME_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			note: `Tokoname official extras fetch failed: ${error.message}`,
			races: [],
		};
	}
}

function toHeiwajimaRaceUrl(type, raceNo) {
	return `${HEIWAJIMA_RACE_BASE_URL}${type}${String(raceNo).padStart(2, "0")}.htm`;
}

async function fetchHeiwajimaHtml(url) {
	const response = await fetch(url, {
		headers: {
			"user-agent": "Mozilla/5.0 (compatible; KURARI-DATALAVO/1.0)",
			"accept-language": "ja,en;q=0.8",
			referer: HEIWAJIMA_TOP_URL,
		},
		signal: AbortSignal.timeout(15000),
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	return response.text();
}

function readHeiwajimaPair($, cell) {
	const segments = readCellSegments($, cell);
	return [segments[0] ?? "", segments[1] ?? ""];
}

function parseHeiwajimaRaceHeader(html) {
	const $ = load(html || "");
	const header = compactText(
		$("p").filter((_, element) => /[1-9]\d*R/i.test($(element).text())).first().text(),
	);
	const match = header.match(/(?:▶)?\s*(\d{1,2})\s*R\s*(.*)$/i);
	return {
		raceNo: match ? Number.parseInt(match[1], 10) : null,
		raceTitle: compactText(match?.[2] ?? ""),
	};
}

function parseHeiwajimaRaceDeadlines(html) {
	const $ = load(html || "");
	const text = compactText($("body").text());
	const deadlines = new Map();
	for (const match of text.matchAll(/(\d{1,2})R\u7de0\u5207(?:\d+\u5206\u524d)?(\d{1,2}:\d{2})/gi)) {
		const raceNo = Number.parseInt(match[1], 10);
		if (raceNo >= 1 && raceNo <= 12) {
			deadlines.set(raceNo, match[2]);
		}
	}
	return deadlines;
}

function parseHeiwajimaEntryTable(html) {
	const $ = load(html || "");
	const rows = [];

	$("table.table_yoso > tbody").each((_, tbody) => {
		const firstRow = $(tbody).children("tr").first();
		const cells = firstRow.children("td,th").toArray();
		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo || cells.length < 9) {
			return;
		}

		const profileCell = $(cells[1]);
		const profile = compactText(profileCell.find(".small").first().text());
		const profileParts = profile.split("/").map(compactText);
		const national = readHeiwajimaPair($, cells[5]);
		const local = readHeiwajimaPair($, cells[6]);
		const motor = readHeiwajimaPair($, cells[7]);
		const boat = readHeiwajimaPair($, cells[8]);
		const fL = readCellSegments($, cells[3]);
		const earlyText = compactText(firstRow.find("a[href*='syusso08']").last().text());
		const earlyMatch = earlyText.match(/(\d{1,2})\s*R/i);

		rows.push({
			frameNo,
			registrationNo: profileParts[0] ?? "",
			registerNo: profileParts[0] ?? "",
			playerName: compactText(profileCell.find("a").first().text()),
			racerName: compactText(profileCell.find("a").first().text()),
			branch: profileParts[1] ?? "",
			age: profileParts[2] ? Number.parseInt(profileParts[2], 10) : null,
			className: readCellText($, cells[2]),
			flyingCount: compactText(fL[0] ?? "").replace(/^F/i, ""),
			lateCount: compactText(fL[1] ?? "").replace(/^L/i, ""),
			averageStart: readCellText($, cells[4]),
			averageStartTiming: readCellText($, cells[4]),
			winRate: national[0],
			secondRate: national[1],
			localWinRate: local[0],
			localSecondRate: local[1],
			motorNo: motor[0],
			motorSecondRate: motor[1],
			boatNo: boat[0],
			boatSecondRate: boat[1],
			earlyRaceNo: earlyMatch ? Number.parseInt(earlyMatch[1], 10) : null,
			earlyRace: earlyMatch ? `${earlyMatch[1]}R` : "",
			source: HEIWAJIMA_SOURCE,
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseHeiwajimaMotorHistory(html, entries = []) {
	const $ = load(html || "");
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const rows = [];

	$("table tbody").each((_, tbody) => {
		const firstRow = $(tbody).children("tr").first();
		const cells = firstRow.children("td,th").toArray();
		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo || cells.length < 12) {
			return;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		const motor = readHeiwajimaPair($, cells[7]);
		const boat = readHeiwajimaPair($, cells[11]);
		const historyEntries = cells.slice(8, 11).map((cell, index) => ({
			order: index + 1,
			summary: readCellText($, cell),
		})).filter((item) => item.summary && item.summary !== "-");

		rows.push({
			frameNo,
			registrationNo: entry.registrationNo ?? "",
			playerName: entry.playerName ?? "",
			motorNo: motor[0] || entry.motorNo || "",
			motorSecondRate: motor[1] || entry.motorSecondRate || "",
			boatNo: boat[0] || entry.boatNo || "",
			boatSecondRate: boat[1] || entry.boatSecondRate || "",
			currentUser: entry.playerName ?? "",
			recentResults: historyEntries.map((item) => item.summary).join(" / "),
			historyEntries,
			comment: historyEntries.length
				? `\u30e2\u30fc\u30bf\u30fc\u5c65\u6b74 ${historyEntries.map((item) => item.summary).join(" / ")}`
				: "\u5f53\u7bc0\u30e2\u30fc\u30bf\u30fc\u4f7f\u7528\u958b\u59cb\u306e\u305f\u3081\u5c65\u6b74\u672a\u63b2\u8f09",
			source: HEIWAJIMA_SOURCE,
		});
	});

	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseHeiwajimaBeforeInfo(html, entries = []) {
	const $ = load(html || "");
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const beforeInfo = [];
	const originalExhibition = [];

	$("table.table_yoso06 > tbody").each((_, tbody) => {
		const rows = $(tbody).children("tr");
		const firstCells = rows.first().children("td,th").toArray();
		const secondCells = rows.eq(1).children("td,th").toArray();
		const frameNo = parseFrameNo(readCellText($, firstCells[0]));
		if (!frameNo || firstCells.length < 8) {
			return;
		}

		const entry = entryByFrame.get(frameNo) ?? {};
		const oneLapTime = readCellText($, firstCells[3]);
		const turnTime = readCellText($, firstCells[4]);
		const straightTime = readCellText($, firstCells[5]);
		const exhibitionTime = readCellText($, firstCells[6]);
		const weight = readCellText($, firstCells[7]);
		const partsReplacement = readCellText($, firstCells[8]);
		const oneLapSpeed = readCellText($, secondCells[1]);
		const turnSpeed = readCellText($, secondCells[2]);
		const straightSpeed = readCellText($, secondCells[3]);
		const tilt = readCellText($, secondCells[4]);
		const adjustment = readCellText($, secondCells[5]);
		const common = {
			frameNo,
			registrationNo: entry.registrationNo ?? "",
			registerNo: entry.registrationNo ?? "",
			playerName: entry.playerName ?? "",
			racerName: entry.playerName ?? "",
			motorNo: entry.motorNo ?? "",
			exhibitionTime,
			tilt,
			weight,
			weightAdjustment: adjustment,
			adjustment,
			partsReplacement,
			source: HEIWAJIMA_SOURCE,
		};

		if (exhibitionTime || tilt || weight || adjustment || partsReplacement) {
			beforeInfo.push(common);
		}
		if (oneLapTime || turnTime || straightTime || oneLapSpeed || turnSpeed || straightSpeed) {
			originalExhibition.push({
				...common,
				oneLapTime,
				lapTime: oneLapTime,
				turnTime,
				straightTime,
				oneLapSpeed,
				turnSpeed,
				straightSpeed,
				memo: "\u5e73\u548c\u5cf6\u516c\u5f0f\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30c7\u30fc\u30bf",
			});
		}
	});

	const startExhibition = [];
	const startText = compactText($("table.table_yoso06_sub .st_tenji").text());
	const startMatches = [...startText.matchAll(/([1-6])\s*(?:艇|号艇)?\s*([FL]?\.\d{1,2}|[FL]\d{1,2})/gi)];
	for (const match of startMatches) {
		const frameNo = Number.parseInt(match[1], 10);
		startExhibition.push({
			course: startExhibition.length + 1,
			frameNo,
			startTiming: match[2],
			playerName: entryByFrame.get(frameNo)?.playerName ?? "",
			source: HEIWAJIMA_SOURCE,
		});
	}

	return { beforeInfo, originalExhibition, startExhibition };
}

function parseHeiwajimaTrifectaOdds(html) {
	const $ = load(html || "");
	const rows = [];

	$("table").each((_, table) => {
		const first = parseFrameNo($(table).find(".name_num").first().text());
		if (!first) {
			return;
		}

		let second = null;
		$(table).find("tr").slice(1).each((__, tr) => {
			const secondCell = $(tr).find("td.size_m").first();
			if (secondCell.length) {
				second = parseFrameNo(secondCell.text());
			}
			const thirdCell = $(tr).find("td[class*='waku']").filter((___, cell) => {
				const className = String($(cell).attr("class") ?? "");
				return !className.includes("line") && !className.includes("size_m");
			}).last();
			const third = parseFrameNo(thirdCell.text());
			const odds = compactText($(tr).find("td.ren_rate").first().text());
			if (second && third && odds && first !== second && first !== third && second !== third) {
				rows.push({
					betType: "3\u9023\u5358",
					combination: `${first}-${second}-${third}`,
					odds,
					source: HEIWAJIMA_SOURCE,
				});
			}
		});
	});

	const unique = new Map(rows.map((row) => [row.combination, row]));
	return Array.from(unique.values());
}

function parseHeiwajimaTopContext(html) {
	const $ = load(html || "");
	const bodyText = compactText($("body").text());
	const title = compactText($("header h2, .header_race h2, h2").filter((_, element) => /(?:\u8cde|\u676f|\u30ab\u30c3\u30d7|\u30b7\u30ea\u30fc\u30ba|\u9078\u624b\u6a29)/.test($(element).text())).first().text());
	const dayText = compactText($("header p, .race_day, p").filter((_, element) => /\u521d\u65e5|\d+\u65e5\u76ee|\u6700\u7d42\u65e5/.test($(element).text())).first().text());
	const deadlines = [];

	$("time").each((_, element) => {
		const value = compactText($(element).text());
		if (/^\d{1,2}:\d{2}$/.test(value)) {
			deadlines.push(value);
		}
	});

	return {
		eventTitle: title,
		dayLabel: dayText.match(/\u521d\u65e5|\d+\u65e5\u76ee|\u6700\u7d42\u65e5/)?.[0] ?? "",
		deadlines: deadlines.slice(0, 12),
		isHeld: /\u958b\u50ac\u4e2d/.test(bodyText),
	};
}

async function fetchSuminoeHtml(url) {
	const response = await fetch(url, {
		headers: {
			"User-Agent": "Mozilla/5.0 (compatible; boatrace-datalavo/1.0; +https://github.com/mitiki0720-oss/boatrace-datalavo)",
			Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
			Referer: SUMINOE_TOP_URL,
		},
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
	}

	return response.text();
}

function toSuminoeRaceUrl(pageKey, raceNo) {
	return `${SUMINOE_RACE_BASE_URL}${pageKey}${String(raceNo).padStart(2, "0")}.htm`;
}

function parseSuminoeProfile(text) {
	const normalized = compactText(text);
	const match = normalized.match(/^([AB]\d)\/(\d{4})\s+(.+?)\s+(\d+)\/([^/]+)\/(?:([^/]+)\/)?(\d+)$/);
	if (!match) {
		return {
			className: "",
			registrationNo: "",
			playerName: normalized,
			term: "",
			branch: "",
			age: null,
		};
	}

	return {
		className: match[1],
		registrationNo: match[2],
		registerNo: match[2],
		playerName: compactText(match[3]),
		racerName: compactText(match[3]),
		term: match[4],
		branch: compactText(match[5]),
		age: Number.parseInt(match[7], 10),
	};
}

function splitSuminoeFlyingLate(value) {
	const text = compactText(value);
	return {
		flyingCount: text.match(/F(\d+)/i)?.[1] ?? "",
		lateCount: text.match(/L(\d+)/i)?.[1] ?? "",
	};
}

function parseSuminoeRaceHeaders(html) {
	const $ = load(html || "");
	const headers = new Map();
	const text = $("body").text();
	for (const match of text.matchAll(/(\d{1,2})\s*R\s*▶︎?\s*([^\n\r]*)/g)) {
		const raceNo = Number.parseInt(match[1], 10);
		if (raceNo >= 1 && raceNo <= 12) {
			headers.set(raceNo, compactText(match[2]));
		}
	}
	return headers;
}

function parseSuminoeRaceDeadlines(html) {
	const $ = load(html || "");
	const deadlines = [...$("body").text().matchAll(/締切\s*(\d{1,2}:\d{2})/g)]
		.map((match) => match[1])
		.slice(0, 12);
	return new Map(deadlines.map((deadline, index) => [index + 1, deadline]));
}

function parseSuminoeTopContext(html) {
	const $ = load(html || "");
	const bodyText = compactText($("body").text());
	const eventTitle = compactText(
		$("body")
			.text()
			.split(/\r?\n/)
			.map((line) => compactText(line))
			.find((line) => /(?:賞|杯|カップ|シリーズ|選手権|競走)/.test(line) && !/お知らせ|イベント|レースガイド|開催決定|マイメニュー/.test(line)) ?? "",
	);
	const scheduleMatch = bodyText.match(/(\d{1,2}\/\d{1,2}\s*[月火水木金土日].*?\d{1,2}\s*[月火水木金土日])/);
	const dayLabel = bodyText.match(/初日|\d+日目|最終日/)?.[0] ?? "";
	return {
		eventTitle,
		scheduleText: compactText(scheduleMatch?.[1] ?? ""),
		dayLabel,
		isHeld: /開催中/.test(bodyText),
		openTime: bodyText.match(/本場\s*▶︎?\s*([0-9:：]+)/)?.[1] ?? "",
	};
}

function parseSuminoePrecheck(html) {
	const $ = load(html || "");
	const rows = [];
	$("table tr").each((_, tr) => {
		const cells = $(tr).children("td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 9 || !/^\d{4}$/.test(cells[1])) {
			return;
		}
		rows.push({
			rank: Number.parseInt(cells[0], 10),
			registrationNo: cells[1],
			registerNo: cells[1],
			playerName: cells[2],
			racerName: cells[2],
			className: cells[3],
			motorNo: cells[4],
			motorSecondRate: cells[5],
			boatNo: cells[6],
			boatSecondRate: cells[7],
			precheckTime: cells[8],
			source: SUMINOE_SOURCE,
		});
	});
	return rows;
}

function parseSuminoeMotorRanking(html) {
	const $ = load(html || "");
	const rows = [];
	const bodyText = compactText($("body").text());
	const startedAt = bodyText.match(/使用開始：?([0-9年月日]+)/)?.[1] ?? "";
	const updatedAt = bodyText.match(/(\d{4}年\d{1,2}月\d{1,2}日)\s*終了時点/)?.[1] ?? "";
	$("table tr").each((_, tr) => {
		const cells = $(tr).children("td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 7 || !/^\d+$/.test(cells[2])) {
			return;
		}
		rows.push({
			rank: Number.parseInt(cells[0], 10),
			previousRank: cells[1].replace(/[()]/g, ""),
			motorNo: cells[2],
			motorSecondRate: cells[3],
			motorWinRate: cells[4],
			championshipAppearanceCount: cells[5],
			championshipWinCount: cells[6],
			usageStartedAt: startedAt,
			updatedAt,
			source: SUMINOE_SOURCE,
			sourceUrl: SUMINOE_MOTOR_RANKING_URL,
		});
	});
	return rows;
}

function parseSuminoeBoatData(html) {
	const $ = load(html || "");
	const rows = [];
	const bodyText = compactText($("body").text());
	const startedAt = bodyText.match(/現ボートの使用開始\s*:\s*([0-9年月日]+)/)?.[1] ?? "";
	const updatedAt = bodyText.match(/(\d{4}年\d{1,2}月\d{1,2}日)\s*終了時点/)?.[1] ?? "";
	$("table tr").each((_, tr) => {
		const cells = $(tr).children("td").toArray().map((cell) => readCellText($, cell));
		if (cells.length < 9 || !/^\d+$/.test(cells[0])) {
			return;
		}
		rows.push({
			boatNo: cells[0],
			boatSecondRate: cells[1],
			boatWinRate: cells[2],
			firstCount: cells[3],
			secondCount: cells[4],
			thirdCount: cells[5],
			startCount: cells[6],
			championshipAppearanceCount: cells[7],
			championshipWinCount: cells[8],
			usageStartedAt: startedAt,
			updatedAt,
			source: SUMINOE_SOURCE,
			sourceUrl: SUMINOE_BOAT_DATA_URL,
		});
	});
	return rows;
}

function parseSuminoeWaterSurface(html) {
	const $ = load(html || "");
	const firstTableCells = $("table").first().find("tr").eq(1).children("td,th").toArray().map((cell) => readCellText($, cell));
	const paragraphs = readCleanLines($("body"))
		.filter((line) => /^■|淡水|プール型|コンクリート|イン|2マーク|乗り心地|モーター/.test(line))
		.slice(0, 8);
	const courseRows = [];
	$("table").eq(1).find("tr").slice(2).each((_, tr) => {
		const cells = $(tr).children("td,th").toArray().map((cell) => readCellText($, cell));
		if (cells.length >= 7 && /^\dコース$/.test(cells[0])) {
			courseRows.push({
				course: Number.parseInt(cells[0], 10),
				firstRate: cells[1],
				secondRate: cells[2],
				thirdRate: cells[3],
				fourthRate: cells[4],
				fifthRate: cells[5],
				sixthRate: cells[6],
				source: SUMINOE_SOURCE,
			});
		}
	});
	return {
		waterQuality: firstTableCells[0] ?? "",
		tide: firstTableCells[1] ?? "",
		tiltRange: firstTableCells[2] ?? "",
		surfaceSummary: firstTableCells[3] ?? "",
		featureSummary: firstTableCells[4] ?? "",
		record: firstTableCells[5] ?? "",
		courseStats: courseRows,
		memo: paragraphs.join(" / "),
		source: SUMINOE_SOURCE,
		sourceUrl: SUMINOE_WATER_SURFACE_URL,
	};
}

function parseSuminoeEntryTable(html, precheckByRegistration = new Map(), boatByNo = new Map(), motorRankingByNo = new Map()) {
	const $ = load(html || "");
	const rows = [];
	const trs = $("table.table_yoso tr").toArray();
	for (let index = 0; index < trs.length; index += 1) {
		const cells = $(trs[index]).children("td").toArray();
		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo || cells.length < 10) {
			continue;
		}
		const nextCells = $(trs[index + 1]).children("td").toArray();
		const profile = parseSuminoeProfile(readCellText($, cells[1]));
		const fL = splitSuminoeFlyingLate(readCellText($, cells[2]));
		const precheck = precheckByRegistration.get(profile.registrationNo) ?? {};
		const boat = boatByNo.get(precheck.boatNo) ?? {};
		const motorRank = motorRankingByNo.get(readCellText($, cells[6])) ?? {};
		const earlyRaceNo = Number.parseInt(readCellText($, cells[9]), 10);
		rows.push({
			frameNo,
			...profile,
			...fL,
			averageStart: readCellText($, cells[3]),
			averageStartTiming: readCellText($, cells[3]),
			winRate: readCellText($, cells[4]),
			localWinRate: readCellText($, cells[5]),
			motorNo: readCellText($, cells[6]),
			flyingPenaltyUnserved: readCellText($, cells[7]),
			accidentRate: readCellText($, cells[8]),
			earlyRaceNo: Number.isFinite(earlyRaceNo) ? earlyRaceNo : null,
			earlyRace: Number.isFinite(earlyRaceNo) ? `${earlyRaceNo}R` : "",
			secondRate: readCellText($, nextCells[1]),
			localSecondRate: readCellText($, nextCells[2]),
			motorSecondRate: readCellText($, nextCells[3]) || motorRank.motorSecondRate || precheck.motorSecondRate || "",
			boatNo: precheck.boatNo ?? "",
			boatSecondRate: precheck.boatSecondRate ?? boat.boatSecondRate ?? "",
			boatWinRate: boat.boatWinRate ?? "",
			precheckTime: precheck.precheckTime ?? "",
			source: SUMINOE_SOURCE,
		});
	}
	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function splitSuminoeMotorNoAndRate(value, knownMotorNo = "") {
	const text = compactText(value);
	if (knownMotorNo && text.startsWith(knownMotorNo)) {
		return [knownMotorNo, text.slice(String(knownMotorNo).length)];
	}
	const match = text.match(/^(\d{1,3})(\d{1,2}\.\d)$/);
	return [match?.[1] ?? knownMotorNo, match?.[2] ?? ""];
}

function parseSuminoeMotorHistory(html, entries = [], motorRankingByNo = new Map()) {
	const $ = load(html || "");
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const rows = [];
	const trs = $("table.table_yoso tr").toArray();
	for (let index = 0; index < trs.length; index += 1) {
		const cells = $(trs[index]).children("td").toArray();
		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo || cells.length < 7) {
			continue;
		}
		const entry = entryByFrame.get(frameNo) ?? {};
		const [motorNo, motorSecondRate] = splitSuminoeMotorNoAndRate(readCellText($, cells[2]), entry.motorNo);
		const historyEntries = [0, 1, 2].map((offset) => {
			const rowCells = $(trs[index + offset]).children("td").toArray();
			if (offset === 0) {
				return {
					section: readCellText($, cells[5]),
					summary: readCellText($, cells[6]),
				};
			}
			return {
				section: readCellText($, rowCells[2]),
				summary: readCellText($, rowCells[3]),
			};
		}).filter((item) => item.section || item.summary);
		const motorRank = motorRankingByNo.get(motorNo) ?? {};
		rows.push({
			frameNo,
			registrationNo: entry.registrationNo ?? "",
			playerName: entry.playerName ?? "",
			motorNo,
			motorSecondRate: motorSecondRate || entry.motorSecondRate || motorRank.motorSecondRate || "",
			motorWinRate: motorRank.motorWinRate ?? "",
			championshipAppearanceCount: motorRank.championshipAppearanceCount ?? "",
			championshipWinCount: motorRank.championshipWinCount ?? "",
			firstCount: readCellText($, cells[3]),
			startCount: readCellText($, cells[4]),
			boatNo: entry.boatNo ?? "",
			boatSecondRate: entry.boatSecondRate ?? "",
			precheckTime: entry.precheckTime ?? "",
			recentResults: historyEntries.map((item) => `${item.section}:${item.summary}`).join(" / "),
			historyEntries,
			comment: historyEntries.length ? `モーター履歴 ${historyEntries.map((item) => `${item.section}:${item.summary}`).join(" / ")}` : "",
			source: SUMINOE_SOURCE,
		});
	}
	return rows.sort((left, right) => left.frameNo - right.frameNo);
}

function parseSuminoeBeforeInfo(html, entries = []) {
	const $ = load(html || "");
	const entryByFrame = new Map(entries.map((entry) => [entry.frameNo, entry]));
	const beforeInfo = [];
	const trs = $("table.table_solo tr").toArray();
	for (const tr of trs) {
		const cells = $(tr).children("td").toArray();
		const frameNo = parseFrameNo(readCellText($, cells[0]));
		if (!frameNo || cells.length < 10) {
			continue;
		}
		const entry = entryByFrame.get(frameNo) ?? {};
		const exhibitionTime = readCellText($, cells[2]);
		const exhibitionEvaluation = readCellText($, cells[3]);
		const weight = readCellText($, cells[4]);
		const tilt = readCellText($, cells[5]);
		const adjustment = readCellText($, cells[6]);
		const previousRaceNo = readCellText($, cells[7]);
		const previousCourse = readCellText($, cells[8]);
		const previousStartTiming = readCellText($, cells[9]);
		if (!exhibitionTime && !exhibitionEvaluation && !weight && !tilt && !adjustment && !previousRaceNo && !previousCourse && !previousStartTiming) {
			continue;
		}
		beforeInfo.push({
			frameNo,
			registrationNo: entry.registrationNo ?? "",
			registerNo: entry.registrationNo ?? "",
			playerName: entry.playerName ?? "",
			racerName: entry.playerName ?? "",
			motorNo: entry.motorNo ?? "",
			boatNo: entry.boatNo ?? "",
			exhibitionTime,
			exhibitionEvaluation,
			weight,
			tilt,
			adjustment,
			weightAdjustment: adjustment,
			previousRaceNo,
			previousCourse,
			previousStartTiming,
			source: SUMINOE_SOURCE,
		});
	}

	const forecastText = compactText($("table.table02").text());
	const entryMatch = forecastText.match(/進入\s*([1-6./・\s]+)/);
	const courseText = compactText(entryMatch?.[1] ?? "");
	const courseOrder = [...courseText.matchAll(/[1-6]/g)].map((match) => Number.parseInt(match[0], 10));
	// This is a published entry forecast, not a measured start exhibition.
	const startExhibition = [];
	const forecastCourseOrder = courseOrder.length === 6 && new Set(courseOrder).size === 6 ? courseOrder : [];
	const officialForecast = forecastText ? {
		entryCourse: courseText,
		forecastCourseOrder,
		startExhibitionKind: "forecast",
		comment: forecastText,
		source: SUMINOE_SOURCE,
		sourceUrl: "",
	} : null;
	return { beforeInfo, startExhibition, originalExhibition: [], officialForecast };
}

function parseSuminoeTrifectaOdds(html) {
	const $ = load(html || "");
	const rows = [];
	$("table").each((_, table) => {
		const first = parseEmbeddedFrameNo($(table).find("tr").first().text());
		if (!first) {
			return;
		}
		let second = null;
		$(table).find("tr").slice(1).each((__, tr) => {
			const cells = $(tr).children("td").toArray();
			const secondCell = cells.find((cell) => /\bsize_m\b/.test(String($(cell).attr("class") ?? "")));
			if (secondCell) {
				second = parseFrameNo(readCellText($, secondCell));
			}
			const rateCell = cells.find((cell) => /\bren_rate\b/.test(String($(cell).attr("class") ?? "")));
			const thirdCell = cells.find((cell) => {
				const className = String($(cell).attr("class") ?? "");
				return /waku[1-6]/.test(className) && !/\bline\b|\bsize_m\b/.test(className);
			});
			const third = parseFrameNo(readCellText($, thirdCell));
			const odds = readCellText($, rateCell);
			if (second && third && odds && first !== second && first !== third && second !== third) {
				rows.push({
					betType: "3連単",
					combination: `${first}-${second}-${third}`,
					odds,
					source: SUMINOE_SOURCE,
				});
			}
		});
	});
	const unique = new Map(rows.map((row) => [row.combination, row]));
	return Array.from(unique.values()).sort((left, right) => left.combination.localeCompare(right.combination));
}

function createSuminoeRaceSourceStatus({ entryTable, motorSummary, beforeInfo, startExhibition, odds, fetchStatus }) {
	const statusFor = (key, value, emptyStatus = "parse-empty") => {
		if (value.length) return "available";
		if (fetchStatus[key] === "http-error") return "http-error";
		return emptyStatus;
	};
	return {
		entryTable: statusFor("entry", entryTable),
		motorSummary: statusFor("motor", motorSummary),
		officialBeforeInfo: statusFor("before", beforeInfo, "pending"),
		startExhibition: startExhibition.length ? "available-entry-only" : fetchStatus.before === "http-error" ? "http-error" : "pending",
		originalExhibition: "not-supported",
		originalOneLapTime: "not-supported",
		originalTurnTime: "not-supported",
		originalStraightTime: "not-supported",
		weatherCondition: "pending",
		waterSurfaceInfo: "available",
		resultList: fetchStatus.result === "http-error" ? "http-error" : "not-published",
		odds3tan: odds.length === 120 ? "available" : odds.length ? "parse-empty" : fetchStatus.odds === "http-error" ? "http-error" : "not-published",
		trifectaOdds: odds.length === 120 ? "available" : odds.length ? "parse-empty" : fetchStatus.odds === "http-error" ? "http-error" : "not-published",
		replay: "not-published",
	};
}

async function createSuminoeVenue(feed, date) {
	const venue = findVenue(feed, SUMINOE_VENUE_NAME);
	if (!venue) {
		console.log("[venue-extras] suminoe: not held today");
		return null;
	}

	try {
		const [topSettled, precheckSettled, motorRankSettled, boatSettled, waterSettled, scoreSettled, resultSettled] = await Promise.allSettled([
			fetchSuminoeHtml(SUMINOE_TOP_URL),
			fetchSuminoeHtml(SUMINOE_PRECHECK_URL),
			fetchSuminoeHtml(SUMINOE_MOTOR_RANKING_URL),
			fetchSuminoeHtml(SUMINOE_BOAT_DATA_URL),
			fetchSuminoeHtml(SUMINOE_WATER_SURFACE_URL),
			fetchSuminoeHtml(SUMINOE_SCORE_RANKING_URL),
			fetchSuminoeHtml(SUMINOE_RESULT_URL),
		]);
		const topHtml = topSettled.status === "fulfilled" ? topSettled.value : "";
		const precheckHtml = precheckSettled.status === "fulfilled" ? precheckSettled.value : "";
		const motorRankHtml = motorRankSettled.status === "fulfilled" ? motorRankSettled.value : "";
		const boatHtml = boatSettled.status === "fulfilled" ? boatSettled.value : "";
		const waterHtml = waterSettled.status === "fulfilled" ? waterSettled.value : "";
		const scoreHtml = scoreSettled.status === "fulfilled" ? scoreSettled.value : "";
		const resultHtml = resultSettled.status === "fulfilled" ? resultSettled.value : "";
		const topContext = parseSuminoeTopContext(topHtml);
		const precheckRows = parseSuminoePrecheck(precheckHtml);
		const motorRanking = parseSuminoeMotorRanking(motorRankHtml);
		const boatSummary = parseSuminoeBoatData(boatHtml);
		const waterSurfaceInfo = parseSuminoeWaterSurface(waterHtml);
		const precheckByRegistration = new Map(precheckRows.map((row) => [row.registrationNo, row]));
		const motorRankingByNo = new Map(motorRanking.map((row) => [row.motorNo, row]));
		const boatByNo = new Map(boatSummary.map((row) => [row.boatNo, row]));
		const races = getRaceList(venue);
		const raceExtras = [];

		for (const race of races) {
			const raceNo = Number(race.raceNo);
			const urls = {
				entry: toSuminoeRaceUrl("syusso10", raceNo),
				motor: toSuminoeRaceUrl("syusso05", raceNo),
				before: toSuminoeRaceUrl("yoso05", raceNo),
				odds: toSuminoeRaceUrl("odds01", raceNo),
				result: SUMINOE_RESULT_URL,
			};
			const settled = await Promise.allSettled([
				fetchSuminoeHtml(urls.entry),
				fetchSuminoeHtml(urls.motor),
				fetchSuminoeHtml(urls.before),
				fetchSuminoeHtml(urls.odds),
			]);
			const keys = ["entry", "motor", "before", "odds"];
			const htmlByKey = Object.fromEntries(keys.map((key, index) => [key, settled[index].status === "fulfilled" ? settled[index].value : ""]));
			const fetchStatus = Object.fromEntries(keys.map((key, index) => [key, settled[index].status === "fulfilled" ? "available" : "http-error"]));
			fetchStatus.result = resultSettled.status === "fulfilled" ? "available" : "http-error";
			const entryTable = parseSuminoeEntryTable(htmlByKey.entry, precheckByRegistration, boatByNo, motorRankingByNo);
			const motorSummary = parseSuminoeMotorHistory(htmlByKey.motor, entryTable, motorRankingByNo);
			const before = parseSuminoeBeforeInfo(htmlByKey.before, entryTable);
			const trifectaAll = parseSuminoeTrifectaOdds(htmlByKey.odds);
			const raceHeaders = parseSuminoeRaceHeaders(htmlByKey.entry);
			const raceDeadlines = parseSuminoeRaceDeadlines(htmlByKey.entry);
			const weatherCondition = normalizeVenueWeatherCondition(race?.weatherActual ?? venue?.weatherActual ?? null, {
				source: BOATRACE_OFFICIAL_SOURCE,
			});
			const sourceStatus = createSuminoeRaceSourceStatus({
				entryTable,
				motorSummary,
				beforeInfo: before.beforeInfo,
				startExhibition: before.startExhibition,
				odds: trifectaAll,
				fetchStatus,
			});
			if (weatherCondition) {
				sourceStatus.weatherCondition = "available";
			}
			const officialBeforeInfo = before.beforeInfo.length || before.startExhibition.length
				? {
					status: before.beforeInfo.length ? "available" : "pending",
					source: `${SUMINOE_SOURCE}+${BOATRACE_OFFICIAL_SOURCE}`,
					exhibitionRows: before.beforeInfo,
					startExhibition: before.startExhibition,
					weatherActual: weatherCondition,
					weatherCondition,
					officialForecast: before.officialForecast,
				}
				: null;
			raceExtras.push({
				raceNo,
				raceTitle: raceHeaders.get(raceNo) || compactText(race?.title),
				deadlineTime: raceDeadlines.get(raceNo) ?? compactText(race?.deadlineTime ?? race?.deadline),
				status: entryTable.length === 6 && motorSummary.length === 6 ? "available" : "waiting-suminoe-data",
				source: SUMINOE_SOURCE,
				sourceType: "suminoe-official-extras",
				sourceUrls: urls,
				sourceStatus,
				entryTable,
				suminoeEntryTable: entryTable,
				motorSummary,
				suminoeMotorHistory: motorSummary,
				boatSummary: entryTable.filter((row) => row.boatNo).map((row) => ({
					frameNo: row.frameNo,
					registrationNo: row.registrationNo,
					playerName: row.playerName,
					boatNo: row.boatNo,
					boatSecondRate: row.boatSecondRate,
					boatWinRate: row.boatWinRate,
					source: SUMINOE_SOURCE,
				})),
				officialBeforeInfo,
				beforeInfo: before.beforeInfo,
				startExhibition: before.startExhibition,
				originalExhibition: [],
				officialForecast: before.officialForecast,
				waterSurfaceInfo,
				weatherCondition,
				oddsPreview: trifectaAll.length === 120 ? {
					status: "available",
					source: SUMINOE_SOURCE,
					trifectaAll,
					updatedAt: getJstTimestamp(),
				} : null,
				suminoeTrifectaOdds: trifectaAll,
			});
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;
		const firstRace = raceExtras[0] ?? null;
		console.log(
			`[suminoe extras] races=${raceExtras.length} complete=${availableRaceCount} entry=${firstRace?.entryTable?.length ?? 0} motor=${firstRace?.motorSummary?.length ?? 0} before=${firstRace?.beforeInfo?.length ?? 0} start=${firstRace?.startExhibition?.length ?? 0} odds=${firstRace?.suminoeTrifectaOdds?.length ?? 0}`,
		);

		return {
			venueCode: String(venue.venueCode ?? "12").padStart(2, "0"),
			venueName: SUMINOE_VENUE_NAME,
			source: SUMINOE_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-suminoe-data",
			eventTitle: topContext.eventTitle || compactText(venue?.title ?? venue?.eventTitle),
			scheduleText: topContext.scheduleText,
			dayLabel: topContext.dayLabel,
			openTime: topContext.openTime,
			note: "住之江公式の出走表、モーター履歴、前検タイム、モーターランキング、ボートデータ、水面特性、3連単オッズを取得。",
			sourceStatus: {
				entryTable: raceExtras.some((race) => race.entryTable.length === 6) ? "available" : "parse-empty",
				officialBeforeInfo: raceExtras.some((race) => race.beforeInfo.length) ? "available" : "pending",
				startExhibition: raceExtras.some((race) => race.startExhibition.length) ? "available-entry-only" : "pending",
				originalExhibition: "not-supported",
				originalOneLapTime: "not-supported",
				originalTurnTime: "not-supported",
				originalStraightTime: "not-supported",
				motorSummary: raceExtras.some((race) => race.motorSummary.length === 6) ? "available" : "parse-empty",
				motorLotteryAndPrecheck: precheckRows.length ? "available" : precheckSettled.status === "fulfilled" ? "parse-empty" : "http-error",
				motorRanking: motorRanking.length ? "available" : motorRankSettled.status === "fulfilled" ? "parse-empty" : "http-error",
				boatSummary: boatSummary.length ? "available" : boatSettled.status === "fulfilled" ? "parse-empty" : "http-error",
				boatRanking: boatSummary.length ? "available" : boatSettled.status === "fulfilled" ? "parse-empty" : "http-error",
				precheckTime: precheckRows.some((row) => row.precheckTime) ? "available" : "parse-empty",
				waterSurfaceInfo: hasVenueExtraRows(waterSurfaceInfo) ? "available" : waterSettled.status === "fulfilled" ? "parse-empty" : "http-error",
				courseStats: waterSurfaceInfo.courseStats?.length ? "available" : "parse-empty",
				scoreRanking: /更新までしばらくお待ちください/.test(scoreHtml) ? "not-published" : scoreSettled.status === "fulfilled" ? "parse-empty" : "http-error",
				officialForecast: raceExtras.some((race) => race.officialForecast) ? "available" : "pending",
				resultList: /INDEX/.test(resultHtml) ? "not-published" : resultSettled.status === "fulfilled" ? "parse-empty" : "http-error",
				odds3tan: raceExtras.some((race) => race.suminoeTrifectaOdds.length === 120) ? "available" : "not-published",
				trifectaOdds: raceExtras.some((race) => race.suminoeTrifectaOdds.length === 120) ? "available" : "not-published",
				replay: "not-published",
			},
			motorLotteryAndPrecheck: precheckRows,
			motorRanking,
			boatSummary,
			waterSurfaceInfo,
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] suminoe failed: ${error.message}`);
		return {
			venueCode: String(venue.venueCode ?? "12").padStart(2, "0"),
			venueName: SUMINOE_VENUE_NAME,
			source: SUMINOE_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			sourceStatus: {
				entryTable: "http-error",
				motorSummary: "http-error",
				officialBeforeInfo: "http-error",
				startExhibition: "http-error",
				originalExhibition: "not-supported",
				originalOneLapTime: "not-supported",
				originalTurnTime: "not-supported",
				originalStraightTime: "not-supported",
				waterSurfaceInfo: "http-error",
				resultList: "http-error",
				odds3tan: "http-error",
				trifectaOdds: "http-error",
			},
			note: `Suminoe official extras fetch failed: ${error.message}`,
			races: [],
		};
	}
}

function createHeiwajimaRaceSourceStatus({ entryTable, motorSummary, beforeInfo, startExhibition, originalExhibition, odds, fetchStatus }) {
	const statusFor = (key, value, emptyStatus = "parse-empty") => {
		if (value.length) return "available";
		if (fetchStatus[key] === "http-error") return "http-error";
		return emptyStatus;
	};
	return {
		entryTable: statusFor("entry", entryTable),
		motorSummary: statusFor("motor", motorSummary),
		officialBeforeInfo: statusFor("before", beforeInfo, "pending"),
		startExhibition: statusFor("before", startExhibition, "pending"),
		originalExhibition: statusFor("before", originalExhibition, "pending"),
		originalOneLapTime: originalExhibition.some((row) => row.oneLapTime) ? "available" : "pending",
		originalTurnTime: originalExhibition.some((row) => row.turnTime) ? "available" : "pending",
		originalStraightTime: originalExhibition.some((row) => row.straightTime) ? "available" : "pending",
		weatherCondition: "pending",
		waterSurfaceInfo: "not-supported",
		resultList: fetchStatus.result === "http-error" ? "http-error" : "not-published",
		trifectaOdds: odds.length === 120 ? "available" : odds.length ? "parse-empty" : fetchStatus.odds === "http-error" ? "http-error" : "not-published",
	};
}

async function createHeiwajimaVenue(feed) {
	const venue = findVenue(feed, HEIWAJIMA_VENUE_NAME);
	if (!venue) {
		console.log("[venue-extras] heiwajima: not held today");
		return null;
	}

	try {
		const topHtml = await fetchHeiwajimaHtml(HEIWAJIMA_TOP_URL).catch(() => "");
		const topContext = parseHeiwajimaTopContext(topHtml);
		const races = getRaceList(venue);
		const raceExtras = [];

		for (const race of races) {
			const raceNo = Number(race.raceNo);
			const urls = {
				entry: toHeiwajimaRaceUrl("syusso08", raceNo),
				motor: toHeiwajimaRaceUrl("syusso05", raceNo),
				before: toHeiwajimaRaceUrl("yoso05", raceNo),
				odds: toHeiwajimaRaceUrl("odds01", raceNo),
				result: toHeiwajimaRaceUrl("kekka01", raceNo),
			};
			const settled = await Promise.allSettled(Object.values(urls).map((url) => fetchHeiwajimaHtml(url)));
			const keys = Object.keys(urls);
			const htmlByKey = Object.fromEntries(keys.map((key, index) => [key, settled[index].status === "fulfilled" ? settled[index].value : ""]));
			const fetchStatus = Object.fromEntries(keys.map((key, index) => [key, settled[index].status === "fulfilled" ? "available" : "http-error"]));
			const entryTable = parseHeiwajimaEntryTable(htmlByKey.entry);
			const motorSummary = parseHeiwajimaMotorHistory(htmlByKey.motor, entryTable);
			const before = parseHeiwajimaBeforeInfo(htmlByKey.before, entryTable);
			const trifectaAll = parseHeiwajimaTrifectaOdds(htmlByKey.odds);
			const header = parseHeiwajimaRaceHeader(htmlByKey.entry);
			const raceDeadlines = parseHeiwajimaRaceDeadlines(htmlByKey.entry);
			const weatherCondition = normalizeVenueWeatherCondition(race?.weatherActual ?? venue?.weatherActual ?? null, {
				source: BOATRACE_OFFICIAL_SOURCE,
			});
			const sourceStatus = createHeiwajimaRaceSourceStatus({
				entryTable,
				motorSummary,
				beforeInfo: before.beforeInfo,
				startExhibition: before.startExhibition,
				originalExhibition: before.originalExhibition,
				odds: trifectaAll,
				fetchStatus,
			});
			if (weatherCondition) {
				sourceStatus.weatherCondition = "available";
			}
			const officialBeforeInfo = before.beforeInfo.length || before.startExhibition.length
				? {
					status: "available",
					source: `${HEIWAJIMA_SOURCE}+${BOATRACE_OFFICIAL_SOURCE}`,
					exhibitionRows: before.beforeInfo,
					startExhibition: before.startExhibition,
					weatherActual: weatherCondition,
					weatherCondition,
				}
				: null;

			raceExtras.push({
				raceNo,
				raceTitle: header.raceTitle || compactText(race?.title),
				deadlineTime: raceDeadlines.get(raceNo) ?? compactText(race?.deadlineTime ?? race?.deadline),
				status: entryTable.length === 6 && motorSummary.length === 6 ? "available" : "waiting-heiwajima-data",
				source: HEIWAJIMA_SOURCE,
				sourceType: "heiwajima-official-extras",
				sourceUrls: urls,
				sourceStatus,
				entryTable,
				heiwajimaEntryTable: entryTable,
				motorSummary,
				heiwajimaMotorHistory: motorSummary,
				officialBeforeInfo,
				beforeInfo: before.beforeInfo,
				startExhibition: before.startExhibition,
				originalExhibition: before.originalExhibition,
				weatherCondition,
				oddsPreview: trifectaAll.length === 120 ? {
					status: "available",
					source: HEIWAJIMA_SOURCE,
					trifectaAll,
					updatedAt: getJstTimestamp(),
				} : null,
				heiwajimaTrifectaOdds: trifectaAll,
			});
			await sleep(REQUEST_INTERVAL_MS);
		}

		const availableRaceCount = raceExtras.filter((race) => race.status === "available").length;
		const firstRace = raceExtras[0] ?? null;
		console.log(
			`[heiwajima extras] races=${raceExtras.length} complete=${availableRaceCount} entry=${firstRace?.entryTable?.length ?? 0} motor=${firstRace?.motorSummary?.length ?? 0} before=${firstRace?.beforeInfo?.length ?? 0} start=${firstRace?.startExhibition?.length ?? 0} original=${firstRace?.originalExhibition?.length ?? 0} odds=${firstRace?.heiwajimaTrifectaOdds?.length ?? 0}`,
		);

		return {
			venueCode: String(venue.venueCode ?? "04").padStart(2, "0"),
			venueName: HEIWAJIMA_VENUE_NAME,
			source: HEIWAJIMA_SOURCE,
			isAvailable: availableRaceCount > 0,
			status: availableRaceCount > 0 ? "available" : "waiting-heiwajima-data",
			eventTitle: topContext.eventTitle || compactText(venue?.title ?? venue?.eventTitle),
			dayLabel: topContext.dayLabel,
			note: "\u5e73\u548c\u5cf6\u516c\u5f0f\u306e\u51fa\u8d70\u8868\u3001\u30e2\u30fc\u30bf\u30fc\u5c65\u6b74\u3001\u76f4\u524d\u60c5\u5831\u3001\u30aa\u30ea\u30b8\u30ca\u30eb\u5c55\u793a\u30013\u9023\u5358\u30aa\u30c3\u30ba\u3092\u53d6\u5f97\u3002",
			sourceStatus: {
				entryTable: raceExtras.some((race) => race.entryTable.length === 6) ? "available" : "parse-empty",
				motorSummary: raceExtras.some((race) => race.motorSummary.length === 6) ? "available" : "parse-empty",
				officialBeforeInfo: raceExtras.some((race) => race.beforeInfo.length) ? "available" : "pending",
				startExhibition: raceExtras.some((race) => race.startExhibition.length) ? "available" : "pending",
				originalExhibition: raceExtras.some((race) => race.originalExhibition.length) ? "available" : "pending",
				originalOneLapTime: raceExtras.some((race) => race.originalExhibition.some((row) => row.oneLapTime)) ? "available" : "pending",
				originalTurnTime: raceExtras.some((race) => race.originalExhibition.some((row) => row.turnTime)) ? "available" : "pending",
				originalStraightTime: raceExtras.some((race) => race.originalExhibition.some((row) => row.straightTime)) ? "available" : "pending",
				waterSurfaceInfo: "not-supported",
				resultList: "not-published",
				trifectaOdds: raceExtras.some((race) => race.heiwajimaTrifectaOdds.length === 120) ? "available" : "not-published",
			},
			races: raceExtras,
		};
	} catch (error) {
		console.warn(`[venue-extras] heiwajima failed: ${error.message}`);
		return {
			venueCode: String(venue.venueCode ?? "04").padStart(2, "0"),
			venueName: HEIWAJIMA_VENUE_NAME,
			source: HEIWAJIMA_SOURCE,
			isAvailable: false,
			status: "fetch-failed",
			sourceStatus: {
				entryTable: "http-error",
				motorSummary: "http-error",
				officialBeforeInfo: "http-error",
				startExhibition: "http-error",
				originalExhibition: "http-error",
				waterSurfaceInfo: "not-supported",
				resultList: "http-error",
				trifectaOdds: "http-error",
			},
			note: `Heiwajima official extras fetch failed: ${error.message}`,
			races: [],
		};
	}
}

const predictionHistoryKeys = ["wakamatsuCourseStats","wakamatsuFramePast10","fukuokaFramePast10","fukuokaCourseStats","fukuokaNationalRecent3","hamanakoFramePast10","hamanakoNationalRecent3","hamanakoLocalRecent3","tokuyamaFramePast10","todaFramePast10"];
export function preservePredictionHistory(output, previous, commonFeed) {
	if (output?.date !== commonFeed?.date) return;
	const date = output.date;
	for (const venue of output.venues ?? []) {
		const common = commonFeed.venues?.find(v=>String(v.venueCode)===String(venue.venueCode));
		const oldVenue = previous?.date===date ? previous.venues?.find(v=>String(v.venueCode)===String(venue.venueCode)) : undefined;
		for (const race of venue.races ?? []) {
			const commonRace = common?.races?.find(r=>Number(r.raceNo)===Number(race.raceNo));
			const oldRace = oldVenue?.races?.find(r=>Number(r.raceNo)===Number(race.raceNo));
			const deadline = Date.parse(date+"T"+(commonRace?.deadlineTime??"")+":00+09:00");
			if (!Number.isFinite(deadline)) continue;
			const valid = (rows, key) => Array.isArray(rows) && rows.length===6 && new Set(rows.map(r=>Number(r.frameNo))).size===6 &&
				rows.every(row=>{
					const id = String(row.registrationNo??row.registerNo??"");
					const expected = commonRace.racers?.find(r=>Number(r.frameNo)===Number(row.frameNo));
					const ev = row.historyEvidence;
					const at = Date.parse(ev?.fetchedAt??"");
					if (!id || id!==String(expected?.registrationNo??"") || ev?.date!==date.replaceAll("-","") ||
						Number(ev?.raceNo)!==Number(race.raceNo)||!Number.isFinite(at)||at>=deadline||
						at<Date.parse(date+"T00:00:00+09:00")) return false;
					try{
						if (key==="fukuokaCourseStats"||key==="fukuokaNationalRecent3") return String(venue.venueCode).padStart(2,"0")==="22"&&commonHistoryEvidenceValid(row,key,date,race.raceNo,deadline);
						const u=new URL(ev.sourceUrl);
						if(key==="todaFramePast10")return String(venue.venueCode).padStart(2,"0")==="02"&&row.source==="boatrace-toda.jp"&&u.origin==="https://www.boatrace-toda.jp"&&u.pathname==="/xml/kaisai/"+ev.date+"/race_table_10race_"+String(race.raceNo).padStart(2,"0")+".xml";
						const extraKinds={hamanakoNationalRecent3:"2",hamanakoLocalRecent3:"3",hamanakoFramePast10:"4"};
						if(Object.hasOwn(extraKinds,key))return String(venue.venueCode).padStart(2,"0")==="06"&&row.source==="boatrace-hamanako.jp"&&u.origin==="https://www.boatrace-hamanako.jp"&&u.pathname==="/modules/yosou/group-syussou.php"&&u.searchParams.get("kind")===extraKinds[key]&&u.searchParams.get("if")==="1"&&u.searchParams.get("day")===ev.date&&Number(u.searchParams.get("race"))===Number(race.raceNo);
						if(key==="tokuyamaFramePast10")return String(venue.venueCode).padStart(2,"0")==="18"&&row.source==="boatrace-tokuyama.jp"&&u.origin==="https://www.boatrace-tokuyama.jp"&&u.pathname==="/modules/yosou/waku10.php"&&u.searchParams.get("if")==="1"&&u.searchParams.get("day")===ev.date&&Number(u.searchParams.get("race"))===Number(race.raceNo);
						const pathOk=key==="fukuokaFramePast10"?u.origin==="https://www.boatrace-fukuoka.com"&&u.pathname==="/modules/yosou/waku10.php":
							u.origin==="https://www.wmb.jp"&&u.pathname==="/modules/yosou/group-syussou.php"&&u.searchParams.get("kind")===(key==="wakamatsuCourseStats"?"2":"5");
						return pathOk&&u.searchParams.get("day")===ev.date&&Number(u.searchParams.get("race"))===Number(race.raceNo);
					}catch{return false;}
				});
			for (const key of predictionHistoryKeys) {
				if (valid(race[key],key)) {
					if (race.predictionHistorySnapshots?.[key]) {
						delete race.predictionHistorySnapshots[key];
						if (!Object.keys(race.predictionHistorySnapshots).length) delete race.predictionHistorySnapshots;
					}
					continue;
				}
				const candidates = [oldRace?.[key], oldRace?.predictionHistorySnapshots?.[key],race.predictionHistorySnapshots?.[key]].filter(rows=>valid(rows,key));
				candidates.sort((a,b)=>Date.parse(b[0].historyEvidence.fetchedAt)-Date.parse(a[0].historyEvidence.fetchedAt));
				if (candidates.length) race.predictionHistorySnapshots={...(race.predictionHistorySnapshots??{}),[key]:candidates[0]};
			}
		}
	}
}

export async function main(rawOptions = parseUpdateBoatVenueExtrasOptions()) {
	setOutputDirectory(rawOptions.outputDir);
	const timestamps = getJstTimestampParts(rawOptions.targetDate);
	const generatedAt = getJstTimestamp();
	const previousVenueExtrasFeedRaw = await readJsonIfExists(venueExtrasPath);
	const feed = await readTodayRaceDetails();
	const date = normalizeTargetDate(rawOptions.targetDate ?? feed?.date, timestamps.date);
	const previousVenueExtrasFeed = previousVenueExtrasFeedRaw?.date === date ? previousVenueExtrasFeedRaw : null;
	const targetVenues = parseTargetVenues(rawOptions.targetVenues);
	const targetFeed = filterFeedToTargetVenues(feed, targetVenues);
	const venueMap = new Map(
		(targetVenues.length ? previousVenueExtrasFeed?.venues ?? [] : []).map((venue) => [venue.venueName, venue]),
	);
	for (const venue of createOfficialBeforeInfoVenues(targetFeed)) {
		venueMap.set(venue.venueName, mergeVenueRecord(venueMap.get(venue.venueName) ?? null, venue));
	}

	const edogawaVenue = await createEdogawaVenue(targetFeed, date);
	if (edogawaVenue) {
		venueMap.set(edogawaVenue.venueName, mergeVenueRecord(venueMap.get(edogawaVenue.venueName) ?? null, edogawaVenue));
	}

	const gamagoriVenue = await createGamagoriVenue(targetFeed, date);
	if (gamagoriVenue) {
		venueMap.set(gamagoriVenue.venueName, mergeVenueRecord(venueMap.get(gamagoriVenue.venueName) ?? null, gamagoriVenue));
	}

	const shimonosekiVenue = await createShimonosekiVenue(targetFeed, date);
	if (shimonosekiVenue) {
		venueMap.set(shimonosekiVenue.venueName, mergeVenueRecord(venueMap.get(shimonosekiVenue.venueName) ?? null, shimonosekiVenue));
	}

	const omuraVenue = await createOmuraVenue(targetFeed, date);
	if (omuraVenue) {
		venueMap.set(omuraVenue.venueName, mergeVenueRecord(venueMap.get(omuraVenue.venueName) ?? null, omuraVenue));
	}

	const karatsuVenue = await createKaratsuVenue(targetFeed);
	if (karatsuVenue) {
		venueMap.set(karatsuVenue.venueName, mergeVenueRecord(venueMap.get(karatsuVenue.venueName) ?? null, karatsuVenue));
	}

	const marugameVenue = await createMarugameVenue(targetFeed, date);
	if (marugameVenue) {
		venueMap.set(marugameVenue.venueName, mergeVenueRecord(venueMap.get(marugameVenue.venueName) ?? null, marugameVenue));
	}

	const tokuyamaVenue = await createTokuyamaVenue(targetFeed, date);
	if (tokuyamaVenue) {
		venueMap.set(tokuyamaVenue.venueName, mergeVenueRecord(venueMap.get(tokuyamaVenue.venueName) ?? null, tokuyamaVenue));
	}

	const mikuniVenue = await createMikuniVenue(targetFeed);
	if (mikuniVenue) {
		venueMap.set(mikuniVenue.venueName, mergeVenueRecord(venueMap.get(mikuniVenue.venueName) ?? null, mikuniVenue));
	}

	const narutoVenue = await createNarutoVenue(targetFeed, date);
	if (narutoVenue) {
		venueMap.set(narutoVenue.venueName, mergeVenueRecord(venueMap.get(narutoVenue.venueName) ?? null, narutoVenue));
	}

	const tamagawaVenue = await createTamagawaVenue(targetFeed, date);
	if (tamagawaVenue) {
		venueMap.set(tamagawaVenue.venueName, mergeVenueRecord(venueMap.get(tamagawaVenue.venueName) ?? null, tamagawaVenue));
	}

	const tsuVenue = await createTsuVenue(targetFeed, date);
	if (tsuVenue) {
		venueMap.set(tsuVenue.venueName, mergeVenueRecord(venueMap.get(tsuVenue.venueName) ?? null, tsuVenue));
	}

	const wakamatsuVenue = await createWakamatsuVenue(targetFeed, date);
	if (wakamatsuVenue) {
		venueMap.set(wakamatsuVenue.venueName, mergeVenueRecord(venueMap.get(wakamatsuVenue.venueName) ?? null, wakamatsuVenue));
	}

	const tokonameVenue = await createTokonameVenue(targetFeed);
	if (tokonameVenue) {
		venueMap.set(tokonameVenue.venueName, mergeVenueRecord(venueMap.get(tokonameVenue.venueName) ?? null, tokonameVenue));
	}

	const ashiyaVenue = await createAshiyaVenue(targetFeed, date);
	if (ashiyaVenue) {
		venueMap.set(ashiyaVenue.venueName, mergeVenueRecord(venueMap.get(ashiyaVenue.venueName) ?? null, ashiyaVenue));
	}

	const kiryuVenue = await createKiryuVenue(targetFeed, date);
	if (kiryuVenue) {
		venueMap.set(kiryuVenue.venueName, mergeVenueRecord(venueMap.get(kiryuVenue.venueName) ?? null, kiryuVenue));
	}

	const heiwajimaVenue = await createHeiwajimaVenue(targetFeed);
	if (heiwajimaVenue) {
		venueMap.set(heiwajimaVenue.venueName, mergeVenueRecord(venueMap.get(heiwajimaVenue.venueName) ?? null, heiwajimaVenue));
	}

	const suminoeVenue = await createSuminoeVenue(targetFeed, date);
	if (suminoeVenue) {
		venueMap.set(suminoeVenue.venueName, mergeVenueRecord(venueMap.get(suminoeVenue.venueName) ?? null, suminoeVenue));
	}

	const miyajimaVenue = await createMiyajimaVenue(targetFeed, date);
	if (miyajimaVenue) {
		venueMap.set(miyajimaVenue.venueName, mergeVenueRecord(venueMap.get(miyajimaVenue.venueName) ?? null, miyajimaVenue));
	}

	const amagasakiVenue = await createAmagasakiVenue(targetFeed, date);
	if (amagasakiVenue) {
		venueMap.set(amagasakiVenue.venueName, mergeVenueRecord(venueMap.get(amagasakiVenue.venueName) ?? null, amagasakiVenue));
	}

	const hamanakoVenue = await buildHamanakoVenueExtras(targetFeed, date);
	if (hamanakoVenue) {
		venueMap.set(hamanakoVenue.venueName, mergeVenueRecord(venueMap.get(hamanakoVenue.venueName) ?? null, hamanakoVenue));
	}

	const todaVenue = await buildTodaVenueExtras(targetFeed, date);
	if (todaVenue) {
		venueMap.set(todaVenue.venueName, mergeVenueRecord(venueMap.get(todaVenue.venueName) ?? null, todaVenue));
	}

	const fukuokaVenue = await createFukuokaVenue(targetFeed, date, previousVenueExtrasFeed?.venues?.find(v=>String(v.venueCode).padStart(2,"0")==="22"));
	if (fukuokaVenue) {
		venueMap.set(fukuokaVenue.venueName, mergeVenueRecord(venueMap.get(fukuokaVenue.venueName) ?? null, fukuokaVenue));
	}

	const kojimaVenue = await createKojimaVenue(targetFeed, date);
	if (kojimaVenue) {
		venueMap.set(kojimaVenue.venueName, mergeVenueRecord(venueMap.get(kojimaVenue.venueName) ?? null, kojimaVenue));
	}

	const biwakoVenue = await createBiwakoVenue(targetFeed, date);
	if (biwakoVenue) {
		venueMap.set(biwakoVenue.venueName, mergeVenueRecord(venueMap.get(biwakoVenue.venueName) ?? null, biwakoVenue));
	}

	const venues = Array.from(venueMap.values())
		.map(attachVenueOfficialIntegrationMetadata)
		.map(normalizeVenueExtraOfficialCoverage);

	const output = {
		version: 1,
		generatedAt,
		date,
		source: "boatrace-official-beforeinfo+venue-official-sites",
		venues,
	};
	const preservationResult = preserveVenueExtrasFeed(output, previousVenueExtrasFeed, { generatedAt });
	preservePredictionHistory(output, previousVenueExtrasFeed, feed);

	await mkdir(path.dirname(venueExtrasPath), { recursive: true });
	await writeFile(venueExtrasPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");

	console.log(`updated: ${venueExtrasPath}`);
	console.log(`source: ${output.source}`);
	console.log(`date: ${output.date}`);
	console.log(`venues: ${venues.length}`);
	if (targetVenues.length) {
		console.log(`[venue-extras] targeted venues: ${targetVenues.join(", ")}`);
	}
	console.log(`[venue-extras] preserved exhibition snapshots: ${preservationResult.preservedCount}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
	main().catch((error) => {
		console.error(error);
		process.exitCode = 1;
	});
}
