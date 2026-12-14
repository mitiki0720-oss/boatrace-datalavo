const JST_TIME_ZONE = "Asia/Tokyo";
export const BOAT_ACTIVE_DAY_ROLLOVER_HOUR = 2;
export const BOAT_ARCHIVE_MAINTENANCE_HOUR = 6;
export const BOAT_OPERATIONAL_DAY_ROLLOVER_HOUR = BOAT_ACTIVE_DAY_ROLLOVER_HOUR;

export function formatBoatOperationDate(date: Date): string {
	return new Intl.DateTimeFormat("sv-SE", {
		timeZone: JST_TIME_ZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(date);
}

export function getBoatOperationDate(baseDate = new Date()): string {
	return formatBoatOperationDate(new Date(baseDate.getTime() - BOAT_OPERATIONAL_DAY_ROLLOVER_HOUR * 3600000));
}

export function shiftBoatOperationDate(dateText: string, days: number): string {
	const date = new Date(`${dateText}T00:00:00+09:00`);
	date.setTime(date.getTime() + days * 86400000);
	return formatBoatOperationDate(date);
}

export function resolveActiveBoatOperationDate(feedDate?: string | null): string {
	return String(feedDate || "").trim() || getBoatOperationDate();
}

export function getPreviousBoatOperationDate(baseDate = new Date()): string {
	return shiftBoatOperationDate(getBoatOperationDate(baseDate), -1);
}

export function getNextBoatOperationCutover(baseDate = new Date()): number {
	const next = shiftBoatOperationDate(getBoatOperationDate(baseDate), 1);
	return Date.parse(next + "T" + String(BOAT_ACTIVE_DAY_ROLLOVER_HOUR).padStart(2, "0") + ":00:00+09:00");
}
