import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { load } from "cheerio";
import { getJstTimestamp } from "./boatRaceDate.mjs";

export const CACHE_FILENAME = "racer-registration-periods.generated.json";
const text = value => String(value ?? "").normalize("NFKC").replace(/\s+/gu, "").trim();
export const normalizeRegistrationNo = value => /^\d{4}$/u.test(text(value)) ? text(value) : "";
export const normalizeRegistrationPeriod = value => {
  const m = text(value).match(/^(?:第)?([1-9]\d{0,2})(?:期)?$/u);
  return m ? m[1] + "期" : "";
};
export const profileUrl = no => "https://www.boatrace.jp/owpc/pc/data/racersearch/profile?toban=" + no;

export function parseOfficialRegistrationPeriod(html, expectedNo) {
  const no = normalizeRegistrationNo(expectedNo);
  if (!no || !html) return null;
  const $ = load(html);
  const values = label => {
    const found = new Set();
    $("dt,th,td").each((_, node) => {
      if (text($(node).text()) !== label) return;
      const sibling = $(node).next("dd,td,th");
      if (sibling.length) found.add(text(sibling.text()));
    });
    if (!found.size) {
      $("div,span,p").each((_,node) => {
        if ($(node).children().length || text($(node).text()) !== label) return;
        const next = $(node).next();
        if (next.length) found.add(text(next.text()));
      });
    }
    return [...found].filter(Boolean);
  };
  const numbers = [...new Set(values("登録番号").map(normalizeRegistrationNo).filter(Boolean))];
  const periods = [...new Set(values("登録期").map(normalizeRegistrationPeriod).filter(Boolean))];
  if (numbers.length !== 1 || numbers[0] !== no || periods.length !== 1) return null;
  return { registrationNo:no, registrationPeriod:periods[0] };
}
function validEntry(entry, no) {
  return !!entry && entry.registrationNo === no && normalizeRegistrationNo(no) === no
    && normalizeRegistrationPeriod(entry.registrationPeriod) === entry.registrationPeriod
    && entry.sourceUrl === profileUrl(no) && Number.isFinite(Date.parse(entry.acquiredAt ?? ""));
}
export async function enrichBoatRacerRegistrationPeriods(feed, {
  outputDirectory, fetchHtml, now = () => getJstTimestamp(), concurrency = 6, budgetMs = 150000,
} = {}) {
  const cachePath = path.join(outputDirectory, CACHE_FILENAME);
  let raw;
  try { raw = JSON.parse(await readFile(cachePath,"utf8")); }
  catch (error) { if (error?.code !== "ENOENT") console.warn("[registration-period] cache unreadable:",error.message); }
  const entries = Object.create(null);
  for (const [no, entry] of Object.entries(raw?.entries ?? {})) {
    if (validEntry(entry,no)) entries[no] = entry;
  }
  const racers = (feed?.venues ?? []).flatMap(v => (v.races ?? []).flatMap(r => r.racers ?? []));
  const nos = [...new Set(racers.map(r => normalizeRegistrationNo(r.registrationNo)).filter(Boolean))];
  for (const r of racers) {
    const no = normalizeRegistrationNo(r.registrationNo);
    const candidate = { registrationNo:no, registrationPeriod:r.registrationPeriod, sourceUrl:r.registrationPeriodSourceUrl, acquiredAt:r.registrationPeriodAcquiredAt };
    if (validEntry(candidate,no) && !entries[no]) entries[no] = candidate;
  }
  const missing = nos.filter(no => !entries[no]);
  const stopAt = Date.now() + budgetMs;
  let cursor = 0, fetched = 0;
  if (typeof fetchHtml === "function") await Promise.all(Array.from({length:Math.min(concurrency,missing.length)},async () => {
    while (cursor < missing.length && Date.now() < stopAt) {
      const no = missing[cursor++];
      try {
        const parsed = parseOfficialRegistrationPeriod(await fetchHtml(profileUrl(no)),no);
        if (!parsed) continue;
        const entry = {...parsed,sourceUrl:profileUrl(no),acquiredAt:now()};
        if (validEntry(entry,no)) { entries[no] = entry; fetched++; }
      } catch (error) { console.warn("[registration-period] profile unavailable",no,error.message); }
    }
  }));
  for (const r of racers) {
    const entry = entries[normalizeRegistrationNo(r.registrationNo)];
    if (!entry) continue;
    r.registrationPeriod = entry.registrationPeriod;
    r.registrationPeriodSource = "official:boatrace-racer-profile";
    r.registrationPeriodSourceUrl = entry.sourceUrl;
    r.registrationPeriodAcquiredAt = entry.acquiredAt;
  }
  const resolved = nos.filter(no=>entries[no]).length;
  const ordered = Object.fromEntries(Object.entries(entries).sort(([a],[b])=>a.localeCompare(b)));
  if (JSON.stringify(raw?.entries ?? {}) !== JSON.stringify(ordered) || raw?.version !== 1) {
    await mkdir(outputDirectory,{recursive:true});
    const tmp = cachePath + ".tmp";
    await writeFile(tmp, JSON.stringify({version:1,entries:ordered},null,2)+"\n","utf8");
    await rename(tmp,cachePath);
  }
  const covered = racers.filter(r=>entries[normalizeRegistrationNo(r.registrationNo)]).length;
  console.log("[registration-period] verified unique="+resolved+"/"+nos.length+"; fetched="+fetched+"; race rows="+covered+"/"+racers.length+"; remaining="+(nos.length-resolved));
  if (resolved < nos.length) console.warn("::warning::[registration-period] unresolved official profiles; retry on next normal update; no guessed values");
  return {unique:nos.length,resolved,fetched,covered,total:racers.length};
}
