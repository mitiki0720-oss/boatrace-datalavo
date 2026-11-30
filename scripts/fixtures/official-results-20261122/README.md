# Historical official result regression input

Target: 2026-11-22. This directory is test input, not production data.

`fixture.json` contains extracted result, start, payout, decision and weather DOM
tables for Naruto 1R, Suminoe 3R, Omura 3R, Toda 1R and Tsu 1R. Three result-list
fragments retain only the target race. Full official pages are not included.
Extraction was checked against parsing each original saved HTML: parsed results
were identical. `provenance.sources` records official URLs, capture times and raw
source SHA256. The original metadata did not retain Content-Type for seven pages;
this limitation is recorded rather than inferred.

`initial` retains the three legacy generated race results, including wrong ST and
pending-with-payout values, from commit
`2801024ea712b255597b24130f2557b6ed77d37f`. These are bug reproduction inputs,
not independently verified official facts. `after` projects the STEP 6-AD results
mode output. `review` projects the same commit's 14-venue/168-race snapshot with
129 confirmed results. `reviewAfter` projects the AD 149-confirmed/19-pending
snapshot. Those historical counts do not describe today's production data.
Only fields required by the result/Review tests are retained; odds and unrelated
entrant data are omitted. Original snapshot hashes are in provenance.

The F/L mutations in tests are explicitly synthetic, not captured official events.
`load.mjs` pins the fixture hash (normalizing checkout CRLF to LF) and gives each
test file an independent parsed object. Tests never write these fixtures. To
change them, recheck source provenance, extraction equality, expected values and
the pinned hash together. Tests need no network, environment variables or local
audit directory. Run the three `scripts/checkBoat*` test files with `node --test`.
