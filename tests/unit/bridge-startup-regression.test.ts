import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../../src/config/index.js";
import { LocalBridge } from "../../src/bridge/index.js";
import { ZenController } from "../../src/server/controller.js";
import type { ToolBackend, ToolCallResult } from "../../src/types/index.js";

test("bridge can start with no upstream connection", async () => {
  const backend: ToolBackend = {
    connected: false, async connect() { throw new Error("offline"); }, async close() {}, async listTools() { return []; },
    async callTool(): Promise<ToolCallResult> { throw new Error("offline"); }
  };
  const bridge = new LocalBridge(new ZenController(backend), { host: "127.0.0.1", port: 0, token: "a".repeat(64), mode: "safe", requestTimeoutMs: 1000, rateLimitPerMinute: 120, allowedOrigins: [], autoInstallPlugin: false });
  try { await bridge.start(); assert.equal(bridge.connectedClients, 0); } finally { await bridge.stop(); }
});

test("extension can fetch its own private configuration", async () => {
  const manifest = JSON.parse(await readFile(path.join(PROJECT_ROOT, "extension/manifest.json"), "utf8"));
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'self'/);
  assert.ok(manifest.web_accessible_resources.every((r: { resources: string[] }) => !r.resources.includes("config.json")));
});
