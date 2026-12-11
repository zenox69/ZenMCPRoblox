import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../../src/config/index.js";
test("bridge credentials are not web-accessible", async () => {
  const manifest = JSON.parse(await readFile(path.join(PROJECT_ROOT, "extension", "manifest.json"), "utf8"));
  assert.ok(manifest.web_accessible_resources.every((r: { resources: string[] }) => !r.resources.includes("config.json")));
});
