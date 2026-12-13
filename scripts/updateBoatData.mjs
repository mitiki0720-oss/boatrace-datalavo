import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveJstTargetDate } from "./boatRaceDate.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_MODES = new Set(["initial", "active", "results", "final", "delta"]);
const VALID_TARGET_SESSIONS = new Set(["auto", "morning", "day", "night"]);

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
		if (key === "skip-boatrace-ex" && separatorIndex < 0) {
			parsed.skipBoatraceEx = true;
			continue;
		}
		const value = separatorIndex >= 0 ? trimmed.slice(separatorIndex + 1) : argv[index + 1];

		switch (key) {
			case "mode":
				parsed.mode = value;
				if (separatorIndex < 0) {
					index += 1;
				}
				break;
			case "targetSession":
			case "target-session":
				parsed.targetSession = value;
				if (separatorIndex < 0) {
					index += 1;
				}
				break;
			case "targetDate":
			case "target-date":
				parsed.targetDate = value;
				if (separatorIndex < 0) {
					index += 1;
				}
				break;
			case "outputDir":
			case "output-dir":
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

function normalizeMode(value) {
	return VALID_MODES.has(value) ? value : "initial";
}

function normalizeTargetSession(value) {
	return VALID_TARGET_SESSIONS.has(value) ? value : "auto";
}

function buildTodayDetailsArgs({ mode, targetSession, targetDate }) {
	const args = [
		"scripts/updateBoatTodayRaceDetails.mjs",
		"--mode",
		mode,
		"--target-session",
		targetSession,
		"--target-date",
		targetDate,
	];

	if (mode === "active") {
		args.push("--fetch-sections", "raceTitles,odds,beforeInfo");
	}

	if (mode === "results") {
		args.push("--fetch-sections", "raceTitles,resultList,detailedResults,odds,beforeInfo,venueWeather");
	}

	if (mode === "final") {
		args.push("--fetch-sections", "raceTitles,resultList,detailedResults,odds,beforeInfo,venueWeather");
	}

	return args;
}

function appendOutputDir(args, outputDir) {
	if (outputDir) {
		args.push("--output-dir", outputDir);
	}
	return args;
}

function buildVenueExtrasArgs({ mode, targetDate }) {
	if (mode !== "initial" && mode !== "active" && mode !== "final") {
		return null;
	}

	return ["scripts/updateBoatVenueExtras.mjs", "--target-date", targetDate];
}

function buildUpcomingScheduleArgs({ targetDate }) {
	return ["scripts/updateBoatUpcomingSchedule.mjs", "--target-date", targetDate];
}

function buildExhibitionGapsCheckArgs() {
	return ["scripts/checkBoatExhibitionGaps.mjs"];
}

function buildExhibitionCoverageCheckArgs() {
	return ["scripts/checkBoatExhibitionCoverage.mjs"];
}

function buildBoatExHistoricalSourceIndexArgs() {
	return ["scripts/generateBoatExHistoricalSourceIndex.mjs"];
}

function buildBoatExHistoricalSourceIndexCheckArgs() {
	return ["scripts/checkBoatExHistoricalSourceIndex.mjs"];
}

function buildBoatExRegisteredRacerIdentityRegistryArgs() {
	return ["scripts/generateBoatExRegisteredRacerIdentityRegistry.mjs", "--write"];
}

function buildBoatExRegistryLinkageGapWriteArgs() {
	return ["scripts/checkBoatExRegistryLinkageGap.mjs", "--write"];
}

function buildBoatExRegistryLinkageGapCheckArgs() {
	return ["scripts/checkBoatExRegistryLinkageGap.mjs"];
}

function buildBoatExRacerFeaturesArgs() {
	return ["scripts/generateBoatExRacerFeatures.mjs"];
}

function buildBoatExRacerFeaturesCheckArgs() {
	return ["scripts/checkBoatExRacerIdentityCompleteness.mjs"];
}

function buildBoatExCurrentDayPredictionCoverageArgs() {
	return ["scripts/generateBoatExCurrentDayPredictionCoverage.mjs"];
}

function buildBoatExCurrentDayPredictionCoverageCheckArgs() {
	return ["scripts/checkBoatExCurrentDayPredictionCoverage.mjs"];
}

function runNodeScript(args) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, args, {
			cwd: path.resolve(__dirname, ".."),
			stdio: "inherit",
			env: process.env,
		});

		child.on("error", reject);
		child.on("exit", (code) => {
			if (code === 0) {
				resolve();
				return;
			}

			const error = new Error(`command failed with exit code ${code ?? "unknown"}: node ${args.join(" ")}`);
			error.exitCode = code;
			reject(error);
		});
	});
}

