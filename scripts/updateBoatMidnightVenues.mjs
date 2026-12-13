import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getJstTimestamp, getJstTimestampParts, normalizeTargetDate, resolveJstTargetDate } from "./boatRaceDate.mjs";
import { main as updateTodayRaceDetails } from "./updateBoatTodayRaceDetails.mjs";
import { main as updateBoatVenueExtras } from "./updateBoatVenueExtras.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const dataDirectory = path.join(projectRoot, "public", "data", "boatrace");
const DEFAULT_INPUT_PATH = path.join(dataDirectory, "today.generated.json");
const OFFICIAL_RACE_INDEX_URL = "https://www.boatrace.jp/owpc/pc/race/index";
const MIDNIGHT_LABEL_PATTERN = /ミッドナイト|midnight/i;
const MIDNIGHT_CLOSING_MINUTES = 21 * 60;

function parseCliArgs(argv = process.argv.slice(2)) {
	const parsed = { dryRun: false, scheduledRun: process.env.BOAT_MIDNIGHT_SCHEDULED === "true" };

	for (let index = 0; index < argv.length; index += 1) {
		const token = argv[index];
		if (token === "--dry-run") {
			parsed.dryRun = true;
			continue;
		}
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
				if (separatorIndex < 0) index += 1;
				break;
			case "input":
				parsed.inputPath = value;
				if (separatorIndex < 0) index += 1;
				break;
			case "audit-path":
				parsed.auditPath = value;
				if (separatorIndex < 0) index += 1;
				break;
			default:
				break;
		}
	}

	return parsed;
}

function toMinutes(value) {
	const match = String(value ?? "").match(/^(\d{1,2}):(\d{2})$/);
	if (!match) return null;
	const hours = Number.parseInt(match[1], 10);
	const minutes = Number.parseInt(match[2], 10);
	if (hours > 23 || minutes > 59) return null;
	return hours * 60 + minutes;
}

function latestDeadlineTime(venue) {
	const deadlines = (venue?.races ?? [])
		.map((race) => ({ value: race?.deadlineTime ?? race?.startTime ?? "", minutes: toMinutes(race?.deadlineTime ?? race?.startTime) }))
		.filter((entry) => Number.isInteger(entry.minutes));
	if (!deadlines.length) return { value: null, minutes: null };
	return deadlines.reduce((latest, entry) => entry.minutes > latest.minutes ? entry : latest);
}

function venueLabels(venue) {
	const fields = [
		"title",
		"dayText",
		"statusText",
		"session",
		"category",
		"dayPart",
		"venueType",
		"meetingType",
		"meetingCategory",
		"eventType",
		"displayLabel",
		"label",
	];
	const labels = fields
		.map((field) => ({ field, value: venue?.[field] }))
		.filter((entry) => typeof entry.value === "string" && entry.value.trim());
	if (Array.isArray(venue?.tags)) {
		labels.push(...venue.tags.filter((value) => typeof value === "string").map((value) => ({ field: "tags", value })));
	}
	return labels;
}

export function detectMidnightVenues(feed) {
	const detectedVenues = [];
	const skippedVenues = [];

	for (const venue of feed?.venues ?? []) {
		const labels = venueLabels(venue);
		const explicitLabel = labels.find((entry) => MIDNIGHT_LABEL_PATTERN.test(entry.value));
		const latestClosing = latestDeadlineTime(venue);
		const base = {
			venueCode: String(venue?.venueCode ?? ""),
			venueName: String(venue?.venueName ?? ""),
			title: String(venue?.title ?? ""),
			raceCount: Array.isArray(venue?.races) ? venue.races.length : 0,
			latestClosingTime: latestClosing.value,
			latestClosingMinutes: latestClosing.minutes,
			source: String(venue?.source ?? ""),
		};

		if (explicitLabel) {
			detectedVenues.push({
			...base,
			detection: "explicit-label",
			detectionDetail: `${explicitLabel.field}: ${explicitLabel.value}`,
		});
			continue;
		}

		if (Number.isInteger(latestClosing.minutes) && latestClosing.minutes >= MIDNIGHT_CLOSING_MINUTES) {
			detectedVenues.push({
			...base,
			detection: "late-closing-fallback",
			detectionDetail: `no explicit midnight label; latest closing ${latestClosing.value} is at or after 21:00 JST`,
		});
			continue;
		}

		skippedVenues.push({
			...base,
			reason: latestClosing.value
				? `no explicit midnight label and latest closing ${latestClosing.value} is before 21:00 JST`
				: "no explicit midnight label and no parseable closing time",
		});
	}

	return { detectedVenues, skippedVenues };
}

