// Opt-in delta policy. Existing initial/active/results/final paths are unchanged.
const RACES = Array.from({ length: 12 }, (_, i) => i + 1);
const code = value => String(value ?? "").padStart(2, "0");
const present = v => v !== null && v !== undefined && String(v).trim() !== "";
const known = v => present(v) && !/^(?:[-－—ー]+|未取得|未公開|確認中|未設定|不明|N\/A)$/iu.test(String(v).trim());
const validST = v => /^[FL]?(?:0)?\.\d{2}$/u.test(String(v ?? "").normalize("NFKC").trim().toUpperCase());
const frame = r => Number(r?.frameNo ?? r?.frame);
const course = r => Number(r?.course ?? r?.entryCourse);
const rowST = r => r?.startTiming ?? r?.stDisplay;
const validFrame = n => Number.isInteger(n) && n >= 1 && n <= 6;
const timeValue = r => Number(r?.exhibitionTime ?? r?.displayTime ?? r?.time);
const closedStatus = r => ["cancelled","canceled","no-race","invalid"].includes(String(r?.result?.status)) &&
  String(r?.result?.source ?? "").startsWith("official:") && /中止|不成立|全額返還/u.test(String(r?.result?.notes ?? r?.result?.remarks ?? ""));
const officialCancellation = v => ["cancelled","postponed"].includes(v?.eventStatus);

