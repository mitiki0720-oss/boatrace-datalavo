import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { retainedPublicAssets } from "./scripts/boatRetainedPublicAssets.mjs";

export default defineConfig({
  base: "/boatrace-datalavo/",
  plugins: [react(), retainedPublicAssets()],
  build: { copyPublicDir: false },
  server: {
    host: "127.0.0.1",
    port: 5175,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 5175,
    strictPort: true,
  },
});