async function readJson(filePath) {
	return JSON.parse(await readFile(filePath, "utf8"));
}

// Count unique boats with positive exhibition times, not merely nonempty rows.
function hasCompleteExhibitionTimes(race) {
	const frames = new Set();
	for (const row of Array.isArray(race?.exhibitions) ? race.exhibitions : []) {
		const frame = Number(row?.frameNo ?? row?.frame ?? row?.lane ?? row?.boatNumber);
		const value = String(row?.exhibitionTime ?? row?.displayTime ?? row?.time ?? "").normalize("NFKC").replace(/\s*秒$/u, "").trim();
		if (Number.isInteger(frame) && frame >= 1 && frame <= 6 && /^\d+(?:\.\d+)?$/.test(value) && Number(value) > 0) frames.add(frame);
	}
	return frames.size === 6;
}

function countVenueCoverage(feed, targetVenueCodes) {
	const targetCodes = new Set(targetVenueCodes);
	const venues = (feed?.venues ?? []).filter((venue) => targetCodes.has(String(venue?.venueCode ?? "")));
	const races = venues.flatMap((venue) => venue.races ?? []);
	const confirmedRaces = races.filter((race) => race?.result?.status === "confirmed");
	return {
		venueCount: venues.length,
		raceCount: races.length,
		exhibitionRaceCount: races.filter((race) => Array.isArray(race?.exhibitions) && race.exhibitions.length > 0).length,
		completeExhibitionTimeRaceCount: races.filter(hasCompleteExhibitionTimes).length,
		confirmedRaceCount: confirmedRaces.length,
		confirmedMissingExhibitionTimeRaceCount: confirmedRaces.filter((race) => !hasCompleteExhibitionTimes(race)).length,
		settledRaceCount: races.filter((race) => race?.result?.status && !["pending", "scheduled"].includes(race.result.status)).length,
		weatherVenueCount: venues.filter((venue) => venue?.weatherActual?.weather || venue?.weatherActual?.windSpeed || venue?.weatherActual?.waterTemperature).length,
	};
}

function calendarDayDifference(later, earlier) {
	const parseDay = (value) => {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return null;
		const date = new Date(`${value}T00:00:00.000Z`);
		return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date.getTime();
	};
	const laterTime = parseDay(later);
	const earlierTime = parseDay(earlier);
	return laterTime === null || earlierTime === null ? null : (laterTime - earlierTime) / 86_400_000;
}

export function classifyMidnightRunDate({ sourceDate, targetDate, scheduledRun = false, autoTargetDate = false, now = new Date() }) {
	const jst = getJstTimestampParts(undefined, now);
	// There are no scheduled midnight-venue slots between 00:00 and 16:59 JST.
	// A run in this window belongs to an earlier evening and must not update the new day.
	if (scheduledRun && autoTargetDate && jst.hour < 17) {
		const ageDays = calendarDayDifference(targetDate, sourceDate);
		if (ageDays === 0 || ageDays === 1) {
			return {
				status: "SKIPPED_DELAYED",
				reason: `schedule ran outside 17:00-23:59 JST; input date=${sourceDate}, current JST date=${targetDate}`,
			};
		}
	}
	if (sourceDate !== targetDate) {
		throw new Error(`today feed date ${sourceDate ?? "missing"} does not match target date ${targetDate}`);
	}
	return { status: "RUN" };
}

