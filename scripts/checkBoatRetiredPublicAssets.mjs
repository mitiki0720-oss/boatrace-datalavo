import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { RETIRED_WEB_ASSETS, COMPACT_DAILY_ASSETS, isRetiredWebAsset } from "./boatRetainedPublicAssets.mjs";
import { restoreVenueExtrasFeed } from "../src/lib/boatVenueExtrasCodec.mjs";

const root = process.cwd();
const src = resolve(root, "public");
const out = resolve(root, "dist");
const isolated = process.argv.includes("--isolated");
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = join(dir, e.name);
  if (e.isDirectory()) return walk(p);
  assert.ok(e.isFile(), "Unexpected entry: " + p);
  return [p];
});
const hash = file => createHash("sha256").update(readFileSync(file)).digest("hex");

for (const prefix of RETIRED_WEB_ASSETS) {
  assert.ok(isRetiredWebAsset(prefix.slice(0,-1)));
  assert.ok(isRetiredWebAsset(prefix + "example.json"));
  assert.ok(!isRetiredWebAsset(prefix.slice(0,-1) + "-other/test.json"));
  assert.ok(!existsSync(join(out, prefix)), "Retired path in dist: " + prefix);
  if (isolated) assert.ok(!existsSync(join(src, prefix)), "Not isolated: " + prefix);
}
const totals = { retainedFiles: 0, retainedBytes: 0, excludedFiles: 0, excludedBytes: 0 };
for (const f of walk(src)) {
  const p = relative(src,f);
  const bytes = statSync(f).size;
  if (isRetiredWebAsset(p)) {
    totals.excludedFiles++; totals.excludedBytes += bytes;
    assert.ok(!existsSync(join(out,p)), "Retired file in dist: " + p);
  } else {
    totals.retainedFiles++; totals.retainedBytes += bytes;
    const dest = join(out,p);
    assert.ok(existsSync(dest), "Missing retained public file: " + p);
    if (COMPACT_DAILY_ASSETS.includes(p.replaceAll("\\","/"))) {
      const parse=file=>JSON.parse(readFileSync(file,"utf8").replace(/^\uFEFF/,""));
      const raw = parse(f), wire = parse(dest);
      if (p.replaceAll("\\","/") === "data/boatrace/venue-extras.generated.json") {
        assert.ok(!Object.hasOwn(raw, "__l4cCodec"), "source venue extras must stay legacy");
        if (process.env.BOAT_L4C_COMPACT_VENUE_EXTRAS !== "1") assert.ok(!Object.hasOwn(wire, "__l4cCodec"), "opt-in codec unexpectedly enabled");
        assert.equal(JSON.stringify(restoreVenueExtrasFeed(wire)),JSON.stringify(raw),"L4C exact restoration mismatch");
      } else assert.deepEqual(wire,raw,"Daily JSON semantic mismatch: "+p);
      assert.ok(statSync(dest).size<=bytes,"Daily JSON unexpectedly larger: "+p);
      console.log("[L1 DIST]",JSON.stringify({path:p,sourceBytes:bytes,distBytes:statSync(dest).size}));
    } else {
      assert.equal(statSync(dest).size, bytes, "Size mismatch: " + p);
      assert.equal(hash(dest), hash(f), "Content mismatch: " + p);
    }
  }
}
for (const p of [
  "data/boatrace/today.generated.json",
  "data/boatrace/today-race-details.generated.json",
  "data/boatrace/venue-extras.generated.json",
  "data/boatrace/upcoming-schedule.generated.json",
  "data/boatrace/racer-registration-periods.generated.json",
  "data/boatrace/johnson-predictions.generated.json",
  "data/reviews/index.json",
  "data/boatrace/reviews/index.json",
  "data/boatrace/slack-hit-notified-keys.generated.json",
  "site.webmanifest",
]) assert.ok(existsSync(join(out,p)), "Required asset absent: " + p);
const built = walk(out);
for (const f of built) assert.ok(!isRetiredWebAsset(relative(out,f)), "Unexpected retired output: " + f);
console.log("[boat-retired-public-assets]", JSON.stringify({isolated,...totals,distFiles:built.length,distBytes:built.reduce((n,f)=>n+statSync(f).size,0)}));
