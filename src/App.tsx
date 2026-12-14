import { lazy, Suspense, useEffect, useState } from "react";
import { SiteHeader } from "./components/layout/SiteHeader";
import { useBoatOperationalStorageRollover } from "./hooks/useBoatOperationalStorageRollover";
import { boatTheme } from "./lib/theme";
import { getBoatOperationDate, getNextBoatOperationCutover } from "./lib/boatOperationDate";
import { DashboardPage } from "./pages/DashboardPage";
const MobilePage = lazy(() => import("./pages/MobilePage").then(module => ({ default: module.MobilePage })));
const PredictionPage = lazy(() => import("./pages/PredictionPage").then(module => ({ default: module.PredictionPage })));
const RacesPage = lazy(() => import("./pages/RacesPage").then(module => ({ default: module.RacesPage })));
const ReviewPage = lazy(() => import("./pages/ReviewPage").then(module => ({ default: module.ReviewPage })));

const DEFAULT_HASH = "#dashboard-page";

const pageMap = {
  "#dashboard-page": DashboardPage,
  "#races-page": RacesPage,
  "#prediction-page": PredictionPage,
  "#review-page": ReviewPage,
  "#mobile-page": MobilePage,
} as const;

type PageHash = keyof typeof pageMap;

function normalizeHash(hash: string): PageHash {
  if (hash in pageMap) {
    return hash as PageHash;
  }

  return DEFAULT_HASH;
}

const appStyle = {
  minHeight: "100vh",
  background: boatTheme.background.canvas,
  color: boatTheme.colors.ink,
  overflowX: "hidden" as const,
};

const bodyStyle = {
  width: "min(1180px, calc(100% - 32px))",
  margin: "0 auto",
  padding: "24px 0 56px",
};

const mobileBodyStyle = {
  width: "100%",
  maxWidth: "100%",
  margin: "0",
  padding: "0",
  overflowX: "hidden" as const,
};

export default function App() {
  useBoatOperationalStorageRollover();
  const [operationDate, setOperationDate] = useState(() => getBoatOperationDate());
  useEffect(() => {
    let timer: number;
    const sync = () => {
      window.clearTimeout(timer);
      setOperationDate(getBoatOperationDate());
      timer = window.setTimeout(sync, Math.max(50, getNextBoatOperationCutover() - Date.now() + 50));
    };
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => { window.clearTimeout(timer); window.removeEventListener("focus", sync); window.removeEventListener("pageshow", sync); document.removeEventListener("visibilitychange", sync); };
  }, []);

  const [currentHash, setCurrentHash] = useState<PageHash>(() => {
    if (typeof window === "undefined") {
      return DEFAULT_HASH;
    }

    return normalizeHash(window.location.hash);
  });

  useEffect(() => {
    const syncHash = () => {
      const nextHash = normalizeHash(window.location.hash);

      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
        return;
      }

      setCurrentHash(nextHash);
    };

    syncHash();
    window.addEventListener("hashchange", syncHash);

    return () => {
      window.removeEventListener("hashchange", syncHash);
    };
  }, []);

  const CurrentPage = pageMap[currentHash];
  const isMobilePage = currentHash === "#mobile-page";

  return (
    <div style={appStyle}>
      {!isMobilePage && <SiteHeader currentHash={currentHash} />}
      <main style={isMobilePage ? mobileBodyStyle : bodyStyle}>
        <Suspense fallback={<div role="status" style={{ padding: 24, color: boatTheme.colors.muted }}>ページを読み込み中です…</div>}>
          <CurrentPage key={operationDate} />
        </Suspense>
      </main>
    </div>
  );
}