async function fileSha256(filePath) {
	try {
		return createHash("sha256").update(await readFile(filePath)).digest("hex");
	} catch (error) {
		if (error?.code === "ENOENT") return null;
		throw error;
	}
}

function generatedDataPaths(inputPath) {
	const directory = path.dirname(inputPath);
	return [
		inputPath,
		path.join(directory, "today-race-details.generated.json"),
		path.join(directory, "venue-extras.generated.json"),
	];
}

async function reportActionsStatus({ status, targetDate, sourceDate, reason, updatedDataFiles }, rawOptions) {
	const outputPath = rawOptions.githubOutputPath ?? process.env.GITHUB_OUTPUT;
	const summaryPath = rawOptions.githubSummaryPath ?? process.env.GITHUB_STEP_SUMMARY;
	if (outputPath) await appendFile(outputPath, `status=${status}\n`, "utf8");
	if (summaryPath) {
		await appendFile(summaryPath, [
			"## Midnight venue update",
			`- Status: ${status}`,
			`- Current JST date: ${targetDate}`,
			`- Input feed date: ${sourceDate ?? "missing"}`,
			`- Reason: ${reason}`,
			`- Changed data files: ${updatedDataFiles.length ? updatedDataFiles.join(", ") : "none"}`,
			"",
		].join("\n"), "utf8");
	}
}

function buildAudit({ targetDate, inputPath, detection, dryRun, beforeCoverage, afterCoverage, changedDataFiles }) {
	return {
		version: 1,
		generatedAt: getJstTimestamp(),
		targetDate,
		dryRun,
		detection: {
			method: "official source label first; per-venue latest closing time fallback at or after 21:00 JST",
			count: detection.detectedVenues.length,
			venues: detection.detectedVenues,
			skippedVenues: detection.skippedVenues,
		},
		input: {
			path: path.relative(projectRoot, inputPath).replaceAll("\\", "/"),
			sourceUrl: OFFICIAL_RACE_INDEX_URL,
		},
		updatedDataFiles: changedDataFiles,
		coverage: {
			before: beforeCoverage,
			after: afterCoverage,
		},
		result: detection.detectedVenues.length === 0
			? { status: "no-midnight-venues", message: "No midnight venues detected; no race data was updated." }
			: dryRun
				? { status: "dry-run", message: "Midnight venues detected; no files were updated." }
				: changedDataFiles.length
					? { status: "updated", message: "Detected midnight venue data files changed using official sources." }
					: { status: "unchanged", message: "Midnight venues were checked; generated data files did not change." },
	};
}

