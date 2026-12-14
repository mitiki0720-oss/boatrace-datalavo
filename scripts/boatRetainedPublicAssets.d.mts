import type { Plugin } from "vite";
export const RETIRED_WEB_ASSETS: readonly string[];
export function isRetiredWebAsset(path: string): boolean;
export function retainedPublicAssets(): Plugin;
