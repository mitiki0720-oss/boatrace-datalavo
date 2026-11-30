import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Committed historical input; each caller receives an independent in-memory copy.
export function loadOfficialResultFixture() {
  const bytes = readFileSync(new URL("./fixture.json", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "ee693e299d7c62370305926c16a47150922ac64aa43c12c82c8f67020ce88078",
    "Historical fixture changed; verify source provenance before updating its pinned SHA");
  return JSON.parse(bytes);
}
