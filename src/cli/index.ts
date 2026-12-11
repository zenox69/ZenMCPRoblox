#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { access, copyFile, mkdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";
import { LocalBridge } from "../bridge/index.js";
import { CONFIG_FILE, PROJECT_ROOT, ensureConfig, saveConfig } from "../config/index.js";
import { ZenController } from "../server/controller.js";
import { runNativeMcp } from "../server/native-mcp.js";
import { startApplication } from "../server/index.js";
import { RobloxMcpBackend } from "../upstream/index.js";

const command = process.argv[2] ?? "start";

async function setup(): Promise<void> {
  console.log("ZenMCPRoblox setup\n");
  assertNode();
  if (!hasCommand("npm") || !hasCommand("npx")) throw new Error("npm and npx must be available on PATH");
  const config = await ensureConfig();
  await updateUpstreamPackage();
  console.log(`[✓] Node ${process.versions.node}`);
  console.log("[✓] npm/npx");
  console.log("[✓] Secure local bridge configuration");
  const backendEntry = getBackendEntry();
  await runProcess(process.execPath, [backendEntry, "--install-plugin"]);
  console.log("[✓] Roblox Studio MCP plugin installed/updated");
  await copyExtensionConfig(config);
  console.log("[✓] Controller and extension build");
  await doctor(false);
  console.log("\nFully close and reopen Roblox Studio so it loads the matching plugin.");
  console.log(`Then open chrome://extensions, enable Developer Mode, choose Load unpacked, and select:\n${path.join(PROJECT_ROOT, "dist", "extension")}`);
}

async function updateUpstreamPackage(): Promise<void> {
  console.log("Checking @chrrxs/robloxstudio-mcp@3.6.0...");
  const args = ["install", "@chrrxs/robloxstudio-mcp@3.6.0", "--save-exact"];
  if (process.env.npm_execpath) await runProcess(process.execPath, [process.env.npm_execpath, ...args]);
  else if (process.platform === "win32") await runProcess(process.env.ComSpec ?? "cmd.exe", ["/d", "/c", "npm", ...args]);
  else await runProcess("npm", args);
  const packageFile = path.join(PROJECT_ROOT, "node_modules", "@chrrxs", "robloxstudio-mcp", "package.json");
  const metadata = JSON.parse(await readFile(packageFile, "utf8")) as { version?: string };
  console.log(`Roblox MCP backend ${metadata.version ?? "installed"}`);
}

async function start(): Promise<void> {
  console.log("ZenMCPRoblox\n");
  const app = await startApplication();
  console.log(`[✓] Local Bridge ws://${app.config.host}:${app.config.port}/bridge`);
  console.log("[✓] Agent Controller");
  console.log("[…] Roblox MCP connecting (see backend status below)");
  console.log(`Health: http://${app.config.host}:${app.config.port}/health`);
  let last = "";
  const show = async () => {
    const status = await app.controller.status(true);
    const current = JSON.stringify(status);
    if (current === last) return; last = current;
    console.log(`[${status.extension ? "✓" : "…"}] Browser Extension connection`);
    console.log(`[${status.upstream ? "✓" : "…"}] Roblox MCP backend`);
    console.log(`[${status.studio ? "✓" : "…"}] Roblox Studio${status.studio ? ` (${status.instances.length} instance(s))` : " (waiting)"}`);
    console.log(`Mode: ${status.mode.toUpperCase()}\n${status.studio && status.extension ? "Ready." : "Waiting for remaining connections…"}`);
  };
  await show(); const timer = setInterval(() => void show(), 3000);
  const stop = async () => { clearInterval(timer); await app.stop(); process.exit(0); };
  process.on("SIGINT", () => void stop()); process.on("SIGTERM", () => void stop());
}

async function setMode(): Promise<void> {
  const mode = process.argv[3];
  if (mode !== "safe" && mode !== "edit") throw new Error("Usage: zenmcp mode <safe|edit>");
  const config = await ensureConfig();
  await saveConfig({ ...config, mode });
  console.log(`ZenMCP mode saved as ${mode.toUpperCase()}. Restart ZenMCP or tunnel-client to apply it.`);
}

