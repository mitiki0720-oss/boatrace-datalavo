import { useEffect, useRef } from "react";
import { pruneBoatOperationalStorageOnce } from "../lib/boatOperationalStoragePrune";
import { getNextBoatOperationCutover } from "../lib/boatOperationDate";

export function useBoatOperationalStorageRollover(): void {
	const runRef = useRef<Promise<unknown> | null>(null);

	useEffect(() => {
		if (typeof window === "undefined" || typeof document === "undefined") {
			return;
		}

		const runPrune = (reason: string) => {
			if (runRef.current) {
				return;
			}

			runRef.current = pruneBoatOperationalStorageOnce({ reason })
				.catch(error => console.warn("[boat-operational-prune] browser prune failed", error))
				.finally(() => { runRef.current = null; });
		};

		const runWhenVisible = (reason: string) => {
			if (document.visibilityState === "visible") {
				runPrune(reason);
			}
		};

		const handlePageShow = () => runPrune("pageshow");
		const handleFocus = () => runPrune("focus");
		const handleVisibilityChange = () => runWhenVisible("visibilitychange");

		let timer: number;
		const scheduleCutover = () => {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				runPrune("02:00 JST");
				scheduleCutover();
			}, Math.max(50, getNextBoatOperationCutover() - Date.now() + 50));
		};
		runPrune("mount");
		scheduleCutover();
		window.addEventListener("pageshow", handlePageShow);
		window.addEventListener("focus", handleFocus);
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("pageshow", handlePageShow);
			window.removeEventListener("focus", handleFocus);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	}, []);
}