export function parseUpdateBoatDataOptions(argv = process.argv.slice(2), env = process.env) {
	const cliArgs = parseCliArgs(argv);
	return {
		mode: normalizeMode(cliArgs.mode ?? env.BOAT_RACE_MODE),
		targetSession: normalizeTargetSession(cliArgs.targetSession ?? env.BOAT_RACE_TARGET_SESSION),
		targetDate: resolveJstTargetDate(cliArgs.targetDate ?? env.BOAT_RACE_TARGET_DATE),
		outputDir: cliArgs.outputDir ?? env.BOAT_RACE_OUTPUT_DIR,
		skipBoatraceEx: cliArgs.skipBoatraceEx === true,
	};
}

export async function main(rawOptions = parseUpdateBoatDataOptions(), runScript = runNodeScript) {
	const options = {
		mode: normalizeMode(rawOptions.mode),
		targetSession: normalizeTargetSession(rawOptions.targetSession),
		targetDate: resolveJstTargetDate(rawOptions.targetDate),
	};

	console.log(`[update-boat-data] mode=${options.mode} targetSession=${options.targetSession} targetDate=${options.targetDate}`);

	if (options.mode === "results") {
		console.log("[update-boat-data] results mode refreshes results, odds, beforeinfo, and venue weather for today race details.");
	}

	if (options.mode === "final") {
		console.log("[update-boat-data] final mode runs all-race result completion, beforeinfo backfill, and a final venue-extras refresh.");
	}

	await runScript(appendOutputDir(buildTodayDetailsArgs(options), rawOptions.outputDir));
	// Delta intentionally avoids full venue extras, schedule, legacy EX and historical checks.
	// Existing scheduled modes are not changed; activation belongs to a later phase.
	if (options.mode === "delta") return;

	const venueExtrasArgs = buildVenueExtrasArgs(options);
	if (venueExtrasArgs) {
		console.log(`[update-boat-data] venue extras update enabled for mode=${options.mode}`);
		await runScript(appendOutputDir(venueExtrasArgs, rawOptions.outputDir));
	} else {
		console.log(`[update-boat-data] skipping venue extras for mode=${options.mode}`);
	}

	console.log("[update-boat-data] upcoming schedule update enabled");
	try {
		await runScript(appendOutputDir(buildUpcomingScheduleArgs(options), rawOptions.outputDir));
	} catch (error) {
		if (error?.exitCode !== 2) throw error;
		console.warn(`::warning::SCHEDULE_HOLD targetDate=${options.targetDate}; official schedule unavailable; existing schedule JSON retained. ${error.message}`);
	}

	if (rawOptions.skipBoatraceEx === true) {
		console.log("[update-boat-data] BOATRACE EX-only generation and checks skipped for this run");
	} else {
		console.log("[update-boat-data] BOATRACE EX historical source index enabled");
		await runScript(buildBoatExHistoricalSourceIndexArgs());
		await runScript(buildBoatExHistoricalSourceIndexCheckArgs());
		console.log("[update-boat-data] BOATRACE EX current-day official registry supplement enabled");
		await runScript(buildBoatExRegisteredRacerIdentityRegistryArgs());
		console.log("[update-boat-data] BOATRACE EX racer features enabled");
		await runScript(buildBoatExRacerFeaturesArgs());
		await runScript(buildBoatExRacerFeaturesCheckArgs());
		await runScript(buildBoatExRegistryLinkageGapWriteArgs());
		await runScript(buildBoatExRegistryLinkageGapCheckArgs());
		console.log("[update-boat-data] BOATRACE EX current-day prediction coverage enabled");
		await runScript(buildBoatExCurrentDayPredictionCoverageArgs());
		await runScript(buildBoatExCurrentDayPredictionCoverageCheckArgs());
	}

	if (venueExtrasArgs) {
		console.log("[update-boat-data] exhibition gap check enabled");
		await runScript(appendOutputDir(buildExhibitionGapsCheckArgs(), rawOptions.outputDir));
		console.log("[update-boat-data] exhibition coverage check enabled");
		await runScript(appendOutputDir(buildExhibitionCoverageCheckArgs(), rawOptions.outputDir));
	}
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
	main().catch((error) => {
		console.error("failed to update boat race data");
		console.error(error);
		process.exitCode = 1;
	});
}
