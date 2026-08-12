import assert from "node:assert/strict";
import test from "node:test";
import { WebSocket } from "ws";
import { LocalBridge } from "../../src/bridge/index.js";
import type { ZenConfig } from "../../src/config/index.js";
import { ZenController } from "../../src/server/controller.js";
import type { ToolBackend, ToolCallResult, ToolDescriptor } from "../../src/types/index.js";

class TestStudioBackend implements ToolBackend {
  connected = false;
  objectExists = false;
  async connect() { this.connected = true; }
  async close() { this.connected = false; }
  async listTools(): Promise<ToolDescriptor[]> { return [
    { name: "get_connected_instances", description: "instances", inputSchema: {}, annotations: { readOnlyHint: true } },
    { name: "get_place_info", description: "read", inputSchema: {}, annotations: { readOnlyHint: true } },
    { name: "create_object", description: "edit", inputSchema: { type: "object" } },
    { name: "undo", description: "rollback", inputSchema: { type: "object" }, annotations: { destructiveHint: true } }
  ]; }
  async callTool(name: string): Promise<ToolCallResult> {
    if (name === "get_connected_instances") return text([{ id: "studio-1", name: "Disposable.rbxl", role: "edit" }]);
    if (name === "get_place_info") return text({ name: "Disposable.rbxl", placeId: 1 });
    if (name === "create_object") { this.objectExists = true; return text({ created: "game.Workspace.ZenMCPTest" }); }
    if (name === "undo") { this.objectExists = false; return text({ undone: true }); }
    throw new Error(`unknown ${name}`);
  }
}
const text = (value: unknown): ToolCallResult => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

test("extension protocol traverses bridge, controller, discovery, Studio read, edit and rollback", async () => {
  const backend = new TestStudioBackend();
  const controller = new ZenController(backend, "safe", 2000); await controller.start();
  const port = 41000 + Math.floor(Math.random() * 1000);
  const config: ZenConfig = { host: "127.0.0.1", port, token: "t".repeat(64), mode: "safe", requestTimeoutMs: 2000, rateLimitPerMinute: 100, allowedOrigins: ["https://chatgpt.com"], autoInstallPlugin: false };
  const bridge = new LocalBridge(controller, config); await bridge.start();
  const client = await ExtensionClient.connect(port, config.token);
  try {
    const tools = await client.request("tools/list", {}) as ToolDescriptor[];
    assert.ok(tools.some(tool => tool.name === "get_place_info"));
    const status = await client.request("status", {}) as { studio: boolean };
    assert.equal(status.studio, true);
    const read = await client.request("tools/call", { name: "get_place_info", arguments: {} }) as ToolCallResult;
    assert.match(read.content[0].text ?? "", /Disposable/);
    await assert.rejects(client.request("tools/call", { name: "create_object", arguments: {} }), /Edit Mode/);
    await client.request("mode/set", { mode: "edit" });
    await client.request("tools/call", { name: "create_object", arguments: { className: "Folder", parent: "game.Workspace" } });
    assert.equal(backend.objectExists, true);
    await client.request("rollback", {});
    assert.equal(backend.objectExists, false);
  } finally { client.close(); await bridge.stop(); await controller.stop(); }
});

class ExtensionClient {
  private counter = 0;
  private waiters = new Map<string, { resolve(v: unknown): void; reject(e: Error): void }>();
  private constructor(private ws: WebSocket) { ws.on("message", data => { const m = JSON.parse(String(data)); if (m.type !== "response") return; const w = this.waiters.get(m.id); if (!w) return; this.waiters.delete(m.id); m.ok ? w.resolve(m.result) : w.reject(new Error(m.error.message)); }); }
  static async connect(port: number, token: string): Promise<ExtensionClient> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/bridge`, { headers: { Origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    const client = new ExtensionClient(ws);
    await new Promise<void>((resolve, reject) => { ws.once("open", () => ws.send(JSON.stringify({ v: 1, type: "auth", token }))); const onMessage = (data: Buffer) => { if (JSON.parse(String(data)).type === "authenticated") { ws.off("message", onMessage); resolve(); } }; ws.on("message", onMessage); ws.once("error", reject); });
    return client;
  }
  request(method: string, params: Record<string, unknown>): Promise<unknown> { const id = `test-${++this.counter}`; return new Promise((resolve, reject) => { this.waiters.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ v: 1, type: "request", id, method, params })); }); }
  close() { this.ws.close(); }
}
