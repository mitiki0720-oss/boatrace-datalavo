// L-4-C: only audited, exactly equal, nonempty fields in the SAME race.
// Keep every original property name and restore independent JSON values.
// Raw generator and all repository-side consumers continue using the legacy format.
const VERSION_KEY = "__l4cCodec";
const REF_KEY = "$l4cRef";
const VERSION = 1;
const groupsByVenue = Object.freeze({
  "戸田": ["beforeInfo todaBeforeInfo", "todaSeriesResults sectionResults", "todaNationalRecent3 nationalRecent3", "todaLocalRecent3 localRecent3", "todaMotorRecent3 motorSummary", "todaFramePast10 frameLast10"],
  "浜名湖": ["beforeInfo hamanakoBeforeInfo", "motorSummary hamanakoMotorHistory", "hamanakoSeriesResults sectionResults", "hamanakoNationalRecent3 nationalRecent3", "hamanakoLocalRecent3 localRecent3", "hamanakoFramePast10 frameLast10", "hamanakoScoreRateGuide scoreRateGuide"],
  "常滑": ["motorSummary tokonameMotorData tokonameBoatData", "scoreRateGuide tokonameScoreRateGuide"],
  "津": ["beforeInfo tsuBeforeInfo", "tsuFramePast10 frameLast10", "tsuRacerComments racerComments", "tsuSeriesResults sectionResults", "tsuNationalRecent3 nationalRecent3", "tsuLocalRecent3 localRecent3"],
  "びわこ": ["biwakoScoreRateGuide biwakoScoreRanking"],
  "住之江": ["entryTable suminoeEntryTable", "motorSummary suminoeMotorHistory"],
  "丸亀": ["motorSummary marugameMotorBoatData", "scoreRateGuide marugameScoreRateGuide"],
  "若松": ["wakamatsuRacerComments racerComments"],
  "芦屋": ["motorSummary ashiyaMotorData ashiyaBoatData ashiyaMotorHistory", "scoreRateGuide ashiyaScoreRateGuide ashiyaSectionResults"],
  "福岡": ["fukuokaRacerComments racerComments"],
});
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const nonempty = value => value !== null && typeof value === "object" && Object.keys(value).length > 0;
const isRef = value => record(value) && own(value, REF_KEY);
const clone = value => JSON.parse(JSON.stringify(value));
const groups = venue => own(groupsByVenue, venue.venueName) ? groupsByVenue[venue.venueName].map(group => group.split(" ")) : [];

function validateShape(feed) {
  if (!record(feed) || !Array.isArray(feed.venues)) throw new Error("L4C: invalid venue extras feed");
  for (const venue of feed.venues) {
    if (!record(venue) || !Array.isArray(venue.races) || !venue.races.every(record)) throw new Error("L4C: invalid venue/race structure");
  }
}

export function compactVenueExtrasFeed(feed) {
  validateShape(feed);
  if (own(feed, VERSION_KEY)) throw new Error("L4C: reserved version key collision");
  const out = clone(feed);
  let count = 0;
  for (const venue of out.venues) for (const race of venue.races) {
    if (Object.values(race).some(isRef)) throw new Error("L4C: reserved reference key collision");
    for (const [base, ...aliases] of groups(venue)) {
      if (!own(race, base) || !nonempty(race[base])) continue;
      const original = JSON.stringify(race[base]);
      for (const alias of aliases) {
        if (!own(race, alias) || JSON.stringify(race[alias]) !== original) continue;
        const reference = { [REF_KEY]: base };
        // Small duplicates need not be encoded if the marker would be larger.
        if (JSON.stringify(reference).length >= original.length) continue;
        race[alias] = reference;
        count++;
      }
    }
  }
  if (count) out[VERSION_KEY] = VERSION;
  return out;
}

export function restoreVenueExtrasFeed(feed) {
  if (!record(feed) || !own(feed, VERSION_KEY)) return feed; // unchanged legacy contract
  if (feed[VERSION_KEY] !== VERSION) throw new Error("L4C: unsupported codec version");
  validateShape(feed);
  const out = clone(feed);
  delete out[VERSION_KEY];
  for (const venue of out.venues) for (const race of venue.races) {
    const allowed = new Map(groups(venue).flatMap(([base, ...aliases]) => aliases.map(alias => [alias, base])));
    const refs = Object.entries(race).filter(([, value]) => isRef(value));
    // Validate every reference before any replacement: reject chains, cycles and unknown keys.
    for (const [key, value] of refs) {
      const base = value[REF_KEY];
      if (Object.keys(value).length !== 1 || typeof base !== "string" ||
          allowed.get(key) !== base || !own(race, base) || !nonempty(race[base]) || isRef(race[base])) {
        throw new Error("L4C: invalid venue extras reference");
      }
    }
    for (const [key, value] of refs) race[key] = clone(race[value[REF_KEY]]);
  }
  return out;
}
