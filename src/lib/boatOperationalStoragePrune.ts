import {
	BOAT_JOHNSON_PREDICTION_STORAGE_KEY,
	loadBoatJohnsonPredictionRecords,
	type SaveBoatJohnsonPredictionRecordsResult,
} from "./boatJohnsonPredictionStorage";
import { getBoatOperationDate, shiftBoatOperationDate } from "./boatOperationDate";
import {
	BOAT_PRACTICE_RESULT_STORAGE_KEY,
	loadBoatPracticeResultRecords,
	type SaveBoatPracticeResultRecordsResult,
} from "./boatPracticeResultStorage";
import {
	BOAT_PREDICTION_STORAGE_KEY,
	loadBoatPredictionRecords,
	type SaveBoatPredictionRecordsResult,
} from "./boatPredictionStorage";

export const BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY = "kurari-boat-data-labo-last-pruned-operational-date";

export type PruneBoatOperationalLocalStorageParams = {
	activeDate?: string;
	previousDate?: string;
	archiveVerifiedDates?: string[];
};

export type PruneBoatOperationalLocalStorageResult = {
	activeDate: string;
	keepDates: string[];
	prediction: SaveBoatPredictionRecordsResult;
	practice: SaveBoatPracticeResultRecordsResult;
	johnson: SaveBoatJohnsonPredictionRecordsResult;
	removed: {
		prediction: number;
		practice: number;
		johnson: number;
	};
	warnings: string[];
};

export type BoatOperationalStoragePruneOnceResult =
	| ({ skipped: true; reason: "storage-unavailable" | "already-pruned" | "in-flight"; activeDate: string; previousDate: string })
	| ({ skipped: false; activeDate: string; previousDate: string; result: PruneBoatOperationalLocalStorageResult });

let pruneInFlight: Promise<BoatOperationalStoragePruneOnceResult> | null = null;

const canUseStorage = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

const readRecordDate = (record: { date?: string }): string => typeof record?.date === "string" ? record.date : "";
const isCalendarDate = (date: string): boolean => {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
	const parsed = new Date(date + "T00:00:00Z");
	return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

export function pruneBoatRecordMapByOperationalDate<T extends { date?: string }>(
	records: Record<string, T>,
	params: {
		activeDate: string;
		previousDate: string;
		archiveVerifiedDates?: string[];
		label: string;
		warnings?: string[];
	},
): { records: Record<string, T>; removedCount: number; warnings: string[] } {
	const warnings = params.warnings ?? [];
	// User-authorized day rollover: expire valid prior dates only, including missed cutovers.
	// Future and malformed dates cannot be identified as prior-day data: retain them.
	const nextRecords = Object.fromEntries(Object.entries(records).filter(([, record]) => {
		const date = readRecordDate(record);
		if (!isCalendarDate(date) || date > params.activeDate) {
			warnings.push(`HOLD: ${params.label} has unknown or future date; retained`);
			return true;
		}
		return !isCalendarDate(params.activeDate) || date >= params.activeDate;
	}));

	return {
		records: nextRecords,
		removedCount: Object.keys(records).length - Object.keys(nextRecords).length,
		warnings,
	};
}

export function pruneBoatOperationalLocalStorage(
	params: PruneBoatOperationalLocalStorageParams = {},
): PruneBoatOperationalLocalStorageResult {
	const activeDate = String(params.activeDate || getBoatOperationDate()).trim();
	const previousDate = String(params.previousDate || (activeDate ? shiftBoatOperationDate(activeDate, -1) : "")).trim();

	const keepDates = new Set([activeDate].filter(Boolean));
	const warnings: string[] = [];
	type RawMap = Record<string, { date?: string }>;
	// Work on raw JSON rather than loaders: today's rows retain all fields, even unknown
	// metadata, and S7 normal-save deletion guards cannot be bypassed by callers.
	function clean<T>(key: string, label: string, load: () => T) {
		let removed = 0;
		let ok = true;
		try {
			if (canUseStorage()) {
				const raw = window.localStorage.getItem(key);
				if (raw !== null) {
					const parsed: unknown = JSON.parse(raw);
					if (!isCalendarDate(activeDate) || !parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
						Object.values(parsed).some(row => !row || typeof row !== "object" || Array.isArray(row))) {
						throw Error("invalid raw map or date");
					}
					const next = pruneBoatRecordMapByOperationalDate(parsed as RawMap, { activeDate, previousDate, label, warnings });
					for (const row of Object.values(next.records)) if (isCalendarDate(readRecordDate(row))) keepDates.add(readRecordDate(row));
					if (next.removedCount > 0) {
						if (window.localStorage.getItem(key) !== raw) throw Error("source changed");
						window.localStorage.setItem(key, JSON.stringify(next.records));
						removed = next.removedCount;
					}
				}
			}
		} catch {
			ok = false;
			warnings.push("HOLD: " + label + " unreadable or write failed; original retained");
		}
		return { result: { ok, records: load() }, removed };
	}
	const prediction = clean(BOAT_PREDICTION_STORAGE_KEY, "prediction", loadBoatPredictionRecords);
	const practice = clean(BOAT_PRACTICE_RESULT_STORAGE_KEY, "practice", loadBoatPracticeResultRecords);
	const johnson = clean(BOAT_JOHNSON_PREDICTION_STORAGE_KEY, "johnson", loadBoatJohnsonPredictionRecords);
	const result = {
		activeDate, keepDates: Array.from(keepDates),
		prediction: prediction.result, practice: practice.result, johnson: johnson.result,
		removed: { prediction: prediction.removed, practice: practice.removed, johnson: johnson.removed },
		warnings,
	};

	for (const warning of warnings) {
		console.warn(`[boat-operational-prune] ${warning}`);
	}

	return result;
}

export function shouldRunBoatOperationalPrune(activeDate = getBoatOperationDate()): boolean {
	if (!canUseStorage()) {
		return false;
	}

	return window.localStorage.getItem(BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY) !== activeDate;
}

export function markBoatOperationalPruneCompleted(activeDate = getBoatOperationDate()): void {
	if (!canUseStorage()) {
		return;
	}

	window.localStorage.setItem(BOAT_OPERATIONAL_STORAGE_PRUNE_MARKER_KEY, activeDate);
}

export function pruneBoatOperationalStorageOnce(params: {
	now?: Date;
	activeDate?: string;
	previousDate?: string;
	archiveVerifiedDates?: string[];
	reason?: string;
} = {}): Promise<BoatOperationalStoragePruneOnceResult> {
	const activeDate = String(params.activeDate || getBoatOperationDate(params.now)).trim();
	const previousDate = String(params.previousDate || shiftBoatOperationDate(activeDate, -1)).trim();

	if (!canUseStorage()) {
		return Promise.resolve({ skipped: true, reason: "storage-unavailable", activeDate, previousDate });
	}

	if (!shouldRunBoatOperationalPrune(activeDate)) {
		return Promise.resolve({ skipped: true, reason: "already-pruned", activeDate, previousDate });
	}

	if (pruneInFlight) {
		return Promise.resolve({ skipped: true, reason: "in-flight", activeDate, previousDate });
	}

	pruneInFlight = Promise.resolve().then(() => {
		const result = pruneBoatOperationalLocalStorage({ activeDate, previousDate, archiveVerifiedDates: params.archiveVerifiedDates });
		const ok = result.prediction.ok && result.practice.ok && result.johnson.ok;

		if (ok) {
			markBoatOperationalPruneCompleted(activeDate);
			console.info(
				`[boat-operational-prune] completed activeDate=${activeDate} previousDate=${previousDate} reason=${params.reason ?? "unknown"} removed=${JSON.stringify(result.removed)}`,
			);
		} else {
			console.warn(`[boat-operational-prune] HOLD: skipped marker update; failed storage retained activeDate=${activeDate}`);
		}

		return { skipped: false as const, activeDate, previousDate, result };
	}).catch((error) => {
		console.warn("[boat-operational-prune] failed", error);
		throw error;
	}).finally(() => {
		pruneInFlight = null;
	});

	return pruneInFlight;
}
