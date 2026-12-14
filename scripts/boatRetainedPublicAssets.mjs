import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";

// Source archives remain untouched. Only the delivery boundary is filtered.
export const RETIRED_WEB_ASSETS = Object.freeze([
  "data/boatrace-ex/",
  "data/monthly-review/",
  "data/boatrace/venue-features/",
  "venue-features-page/",
]);

export function isRetiredWebAsset(path) {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "");
  return RETIRED_WEB_ASSETS.some(prefix => normalized === prefix.slice(0, -1) || normalized.startsWith(prefix));
}

export const COMPACT_DAILY_ASSETS = Object.freeze(["data/boatrace/today.generated.json","data/boatrace/today-race-details.generated.json","data/boatrace/venue-extras.generated.json"]);
export function retainedPublicAssets() {
  let config;
  return {
    name: "boat-retained-public-assets",
    configResolved(value) { config = value; },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        let pathname;
        try { pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname); }
        catch { res.statusCode = 400; res.end("Invalid URL"); return; }
        const path = pathname.startsWith(config.base) ? pathname.slice(config.base.length) : pathname;
        if (isRetiredWebAsset(path) || isRetiredWebAsset(path.replace(/^\/?public\//, ""))) {
          res.statusCode = 404;
          res.end("Retired analysis asset");
          return;
        }
        next();
      });
    },
    closeBundle() {
      if (config.command !== "build" || !config.publicDir || !existsSync(config.publicDir)) return;
      const out = resolve(config.root, config.build.outDir);
      for (const prefix of RETIRED_WEB_ASSETS) {
        if (existsSync(resolve(out, prefix))) throw Error("Retired asset already exists in output: " + prefix);
      }
      cpSync(config.publicDir, out, {
        recursive: true,
        filter: source => !isRetiredWebAsset(relative(config.publicDir, source)),
      });
      // Old pretty-printed snapshots are compacted at the delivery boundary too.
      // Never rewrite source JSON, review archives or saved records.
      for (const name of COMPACT_DAILY_ASSETS) {
        const target = resolve(out, name);
        if (!existsSync(target)) throw Error("Missing daily asset: " + name);
        const bytes = readFileSync(target);
        const compact = Buffer.from(JSON.stringify(JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""))) + "\n");
        if (compact.length < bytes.length) writeFileSync(target, compact);
      }
    },
  };
}
