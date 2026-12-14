import {
	loadBoatPredictionRecords,
	type SaveBoatPredictionRecordsResult,
} from "./boatPredictionStorage";
import {
	loadBoatPracticeResultRecords,
	isBoatPracticePayoutPending,
	type SaveBoatPracticeResultRecordsResult,
} from "./boatPracticeResultStorage";
import {
	loadBoatJohnsonPredictionRecords,
	type SaveBoatJohnsonPredictionRecordsResult,
} from "./boatJohnsonPredictionStorage";
import { getBoatReviewVenueSlug } from "./boatReviewSummaryBuilder";

export const BOAT_REVIEW_DRAFT_STORAGE_KEY = "kurari-boat-data-labo-review-summary-drafts";

export type BoatVenueStorageTarget = {
	date: string;
	venueSlug?: string;
	venueName?: string;
	venueCode?: string;
};

export type BoatVenueStorageCleanupScope = "summary-draft" | "race-records" | "all";

export type BoatVenueStorageCleanupInspection = {
	target: BoatVenueStorageTarget;
	counts: {
		summaryDrafts: number;
		predictions: number;
		practiceResults: number;
		johnsonPredictions: number;
		total: number;
	};
	hasMemo: boolean;
	hasPayoutPending: boolean;
	estimatedBytes: number;
};

export type BoatVenueStorageCleanupResult = BoatVenueStorageCleanupInspection & {
	scope: BoatVenueStorageCleanupScope;
	ok: boolean;
	removedCount: number;
	usageBytesBefore: number;
	usageBytesAfter: number;
};

type VenueRecord = {
	date?: string;
	venueCode?: string;
	venueName?: string;
};

const canUseStorage = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

const normalizeVenueValue = (value: unknown): string =>
	String(value ?? "").normalize("NFKC").replace(/\s+/g, "").toLocaleLowerCase();

const matchesBoatVenueStorageTarget = (record: VenueRecord, target: BoatVenueStorageTarget): boolean => {
	if (String(record.date ?? "") !== target.date) {
		return false;
	}

	const targetCode = normalizeVenueValue(target.venueCode);
	const targetName = normalizeVenueValue(target.venueName);
	const targetSlug = normalizeVenueValue(target.venueSlug);
	const recordCode = normalizeVenueValue(record.venueCode);
	const recordName = normalizeVenueValue(record.venueName);
	const recordSlug = normalizeVenueValue(getBoatReviewVenueSlug(record.venueName));

	return Boolean(
		(targetCode && recordCode && targetCode === recordCode) ||
		(targetName && recordName && targetName === recordName) ||
		(targetSlug && recordSlug && targetSlug === recordSlug),
	);
};

const readReviewDrafts = (): Record<string, string> => {
	if (!canUseStorage()) {
		return {};
	}

	try {
		const raw = window.localStorage.getItem(BOAT_REVIEW_DRAFT_STORAGE_KEY);
		if (!raw) {
			return {};
		}
		const parsed: unknown = JSON.parse(raw);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed)
			? parsed as Record<string, string>
			: {};
	} catch {
		return {};
	}
};

const getTargetDraftKeys = (drafts: Record<string, string>, target: BoatVenueStorageTarget): string[] => {
	const identifiers = [target.venueSlug, target.venueName, target.venueCode]
		.map(normalizeVenueValue)
		.filter(Boolean);

	return Object.keys(drafts).filter((key) => {
		const separatorIndex = key.indexOf(":");
		if (separatorIndex < 0 || key.slice(0, separatorIndex) !== target.date) {
			return false;
		}
		return identifiers.includes(normalizeVenueValue(key.slice(separatorIndex + 1)));
	});
};

const getJsonBytes = (value: unknown): number => new Blob([JSON.stringify(value)]).size;

export function getBoatLocalStorageUsageBytes(): number {
	if (!canUseStorage()) {
		return 0;
	}

	let bytes = 0;
	for (let index = 0; index < window.localStorage.length; index += 1) {
		const key = window.localStorage.key(index);
		if (!key) continue;
		bytes += new Blob([key, window.localStorage.getItem(key) ?? ""]).size;
	}
	return bytes;
}

export function inspectBoatVenueLocalStorage(
	target: BoatVenueStorageTarget,
): BoatVenueStorageCleanupInspection {
	const drafts = readReviewDrafts();
	const draftKeys = getTargetDraftKeys(drafts, target);
	const predictions = Object.values(loadBoatPredictionRecords()).filter((record) =>
		matchesBoatVenueStorageTarget(record, target));
	const practiceResults = Object.values(loadBoatPracticeResultRecords()).filter((record) =>
		matchesBoatVenueStorageTarget(record, target));
	const johnsonPredictions = Object.values(loadBoatJohnsonPredictionRecords()).filter((record) =>
		matchesBoatVenueStorageTarget(record, target));
	const counts = {
		summaryDrafts: draftKeys.length,
		predictions: predictions.length,
		practiceResults: practiceResults.length,
		johnsonPredictions: johnsonPredictions.length,
		total: draftKeys.length + predictions.length + practiceResults.length + johnsonPredictions.length,
	};

	return {
		target,
		counts,
		hasMemo: practiceResults.some((record) => Boolean(record.memo?.trim() || record.practiceMemo?.trim())) ||
			johnsonPredictions.some((record) => Boolean(record.mobileMemo?.trim())),
		hasPayoutPending: practiceResults.some(isBoatPracticePayoutPending),
		estimatedBytes:
			draftKeys.reduce((sum, key) => sum + getJsonBytes({ [key]: drafts[key] }), 0) +
			predictions.reduce((sum, record) => sum + getJsonBytes(record), 0) +
			practiceResults.reduce((sum, record) => sum + getJsonBytes(record), 0) +
			johnsonPredictions.reduce((sum, record) => sum + getJsonBytes(record), 0),
	};
}

export function cleanupBoatVenueLocalStorage(
	target: BoatVenueStorageTarget,
	scope: BoatVenueStorageCleanupScope,
): BoatVenueStorageCleanupResult {
	const inspection = inspectBoatVenueLocalStorage(target);
	const usageBytesBefore = getBoatLocalStorageUsageBytes();
	// Hold destructive bulk cleanup until a verified-backup cleanup flow is available.
	return { ...inspection, scope, ok: false, removedCount: 0, usageBytesBefore, usageBytesAfter: usageBytesBefore };
}

export type PruneBoatLocalRecordsByDateParams = {
	activeDate: string;
};

export type PruneBoatLocalRecordsByDateResult = {
	activeDate: string;
	keepDates: string[];
	prediction: SaveBoatPredictionRecordsResult;
	practice: SaveBoatPracticeResultRecordsResult;
	johnson: SaveBoatJohnsonPredictionRecordsResult;
};

export function pruneBoatLocalRecordsByDate(params: PruneBoatLocalRecordsByDateParams): PruneBoatLocalRecordsByDateResult {
	const activeDate = String(params.activeDate || "").trim();
	const prediction = loadBoatPredictionRecords();
	const practice = loadBoatPracticeResultRecords();
	const johnson = loadBoatJohnsonPredictionRecords();
	const keepDates = Array.from(new Set([activeDate, ...[...Object.values(prediction), ...Object.values(practice), ...Object.values(johnson)].map(r => r.date)].filter(Boolean)));
	return {
		activeDate, keepDates,
		prediction: { ok: false, records: prediction },
		practice: { ok: false, records: practice },
		johnson: { ok: false, records: johnson },
	};
}
