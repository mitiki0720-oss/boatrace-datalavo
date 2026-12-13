import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8").replace(/\r\n/g, "\n");

const app = read("src/App.tsx");
const header = read("src/components/layout/SiteHeader.tsx");
const predictionPage = read("src/pages/PredictionPage.tsx");
const panel = read("src/components/boatrace/BoatGptBulkMaterialPanel.tsx");
const checks = {
	legacyRoutesRemoved: !/boat-ex-page|monthly-review-page|venue-features-page/.test(app),
	legacyNavigationRemoved: !/boat-ex-page|monthly-review-page|venue-features-page/.test(header),
	predictionRetained: app.includes('"#prediction-page": PredictionPage'),
	reviewRetained: app.includes('"#review-page": ReviewPage'),
	legacyCopyLoadersRemoved: !/loadBoatPredictionGptCopyExContext|loadBoatMonthlyReviewData|loadBoatVenueFeatureIndex/.test(predictionPage),
	legacyCopyBadgesRemoved: !/EX分析入り|EX参照/.test(panel),
	legacySourceArchived: fs.existsSync(path.join(root, "src/pages/BoatExPage.tsx")) && fs.existsSync(path.join(root, "src/pages/BoatMonthlyReviewPage.tsx")),
};

const ok = Object.values(checks).every(Boolean);
console.log(JSON.stringify({ ok, checks }, null, 2));
if (!ok) process.exitCode = 1;
