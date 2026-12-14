import type { BoatRaceItem, BoatTodayVenueItem } from "./boatraceTypes";
import { withBasePath } from "./assetPath";
import { getBoatOperationDate } from "./boatOperationDate";
import { restoreVenueExtrasFeed } from "./boatVenueExtrasCodec.mjs";

export type BoatVenueExtraRace = {
	raceNo?: number | string;
	[key: string]: unknown;
};

export type BoatVenueExtraVenue = {
	venueCode?: string;
	venueName?: string;
	venue?: string;
	name?: string;
	races?: BoatVenueExtraRace[];
	[key: string]: unknown;
};

export type BoatVenueExtrasFeed = {
	version?: number;
	generatedAt?: string;
	date?: string;
	source?: string;
	venues?: BoatVenueExtraVenue[];
};

export const BOAT_VENUE_EXTRAS_URL = withBasePath("data/boatrace/venue-extras.generated.json");

export type BoatVenueExtrasFeedLoadOptions = {
	activeDate?: string;
	now?: Date;
};

const buildNoCacheFeedUrl = (url: string): string => {
	const separator = url.includes("?") ? "&" : "?";
	return `${url}${separator}ts=${Date.now()}`;
};

const toRecordArray = <T,>(value: unknown): T[] => {
	if (Array.isArray(value)) {
		return value as T[];
	}

	if (value && typeof value === "object") {
		return Object.values(value as Record<string, T>);
	}

	return [];
};

const readString = (value: unknown): string => {
	if (typeof value !== "string") {
		return "";
	}

	return value.trim();
};

const normalizeVenueName = (value: unknown): string =>
	readString(value)
		.normalize("NFKC")
		.replace(/\s+/g, "");

const readVenueDisplayName = (venue: BoatVenueExtraVenue | null | undefined): string =>
	readString(venue?.venueName) || readString(venue?.venue) || readString(venue?.name);

export function isBoatVenueExtrasFeedForActiveDate(
	feed: BoatVenueExtrasFeed | null | undefined,
	activeDate = getBoatOperationDate(),
): feed is BoatVenueExtrasFeed {
	return Boolean(feed && readString(feed.date) === activeDate);
}

let extrasInFlight: Promise<BoatVenueExtrasFeed | null> | null = null;
async function fetchRawExtras(): Promise<BoatVenueExtrasFeed | null> {
	try {
		const response = await fetch(buildNoCacheFeedUrl(BOAT_VENUE_EXTRAS_URL), { cache: "no-store" });
		if (!response.ok) return null;
		const payload = restoreVenueExtrasFeed(await response.json()) as BoatVenueExtrasFeed;
		return payload && Array.isArray(payload.venues) ? payload : null;
	} catch { return null; }
}
export async function loadBoatVenueExtrasFeed(options: BoatVenueExtrasFeedLoadOptions = {}): Promise<BoatVenueExtrasFeed | null> {
	if (!extrasInFlight) extrasInFlight = fetchRawExtras().finally(() => { extrasInFlight = null; });
	const payload = await extrasInFlight;
	const activeDate = String(options.activeDate || getBoatOperationDate(options.now)).trim();
	return isBoatVenueExtrasFeedForActiveDate(payload, activeDate) ? payload : null;
}

export function findSelectedVenueExtra(
	venueExtrasFeed: BoatVenueExtrasFeed | null,
	selectedVenue: BoatTodayVenueItem | undefined,
): BoatVenueExtraVenue | null {
	if (!venueExtrasFeed || !selectedVenue) {
		return null;
	}

	const venues = toRecordArray<BoatVenueExtraVenue>(venueExtrasFeed.venues);
	if (venues.length === 0) {
		return null;
	}

	const selectedVenueCode = readString(selectedVenue.venueCode);
	if (selectedVenueCode) {
		const matchedByCode = venues.find((venue) => readString(venue.venueCode) === selectedVenueCode);
		if (matchedByCode) {
			return matchedByCode;
		}
	}

	const selectedVenueName = normalizeVenueName(selectedVenue.venueName);
	if (!selectedVenueName) {
		return null;
	}

	return venues.find((venue) => normalizeVenueName(readVenueDisplayName(venue)) === selectedVenueName) ?? null;
}

export function findSelectedRaceExtra(
	selectedVenueExtra: BoatVenueExtraVenue | null,
	selectedRace: BoatRaceItem | undefined,
): BoatVenueExtraRace | null {
	if (!selectedVenueExtra || !selectedRace) {
		return null;
	}

	const normalizeRaceNo = (value: unknown): number | null => {
		if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12) {
			return value;
		}

		const match = String(value ?? "").trim().match(/^0*([1-9]|1[0-2])\s*(?:R)?$/iu);
		return match ? Number(match[1]) : null;
	};
	const raceNo = normalizeRaceNo(selectedRace.raceNo);
	if (raceNo === null) {
		return null;
	}

	return toRecordArray<BoatVenueExtraRace>(selectedVenueExtra.races).find((race) => normalizeRaceNo(race.raceNo) === raceNo) ?? null;
}
