import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { PROJECT_ROOT } from "../../src/config/index.js";

test("extension parser accepts only strict ZenMCP tool-call blocks", async () => {
  await import(`${pathToFileURL(path.join(PROJECT_ROOT, "extension", "src", "content", "action-parser.js")).href}?test=${Date.now()}`);
  const parser = (globalThis as typeof globalThis & { ZenMcpActionParser: { parse(text: string): unknown[] } }).ZenMcpActionParser;
  const valid = '<zenmcp-action>{"v":1,"id":"session:1","method":"tools/call","params":{"name":"get_place_info","arguments":{}}}</zenmcp-action>';
  assert.equal(parser.parse(valid).length, 1);
  assert.equal(parser.parse("```text\n" + valid + "\n```").length, 1);
  assert.equal(parser.parse(valid.replace("<zenmcp-action>", "\\<zenmcp-action>").replace("</zenmcp-action>", "\\</zenmcp-action>")).length, 1);
  assert.equal(parser.parse(valid.replace("\"session:1\"", "123")).length, 0);
  assert.equal(parser.parse('ordinary assistant prose {"name":"delete_object"}').length, 0);
  assert.equal(parser.parse('<zenmcp-action>{"v":1,"id":"x","method":"shell","params":{}}</zenmcp-action>').length, 0);
  assert.equal(parser.parse('<zenmcp-action>{"v":1,"id":"x","method":"tools/call","params":{"name":"get_place_info","arguments":{},"script":"bad"}}</zenmcp-action>').length, 0);
});

test("manifest installs the independent multi-AI provider", async () => {
  const manifest = JSON.parse(await readFile(path.join(PROJECT_ROOT, "extension", "manifest.json"), "utf8")) as { minimum_chrome_version: string; permissions: string[]; content_scripts: Array<{ matches: string[]; js: string[] }> };
  const provider = manifest.content_scripts.find(entry => entry.matches.includes("https://chatgpt.com/*"));
  assert.ok(provider);
  for (const match of ["https://chat.deepseek.com/*", "https://gemini.google.com/*", "https://www.kimi.com/*", "https://chat.z.ai/*", "https://chat.qwen.ai/*", "https://arena.ai/*", "https://www.meta.ai/*"]) assert.ok(provider.matches.includes(match));
  assert.ok(provider.js.includes("src/content/action-parser.js"));
  assert.ok(provider.js.includes("src/content/provider-profiles.js"));
  assert.ok(provider.js.includes("src/content/webchat-provider.js"));
  assert.equal(manifest.minimum_chrome_version, "116");
  assert.ok(manifest.permissions.includes("alarms"));
});

test("extension reconnects across service-worker suspension and tab restoration", async () => {
  const worker = await readFile(path.join(PROJECT_ROOT, "extension", "src", "background", "service-worker.js"), "utf8");
  const adapter = await readFile(path.join(PROJECT_ROOT, "extension", "src", "content", "content.js"), "utf8");
  assert.match(worker, /chrome\.alarms\.onAlarm/);
  assert.match(worker, /type: "heartbeat"/);
  assert.match(adapter, /presence\.onDisconnect/);
  assert.match(adapter, /visibilitychange/);
});

