import {
	loadBoatJohnsonPredictionRecords,
	type BoatJohnsonPredictionRecordMap,
	type SaveBoatJohnsonPredictionRecordsResult,
} from "./boatJohnsonPredictionStorage";
import { getBoatOperationDate, shiftBoatOperationDate } from "./boatOperationDate";
import {
	loadBoatPracticeResultRecords,
	type BoatPracticeResultRecordMap,
	type SaveBoatPracticeResultRecordsResult,
} from "./boatPracticeResultStorage";
import {
	loadBoatPredictionRecords,
	type BoatPredictionRecordMap,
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

const readRecordDate = (record: { date?: string }): string => String(record.date ?? "").trim();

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
	// Date or archive-index status is not evidence of an exact original backup.
	const nextRecords = { ...records };
	if (Object.values(records).some(record => readRecordDate(record) !== params.activeDate)) {
		warnings.push(`HOLD: ${params.label} requires exact backup and explicit cleanup`);
	}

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
	if (canUseStorage()) {
		for (const suffix of ["prediction-records", "practice-results", "johnson-predictions"]) {
			try {
				const raw = window.localStorage.getItem("kurari-boat-data-labo-" + suffix);
				if (raw !== null) {
					const value: unknown = JSON.parse(raw);
					if (!value || typeof value !== "object" || Array.isArray(value) ||
						Object.values(value).some(record => !record || typeof record !== "object" || record.date !== activeDate)) {
						warnings.push("HOLD: raw " + suffix + " requires backup verification");
					}
				}
			} catch { warnings.push("HOLD: unreadable " + suffix); }
		}
	}
	const archiveVerifiedDates = params.archiveVerifiedDates ?? [];
	const predictionPrune = pruneBoatRecordMapByOperationalDate(loadBoatPredictionRecords(), {
		activeDate,
		previousDate,
		archiveVerifiedDates,
		label: "prediction",
		warnings,
	});
	const practicePrune = pruneBoatRecordMapByOperationalDate(loadBoatPracticeResultRecords(), {
		activeDate,
		previousDate,
		archiveVerifiedDates,
		label: "practice",
		warnings,
	});
	const johnsonPrune = pruneBoatRecordMapByOperationalDate(loadBoatJohnsonPredictionRecords(), {
		activeDate,
		previousDate,
		archiveVerifiedDates,
		label: "johnson",
		warnings,
	});
	const predictionRecords = predictionPrune.records as BoatPredictionRecordMap;
	const practiceRecords = practicePrune.records as BoatPracticeResultRecordMap;
	const johnsonRecords = johnsonPrune.records as BoatJohnsonPredictionRecordMap;

	for (const record of [...Object.values(predictionRecords), ...Object.values(practiceRecords), ...Object.values(johnsonRecords)]) {
		if (record.date) keepDates.add(record.date);
	}
	// Inspection only. Do not rewrite even a single original record on rollover.
	const result = {
		activeDate,
		keepDates: Array.from(keepDates),
		prediction: { ok: true, records: predictionRecords },
		practice: { ok: true, records: practiceRecords },
		johnson: { ok: true, records: johnsonRecords },
		removed: {
			prediction: predictionPrune.removedCount,
			practice: practicePrune.removedCount,
			johnson: johnsonPrune.removedCount,
		},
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
		const ok = result.prediction.ok && result.practice.ok && result.johnson.ok && result.warnings.length === 0;

		if (ok) {
			markBoatOperationalPruneCompleted(activeDate);
			console.info(
				`[boat-operational-prune] completed activeDate=${activeDate} previousDate=${previousDate} reason=${params.reason ?? "unknown"} removed=${JSON.stringify(result.removed)}`,
			);
		} else {
			console.warn(`[boat-operational-prune] HOLD: skipped marker update; original storage retained activeDate=${activeDate}`);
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