export function deadlineEpoch(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(String(time ?? ""))) return NaN;
  const t = Date.parse(date + "T" + time + ":00+09:00");
  return Number.isFinite(t) && new Date(t + 9*3600000).toISOString().slice(0,10) === date ? t : NaN;
}
export function validRacers(rows) {
  return Array.isArray(rows) && rows.length === 6 &&
    new Set(rows.map(frame)).size === 6 && rows.every(r => validFrame(frame(r)) &&
      /^\d{4}$/u.test(String(r.registrationNo ?? "")) && present(r.name ?? r.playerName) &&
      !/^枠\d+$/u.test(String(r.name ?? r.playerName)));
}
export function planBoatDelta(venue, { date, now, isComplete = () => false, targetRaceNumbers = [] } = {}) {
  const clock = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(clock) || new Date(clock + 9*3600000).toISOString().slice(0,10) !== date)
    throw new Error("DELTA_HOLD: invalid clock or JST date mismatch");
  if (!/^(0[1-9]|1\d|2[0-4])$/u.test(code(venue?.venueCode)) || venue?.date !== date)
    throw new Error("DELTA_HOLD: invalid venue identity");
  const races = new Map((venue.races ?? []).map(r => [Number(r.raceNo), r]));
  const plan = { cards: [], before: [], odds: [], results: [], completed: [], cancelled: [], unknown: [] };
  for (const n of RACES) {
    if (targetRaceNumbers.length && !targetRaceNumbers.includes(n)) continue;
    const r = races.get(n);
    if (r && closedStatus(r)) { plan.cancelled.push(n); continue; }
    if (r && isComplete(r)) { plan.completed.push(n); continue; }
    const end = deadlineEpoch(date, r?.deadlineTime);
    if (!Number.isFinite(end)) {
      plan.unknown.push(n);
      if (!officialCancellation(venue)) plan.cards.push(n);
      continue; // Do not invent a cutoff or fetch result for unknown deadlines.
    }
    const remaining = (end - clock) / 60000;
    if (remaining <= 0) { plan.results.push(n); continue; }
    if (officialCancellation(venue)) { plan.cancelled.push(n); continue; }
    if (remaining <= 60 || !validRacers(r?.racers)) plan.cards.push(n);
    if (remaining <= 30) plan.before.push(n);
    if (remaining <= 30) plan.odds.push(n);
  }
  const cutoff = n => deadlineEpoch(date, races.get(n)?.deadlineTime);
  for (const field of ["before","odds","results"]) plan[field].sort((a,b) => cutoff(a)-cutoff(b) || a-b);
  // Missing cards first; nearest known cutoff next.
  plan.cards.sort((a,b) => (Number.isFinite(cutoff(a)) ? cutoff(a) : -Infinity) -
    (Number.isFinite(cutoff(b)) ? cutoff(b) : -Infinity) || a-b);
  return plan;
}
export function mergeDeltaRacers(previous, current) {
  if (!validRacers(current)) return previous;
  return current.map(r => {
    const old = (previous ?? []).find(p => frame(p) === frame(r) && String(p.registrationNo) === String(r.registrationNo));
    // Do not transfer profile/period data across racer substitutions.
    return { ...(old ?? {}), ...Object.fromEntries(Object.entries(r).filter(([,v]) => known(v))) };
  });
}
function hasExhibition(rows) {
  return (rows ?? []).some(r => timeValue(r) > 0 || validST(rowST(r)) || present(r.tilt) || present(r.weight) || present(r.partsExchange));
}
function hasStart(rows) { return (rows ?? []).some(r => validST(rowST(r)) || validFrame(course(r))); }
function uniqueRows(rows) {
  return Array.isArray(rows) && rows.length <= 6 && rows.every(r => validFrame(frame(r))) &&
    new Set(rows.map(frame)).size === rows.length;
}
export function canReplaceDeltaBefore(old, next) {
  if (!uniqueRows(next?.exhibitions) || !uniqueRows(next?.startExhibition)) return false;
  if (!hasExhibition(next.exhibitions) && !hasStart(next.startExhibition)) return false;
  // Treat ST/entry as one snapshot, never fill missing rows from another observation.
  const validStarts = next.startExhibition.filter(r => validST(rowST(r)) && validFrame(course(r)));
  if (new Set(validStarts.map(course)).size !== validStarts.length) return false;
  for (const r of next.exhibitions) {
    const st = next.startExhibition.find(s => frame(s) === frame(r));
    if (validST(rowST(r)) && (!st || rowST(st) !== rowST(r) || course(st) !== course(r))) return false;
  }
  for (const r of old?.startExhibition ?? []) {
    const n = next.startExhibition.find(s => frame(s) === frame(r));
    if (validST(rowST(r)) && !validST(rowST(n))) return false;
    if (validFrame(course(r)) && !validFrame(course(n))) return false;
  }
  for (const r of old?.exhibitions ?? []) {
    const n = next.exhibitions.find(s => frame(s) === frame(r));
    if (timeValue(r) > 0 && !(timeValue(n) > 0)) return false;
    if (validST(rowST(r)) && !validST(rowST(n))) return false;
    if (validFrame(course(r)) && !validFrame(course(n))) return false;
    for (const k of ["tilt","weight","partsExchange"]) if (known(r[k]) && !known(n?.[k])) return false;
  }
  const oldAt = Date.parse(old?.exhibitionCoverage?.updatedAt ?? "");
  const newAt = Date.parse(next?.fetchedAt ?? "");
  return Number.isFinite(newAt) && (!Number.isFinite(oldAt) || newAt >= oldAt);
}
const ODDS_FIELDS = ["trifectaAll","exactaAll","quinellaAll","trifectaTop","exactaTop","quinellaTop"];
export function canReplaceDeltaOdds(old, next, fetchedAt, end) {
  const at = Date.parse(fetchedAt), stamp = Date.parse(next?.updatedAt ?? "");
  const oldStamp = Date.parse(old?.updatedAt ?? "");
  if (!Number.isFinite(at) || at >= end || !Number.isFinite(stamp) || stamp > at || stamp >= end ||
      (Number.isFinite(oldStamp) && stamp < oldStamp)) return false;
  if (!next?.trifectaAll?.length) return false;
  for (const k of ODDS_FIELDS) {
    const rows = next[k] ?? [], prior = old?.[k] ?? [];
    if (!Array.isArray(rows) || rows.length < prior.length) return false;
    if (new Set(rows.map(r=>r.combination)).size !== rows.length) return false;
    // Top rankings may change. Full combination sets may not lose an existing ticket.
    if (k.endsWith("All") && prior.some(r => !rows.some(n => n.combination === r.combination))) return false;
  }
  return true;
}
export function isDeltaBeforeCutoff(date, time, fetchedAt) {
  const end = deadlineEpoch(date,time), at = Date.parse(fetchedAt);
  return Number.isFinite(end) && Number.isFinite(at) && at >= Date.parse(date+"T00:00:00+09:00") && at < end;
}

export function canReplaceDeltaWeather(old, next, date, n, deadline, now) {
  const fetched=Date.parse(next?.fetchedAt??""), previous=Date.parse(old?.fetchedAt??"");
  const observed=Date.parse(next?.observedAt??"");
  if(next?.weatherKind!=="race-beforeinfo"||next.weatherDate!==date||Number(next.requestedRaceNo)!==n||
    !isDeltaBeforeCutoff(date,deadline,next.fetchedAt)||fetched>now||
    (Number.isFinite(previous)&&fetched<previous)||
    (known(next.observedAt)&&(!Number.isFinite(observed)||observed>fetched||observed>=deadlineEpoch(date,deadline))))return false;
  const ref=Number(next.referenceRaceNo??0);
  if(!Number.isInteger(ref)||ref<0||ref>n||(!ref&&!Number.isFinite(observed)))return false;
  const fields=["weather","windDirection","windSpeed","waveHeight","temperature","waterTemperature"];
  if(!fields.some(k=>known(next[k])))return false;
  return fields.every(k=>!known(old?.[k])||known(next[k]));
}