test("provider profiles include native controls used by non-ChatGPT sites", async () => {
  const profiles = await readFile(path.join(PROJECT_ROOT, "extension", "src", "content", "provider-profiles.js"), "utf8");
  assert.match(profiles, /\.ds-button--primary/);
  assert.match(profiles, /sendIcon: "arrow_upward"/);
  assert.match(profiles, /\.send-button-container:not\(\.stop\)/);
  assert.match(profiles, /#send-message-button/);
  assert.match(profiles, /button\.send-button/);
  assert.match(profiles, /composer-send-button/);
});

test("mode response updates the service-worker state before popup repaint", async () => {
  const worker = await readFile(path.join(PROJECT_ROOT, "extension", "src", "background", "service-worker.js"), "utf8");
  assert.match(worker, /state\.mode = response\.result\.mode/);
  assert.match(worker, /state\.status = \{ \.\.\.state\.status, mode: response\.result\.mode \}/);
});

test("provider profiles resolve every supported AI host", async () => {
  await import(`${pathToFileURL(path.join(PROJECT_ROOT, "extension", "src", "content", "provider-profiles.js")).href}?test=${Date.now()}`);
  const profiles = (globalThis as typeof globalThis & { ZenMcpProviderProfiles: { resolve(host: string): { id: string } | null } }).ZenMcpProviderProfiles;
  const expected = new Map([["chatgpt.com", "chatgpt"], ["chat.deepseek.com", "deepseek"], ["gemini.google.com", "gemini"], ["www.kimi.com", "kimi"], ["chat.z.ai", "glm"], ["chat.qwen.ai", "qwen"], ["arena.ai", "arena"], ["www.meta.ai", "meta"]]);
  for (const [host, id] of expected) assert.equal(profiles.resolve(host)?.id, id);
  assert.equal(profiles.resolve("untrusted.example"), null);
});

test("session instruction makes Workspace the visible-content default", async () => {
  await import(`${pathToFileURL(path.join(PROJECT_ROOT, "extension", "src", "content", "session-instruction.js")).href}?test=${Date.now()}`);
  const builder = (globalThis as typeof globalThis & { ZenMcpSessionInstruction: { build(tools: unknown[], options: { prefix: string; provider: string }): string } }).ZenMcpSessionInstruction;
  const instruction = builder.build([], { prefix: "nonce", provider: "test" });
  assert.match(instruction, /game\.Workspace by default/);
  assert.match(instruction, /Never choose game\.ServerStorage as the final destination/);
  assert.match(instruction, /nonce:/);
  assert.match(instruction, /call get_roblox_docs before writing code/);
  assert.match(instruction, /create\.roblox\.com\/docs\/llms\.txt/);
});

test("extension UI exposes official Roblox documentation", async () => {
  const popup = await readFile(path.join(PROJECT_ROOT, "extension", "src", "popup", "popup.html"), "utf8");
  const panel = await readFile(path.join(PROJECT_ROOT, "extension", "src", "content", "webchat-provider.js"), "utf8");
  assert.match(popup, /Roblox Creator Documentation/);
  assert.match(panel, /https:\/\/create\.roblox\.com\/docs\/reference\/engine/);
  assert.match(panel, /data-zen="minimize"/);
});

test("custom icon assets and remembered draggable panel are included", async () => {
  const manifest = JSON.parse(await readFile(path.join(PROJECT_ROOT, "extension", "manifest.json"), "utf8")) as { icons: Record<string, string>; action: { default_icon: Record<string, string> } };
  assert.equal(manifest.icons[128], "assets/icon-128.png");
  assert.equal(manifest.action.default_icon[32], "assets/icon-32.png");
  for (const size of [16, 32, 48, 128, 256]) assert.ok((await stat(path.join(PROJECT_ROOT, "extension", "assets", `icon-${size}.png`))).size > 0);
  const panel = await readFile(path.join(PROJECT_ROOT, "extension", "src", "content", "webchat-provider.js"), "utf8");
  assert.match(panel, /pointerdown/);
  assert.match(panel, /panelPosition:/);
  assert.match(panel, /panel-position-set/);
});

test("ChatGPT uses only specific generation controls and preserves tool tags in a fence", async () => {
  await import(`${pathToFileURL(path.join(PROJECT_ROOT, "extension/src/content/provider-profiles.js")).href}?chatgpt=${Date.now()}`);
  await import(`${pathToFileURL(path.join(PROJECT_ROOT, "extension/src/content/session-instruction.js")).href}?fence=${Date.now()}`);
  const profiles = (globalThis as any).ZenMcpProviderProfiles;
  const instruction = (globalThis as any).ZenMcpSessionInstruction.build([], { prefix: "nonce", provider: "ChatGPT" });
  assert.ok(!profiles.resolve("chatgpt.com").stop.includes('button[aria-label*="Stop" i]'));
  assert.ok(instruction.includes("ZENMCP-ACTION-BEGIN\n"));
});

test("parser accepts standalone JSON and ASCII markers, but not JSON embedded in prose", async () => {
  await import(pathToFileURL(path.join(PROJECT_ROOT, "extension/src/content/action-parser.js")).href + "?plain=" + Date.now());
  const parser = (globalThis as typeof globalThis & { ZenMcpActionParser: { parse(text: string): unknown[] } }).ZenMcpActionParser;
  const action = { v: 1, id: "session:3", method: "tools/call", params: { name: "get_place_info", arguments: {} } };
  const json = JSON.stringify(action);
  assert.deepEqual(parser.parse(json), [action]);
  assert.deepEqual(parser.parse("ZENMCP-ACTION-BEGIN\n" + json + "\nZENMCP-ACTION-END"), [action]);
  assert.deepEqual(parser.parse("\x60\x60\x60plaintext\n" + json + "\n\x60\x60\x60"), [action]);
  assert.deepEqual(parser.parse("\x60\x60\x60json\n" + json + "\n\x60\x60\x60"), [action]);
  assert.deepEqual(parser.parse("Here is the action: " + json), []);
  assert.deepEqual(parser.parse("ZENMCP-ACTION-BEGIN\n" + json), []);
  assert.deepEqual(parser.parse(JSON.stringify({ ...action, method: "shell" })), []);
  assert.deepEqual(parser.parse(JSON.stringify({ ...action, id: 123 })), []);
  assert.deepEqual(parser.parse(JSON.stringify({ ...action, params: { ...action.params, arguments: [] } })), []);
});