export async function main(rawOptions = parseCliArgs(), dependencies = {}) {
	const inputPath = path.resolve(projectRoot, rawOptions.inputPath ?? DEFAULT_INPUT_PATH);
	const sourceFeed = await readJson(inputPath);
	const now = rawOptions.now ?? new Date();
	const jstNow = getJstTimestampParts(undefined, now);
	const requestedDate = String(rawOptions.targetDate ?? "").trim();
	const autoTargetDate = requestedDate === "auto";
	const targetDate = autoTargetDate
		? jstNow.date
		: requestedDate
			? resolveJstTargetDate(requestedDate, now)
			: normalizeTargetDate(sourceFeed?.date, jstNow.date);
	const dateDecision = classifyMidnightRunDate({
		sourceDate: sourceFeed?.date,
		targetDate,
		scheduledRun: rawOptions.scheduledRun === true,
		autoTargetDate,
		now,
	});
	if (dateDecision.status === "SKIPPED_DELAYED") {
		const audit = {
			version: 1,
			generatedAt: getJstTimestamp(now),
			targetDate,
			input: { path: path.relative(projectRoot, inputPath).replaceAll("\\", "/"), sourceUrl: OFFICIAL_RACE_INDEX_URL, date: sourceFeed.date },
			updatedDataFiles: [],
			result: { status: "skipped-delayed", message: dateDecision.reason },
		};
		console.warn(`::warning::[boat-midnight] SKIPPED_DELAYED ${dateDecision.reason}; no data or audit file was written`);
		await reportActionsStatus({ status: "SKIPPED_DELAYED", targetDate, sourceDate: sourceFeed.date, reason: dateDecision.reason, updatedDataFiles: [] }, rawOptions);
		return audit;
	}

	const detection = detectMidnightVenues(sourceFeed);
	const targetVenueCodes = detection.detectedVenues.map((venue) => venue.venueCode).filter(Boolean);
	const beforeCoverage = countVenueCoverage(sourceFeed, targetVenueCodes);
	let afterCoverage = beforeCoverage;
	let changedDataFiles = [];

	if (!rawOptions.dryRun && targetVenueCodes.length > 0) {
		const targetVenues = targetVenueCodes.join(",");
		console.log(`[boat-midnight] updating ${targetVenues} for ${targetDate}`);
		const dataPaths = generatedDataPaths(inputPath);
		const beforeHashes = await Promise.all(dataPaths.map(fileSha256));
		await (dependencies.updateTodayRaceDetails ?? updateTodayRaceDetails)({ mode: "final", targetSession: "auto", targetDate, targetVenues });
		await (dependencies.updateBoatVenueExtras ?? updateBoatVenueExtras)({ targetDate, targetVenues });
		const afterHashes = await Promise.all(dataPaths.map(fileSha256));
		changedDataFiles = dataPaths
			.filter((_, index) => beforeHashes[index] !== afterHashes[index])
			.map((filePath) => path.relative(projectRoot, filePath).replaceAll("\\", "/"));
		afterCoverage = countVenueCoverage(await readJson(inputPath), targetVenueCodes);
	}

	const audit = buildAudit({ targetDate, inputPath, detection, dryRun: Boolean(rawOptions.dryRun), beforeCoverage, afterCoverage, changedDataFiles });
	const auditPath = path.resolve(projectRoot, rawOptions.auditPath ?? path.join(dataDirectory, "audit", `midnight-venue-update-${targetDate}.generated.json`));
	if (!rawOptions.dryRun) {
		let previousAudit = null;
		try {
			previousAudit = await readJson(auditPath);
		} catch (error) {
			if (error?.code !== "ENOENT") throw error;
		}
		// Keep the last persisted audit if an unchanged run produces identical evidence.
		const withoutTimestamp = ({ generatedAt: _ignored, ...rest }) => rest;
		const preserveNoopAudit = changedDataFiles.length === 0 && previousAudit && JSON.stringify(withoutTimestamp(previousAudit)) === JSON.stringify(withoutTimestamp(audit));
		if (preserveNoopAudit) {
			console.log(`[boat-midnight] unchanged audit evidence; preserved existing audit: ${auditPath}`);
		} else {
			await mkdir(path.dirname(auditPath), { recursive: true });
			await writeFile(auditPath, `${JSON.stringify(audit, null, 2)}\n`, "utf8");
			console.log(`[boat-midnight] audit: ${auditPath}`);
		}
	}
	console.log(JSON.stringify(audit, null, 2));
	const status = { updated: "UPDATED", unchanged: "UNCHANGED", "no-midnight-venues": "NO_MIDNIGHT_VENUES", "dry-run": "DRY_RUN" }[audit.result.status];
	await reportActionsStatus({ status, targetDate, sourceDate: sourceFeed.date, reason: audit.result.message, updatedDataFiles: changedDataFiles }, rawOptions);
	return audit;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
	main().catch((error) => {
		console.error("failed to update midnight boat venues");
		console.error(error);
		process.exitCode = 1;
	});
}
