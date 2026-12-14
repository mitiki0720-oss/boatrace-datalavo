# L-4-C: reversible venue extras delivery (staging only)

Canonical generator output `public/data/boatrace/venue-extras.generated.json` stays unchanged.
All scheduled updates, delta preservation, publication guard, verification scripts, rollover,
and raw-repository readers continue to receive the original schema. The existing Vite
delivery hook can encode only the copied `dist` file when
`BOAT_L4C_COMPACT_VENUE_EXTRAS=1` is explicitly set. This flag is NOT enabled for deploy-pages.
The browser shared feed loader restores aliases before existing date checks and consumers.
Legacy feeds need no restoration; a malformed compact payload is rejected by the existing
fetch failure path. No cross-race/venue aliasing, no general-purpose field deduplication,
no result or prediction storage changes. Exact equality is checked on every build.
Compact delivery is not byte-compatible with direct external JSON readers: enable only after
L-4-D/external compatibility review, with rollback by disabling the build flag and rebuilding.
