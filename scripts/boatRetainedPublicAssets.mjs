import { cpSync, existsSync } from "node:fs";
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
    },
  };
}
