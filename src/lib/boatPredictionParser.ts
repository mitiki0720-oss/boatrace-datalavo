import {
	normalizeBoatBetCombination,
	normalizeBoatBetText,
	normalizeBoatBetType,
	parseBoatBets,
	type BoatBetType,
	type ParsedBoatBet,
	type ParsedBoatBetSummary,
} from "./boatBetParser";
import type { BoatPredictionTicket } from "./boatraceTypes";

const normalizeIndex = (value: string | undefined, fallbackIndex: number) =>
	String(value || fallbackIndex + 1).padStart(2, "0");

const betTypeLabels: Record<BoatBetType, BoatPredictionTicket["betType"]> = {
	trifecta: "3連単",
	exacta: "2連単",
	trio: "3連複",
	quinella: "2連複",
	wide: "拡連複",
};

const normalizeGroup = (value?: string): BoatPredictionTicket["group"] => {
	const text = normalizeBoatBetText(value ?? "");

	if (/厚め/.test(text)) return "厚め";
	if (/本線/.test(text)) return "本線";
	if (/中穴/.test(text)) return "中穴";
	if (/大穴/.test(text)) return "大穴";
	if (/穴/.test(text)) return "穴狙い";

	return "その他";
};

export function normalizeBoatCombination(value: string): string {
	return normalizeBoatBetCombination(value);
}

export function predictionTicketFromParsedBet(bet: ParsedBoatBet, index: number): BoatPredictionTicket {
	return {
		index: normalizeIndex(bet.index, index),
		betType: betTypeLabels[bet.type] ?? bet.label,
		combination: bet.normalized,
		group: normalizeGroup(bet.label),
		note: bet.sourceLine,
	};
}

export function parseBoatPredictionTickets(predictionText: string): BoatPredictionTicket[] {
	return parseBoatBets(predictionText).bets.map(predictionTicketFromParsedBet);
}

// Resolve only explicitly documented legacy groups on a one-to-one, complete ticket match.
// Accept the fixed row label or an unambiguous legacy section heading, never a ticket-position guess.
const explicitGroup = (value?: string): "厚め" | "本線" | "中穴" | "大穴" | "穴狙い" | "穴" | undefined => {
	const text = normalizeBoatBetText(value ?? "").trim();
	const match = text.match(/^(厚め|本線|中穴|大穴|穴狙い|穴)$/)
		?? text.match(/^3連単\s*\(\s*(厚め|本線|中穴|大穴|穴狙い|穴)\s*(?:\d+\s*点)?\s*\)$/);
	return match?.[1] as "厚め" | "本線" | "中穴" | "大穴" | "穴狙い" | "穴" | undefined;
};
const legacyHole = (value?: string) => {
	const group = explicitGroup(value);
	return group === "穴狙い" || group === "穴";
};
const ticketKey = (index: string | undefined, type: BoatBetType | null, combination: string): string | null => {
	const n = normalizeBoatBetText(index ?? "").trim();
	const c = normalizeBoatBetCombination(combination);
	if (!/^\d{1,2}$/.test(n) || Number(n) < 1 || !type || !c) return null;
	return JSON.stringify([n.padStart(2, "0"), type, c]);
};
const parsedKey = (bet: ParsedBoatBet) => ticketKey(bet.index, bet.type, bet.normalized);
const storedKey = (ticket: BoatPredictionTicket) => ticketKey(ticket.index, normalizeBoatBetType(ticket.betType), ticket.combination);

function resolveLegacyGroups<T>(
	stored: T[], source: ParsedBoatBetSummary, keyOf: (item: T) => string | null,
	groupOf: (item: T) => string | undefined, replaceGroup: (item: T, group: "中穴" | "大穴") => T,
): T[] {
	if (source.parseStatus !== "ready" || source.bets.length !== stored.length || !stored.length ||
		source.invalidRows?.length || source.duplicateRows?.length) return stored;
	const sourceKeys = source.bets.map(parsedKey);
	const storedKeys = stored.map(keyOf);
	if (sourceKeys.some(key => !key) || storedKeys.some(key => !key) ||
		new Set(sourceKeys).size !== stored.length || new Set(storedKeys).size !== stored.length ||
		storedKeys.some(key => !sourceKeys.includes(key))) return stored;
	const sourceByKey = new Map(source.bets.map((bet, i) => [sourceKeys[i], explicitGroup(bet.label)] as const));
	let changed = false;
	const resolved = stored.map((item, i) => {
		const group = sourceByKey.get(storedKeys[i]);
		if (!legacyHole(groupOf(item)) || (group !== "中穴" && group !== "大穴")) return item;
		changed = true;
		return replaceGroup(item, group);
	});
	return changed ? resolved : stored;
}

export function resolveLegacyPredictionTicketGroups(tickets: BoatPredictionTicket[], source: ParsedBoatBetSummary): BoatPredictionTicket[] {
	return resolveLegacyGroups(tickets, source, storedKey, ticket => ticket.group, (ticket, group) => ({ ...ticket, group }));
}

export function resolveLegacyPredictionBetGroups(bets: ParsedBoatBet[], source: ParsedBoatBetSummary): ParsedBoatBet[] {
	return resolveLegacyGroups(bets, source, parsedKey, bet => bet.label, (bet, label) => ({ ...bet, label }));
}

export function countBoatPredictionTicketsByType(tickets: BoatPredictionTicket[]): {
	total: number;
	trifecta: number;
	exacta: number;
	other: number;
} {
	const trifecta = tickets.filter((ticket) => /3連単/.test(normalizeBoatBetText(ticket.betType))).length;
	const exacta = tickets.filter((ticket) => /2連単/.test(normalizeBoatBetText(ticket.betType))).length;
	const other = tickets.length - trifecta - exacta;

	return {
		total: tickets.length,
		trifecta,
		exacta,
		other,
	};
}
