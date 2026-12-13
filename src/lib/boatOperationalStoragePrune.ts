import { isBoatIdbActive } from "./boatIndexedDbEngine";
import {
	loadBoatJohnsonPredictionRecords,
	saveBoatJohnsonPredictionRecords,
	type BoatJohnsonPredictionRecordMap,
	type SaveBoatJohnsonPredictionRecordsResult,
} from "./boatJohnsonPredictionStorage";
import { getBoatOperationDate, shiftBoatOperationDate } from "./boatOperationDate";
import {
	loadBoatPracticeResultRecords,
	saveBoatPracticeResultRecords,
	type BoatPracticeResultRecordMap,
	type SaveBoatPracticeResultRecordsResult,
} from "./boatPracticeResultStorage";
import {
	loadBoatPredictionRecords,
	saveBoatPredictionRecords,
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
	| ({ skipped: true; reason: "storage-unavailable" | "already-pruned" | "in-flight" | "migration-hold"; activeDate: string; previousDate: string })
	| ({ skipped: false; activeDate: string; previousDate: string; result: PruneBoatOperationalLocalStorageResult });

let pruneInFlight: Promise<BoatOperationalStoragePruneOnceResult> | null = null;

const canUseStorage = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

const readRecordDate = (record: { date?: string }): string => String(record.date ?? "").trim();

const shouldKeepRecordDate = (params: {
	date: string;
	activeDate: string;
}): boolean => {
	return params.date === params.activeDate;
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
	const nextRecords = Object.entries(records).reduce<Record<string, T>>((acc, [key, record]) => {
		if (shouldKeepRecordDate({
			date: readRecordDate(record),
			activeDate: params.activeDate,
		})) {
			acc[key] = record;
		}

		return acc;
	}, {});

	return {
		records: nextRecords,
		removedCount: Object.keys(records).length - Object.keys(nextRecords).length,
		warnings,
	};
}

export async function pruneBoatOperationalLocalStorage(
	params: PruneBoatOperationalLocalStorageParams = {},
): Promise<PruneBoatOperationalLocalStorageResult> {
	const activeDate = String(params.activeDate || getBoatOperationDate()).trim();
	const previousDate = String(params.previousDate || (activeDate ? shiftBoatOperationDate(activeDate, -1) : "")).trim();
	const keepDates = [activeDate].filter(Boolean);
	const warnings: string[] = [];
	if(isBoatIdbActive())return {activeDate,keepDates,prediction:{ok:false,records:loadBoatPredictionRecords()},practice:{ok:false,records:loadBoatPracticeResultRecords()},johnson:{ok:false,records:loadBoatJohnsonPredictionRecords()},removed:{prediction:0,practice:0,johnson:0},warnings:["S2 migration HOLD: no automatic deletion"]};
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

	const result = {
		activeDate,
		keepDates,
		prediction: await saveBoatPredictionRecords(predictionRecords),
		practice: await saveBoatPracticeResultRecords(practiceRecords),
		johnson: await saveBoatJohnsonPredictionRecords(johnsonRecords),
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

	if (isBoatIdbActive()) return Promise.resolve({skipped:true,reason:"migration-hold",activeDate,previousDate});
	if (!shouldRunBoatOperationalPrune(activeDate)) {
		return Promise.resolve({ skipped: true, reason: "already-pruned", activeDate, previousDate });
	}

	if (pruneInFlight) {
		return Promise.resolve({ skipped: true, reason: "in-flight", activeDate, previousDate });
	}

	pruneInFlight = Promise.resolve().then(async () => {
		const result = await pruneBoatOperationalLocalStorage({ activeDate, previousDate, archiveVerifiedDates: params.archiveVerifiedDates });
		const ok = result.prediction.ok && result.practice.ok && result.johnson.ok;

		if (ok) {
			markBoatOperationalPruneCompleted(activeDate);
			console.info(
				`[boat-operational-prune] completed activeDate=${activeDate} previousDate=${previousDate} reason=${params.reason ?? "unknown"} removed=${JSON.stringify(result.removed)}`,
			);
		} else {
			console.warn(`[boat-operational-prune] skipped marker update after failed prune activeDate=${activeDate}`);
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