async function doctor(exitOnFailure = true): Promise<boolean> {
  const checks: Array<[string, boolean, string]> = [];
  checks.push(["Node >=22", Number(process.versions.node.split(".")[0]) >= 22, "Install Node.js 22 or newer"]);
  checks.push(["npm/npx", hasCommand("npm") && hasCommand("npx"), "Install npm and ensure npm/npx are on PATH"]);
  checks.push(["ZenMCP build", await exists(path.join(PROJECT_ROOT, "dist", "src", "cli", "index.js")), "Run npm run build"]);
  checks.push(["Extension build", await exists(path.join(PROJECT_ROOT, "dist", "extension", "manifest.json")), "Run npm run build"]);
  const config = await ensureConfig();
  checks.push(["Configuration", config.host === "127.0.0.1" || config.host === "localhost", `Keep host local in ${CONFIG_FILE}`]);
  checks.push(["Authentication", config.token.length >= 32, `Regenerate ${CONFIG_FILE} with npm run setup`]);
  checks.push(["Upstream package", await exists(getBackendEntry()), "Run npm install"]);
  checks.push(["Studio plugin", await pluginExists(), "Run npm run setup, then fully restart Studio"]);
  let controller: ZenController | undefined; let bridge: LocalBridge | undefined;
  try {
    controller = new ZenController(new RobloxMcpBackend(false), config.mode, 8000);
    await controller.start();
    checks.push(["Dynamic tool discovery", controller.listTools().length > 10, "Reinstall @chrrxs/robloxstudio-mcp"]);
    const instances = await controller.instances.list();
    checks.push(["Roblox Studio connection", instances.length > 0, "Open Studio, enable Allow HTTP Requests, and ensure the plugin says Connected"]);
    bridge = new LocalBridge(controller, config); await bridge.start();
    checks.push(["Local bridge authentication", await probeBridge(config.host, config.port, config.token), "Check port availability and rebuild/reload the extension"]);
  } catch (error) {
    checks.push(["Controller/bridge", false, error instanceof Error ? error.message : String(error)]);
  } finally { await bridge?.stop(); await controller?.stop(); }
  console.log("\nDoctor");
  for (const [name, ok, fix] of checks) console.log(`[${ok ? "✓" : "✗"}] ${name}${ok ? "" : ` — ${fix}`}`);
  const ok = checks.every(check => check[1]);
  if (!ok && exitOnFailure) process.exitCode = 1;
  return ok;
}

function assertNode(): void { if (Number(process.versions.node.split(".")[0]) < 22) throw new Error("Node.js 22 or newer is required"); }
function hasCommand(name: "npm" | "npx"): boolean {
  const result = process.platform === "win32"
    ? spawnSync(process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe", ["/d", "/s", "/c", `${name} --version`], { stdio: "ignore" })
    : spawnSync(name, ["--version"], { stdio: "ignore" });
  return result.status === 0;
}
function getBackendEntry(): string { return path.join(PROJECT_ROOT, "node_modules", "@chrrxs", "robloxstudio-mcp", "dist", "index.js"); }
async function exists(file: string): Promise<boolean> { try { await access(file); return true; } catch { return false; } }
async function runProcess(exe: string, args: string[]): Promise<void> { await new Promise<void>((resolve, reject) => { const child = spawn(exe, args, { cwd: PROJECT_ROOT, stdio: "inherit" }); child.once("error", reject); child.once("exit", code => code === 0 ? resolve() : reject(new Error(`Process exited with code ${code}`))); }); }
async function copyExtensionConfig(config: Awaited<ReturnType<typeof ensureConfig>>): Promise<void> { const dir = path.join(PROJECT_ROOT, "dist", "extension"); await mkdir(dir, { recursive: true }); await copyFile(path.join(PROJECT_ROOT, ".zenmcp", "config.json"), path.join(dir, "config.json")); const publicConfig = { host: config.host, port: config.port, token: config.token }; await import("node:fs/promises").then(fs => fs.writeFile(path.join(dir, "config.json"), `${JSON.stringify(publicConfig)}\n`)); }
async function pluginExists(): Promise<boolean> {
  const custom = process.env.MCP_PLUGINS_DIR;
  const localAppData = process.env.LOCALAPPDATA;
  const candidates = [custom, localAppData && path.join(localAppData, "Roblox", "Plugins"), path.join(os.homedir(), "Documents", "Roblox", "Plugins"), path.join(os.homedir(), "OneDrive", "Documents", "Roblox", "Plugins")].filter(Boolean) as string[];
  for (const dir of candidates) if (await exists(path.join(dir, "MCPPlugin.rbxmx"))) return true;
  return false;
}
async function probeBridge(host: string, port: number, token: string): Promise<boolean> { return await new Promise(resolve => { const ws = new WebSocket(`ws://${host}:${port}/bridge`, { headers: { Origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } }); const timer = setTimeout(() => { ws.terminate(); resolve(false); }, 3000); ws.on("open", () => ws.send(JSON.stringify({ v: 1, type: "auth", token }))); ws.on("message", data => { const message = JSON.parse(String(data)); if (message.type === "authenticated") { clearTimeout(timer); ws.close(); resolve(true); } }); ws.on("error", () => { clearTimeout(timer); resolve(false); }); }); }

try {
  if (command === "setup") await setup();
  else if (command === "doctor") await doctor();
  else if (command === "mcp") await runNativeMcp();
  else if (command === "mode") await setMode();
  else if (command === "start") await start();
  else { console.error("Usage: zenmcp <setup|start|doctor|mcp|mode safe|mode edit>"); process.exitCode = 2; }
} catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }
