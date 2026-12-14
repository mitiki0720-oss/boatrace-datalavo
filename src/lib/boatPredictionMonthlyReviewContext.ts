// Compatibility only: preserve old saved metadata without loading or computing analysis.
import type { BoatPredictionMonthlyReviewSnapshot } from "./boatraceTypes";

const isMonth = (value: string): boolean => /^\d{4}-\d{2}$/u.test(value);

export function normalizeBoatPredictionMonthlyReviewSnapshot(
	value: BoatPredictionMonthlyReviewSnapshot | undefined,
): BoatPredictionMonthlyReviewSnapshot | undefined {
	if (!value || (value.referenceStatus !== "COMPLETE" && value.referenceStatus !== "UNAVAILABLE")) return undefined;
	return {
		...value,
		referenceMonth: value.referenceMonth && isMonth(value.referenceMonth) ? value.referenceMonth : null,
	};
}

export function preserveBoatPredictionMonthlyReviewSnapshot(
	existing: BoatPredictionMonthlyReviewSnapshot | undefined,
	current: BoatPredictionMonthlyReviewSnapshot,
): BoatPredictionMonthlyReviewSnapshot {
	return normalizeBoatPredictionMonthlyReviewSnapshot(existing) ?? current;
}

