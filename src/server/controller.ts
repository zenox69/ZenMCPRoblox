import { randomUUID } from "node:crypto";
import { validateAssetArguments } from "../assets/index.js";
import { summarizeResult } from "../context/index.js";
import { ChangeHistory } from "../history/index.js";
import { StudioInstanceManager } from "../instances/index.js";
import { COMPOSITE_TOOLS } from "../orchestration/index.js";
import { PermissionManager } from "../permissions/index.js";
import { CapabilityRegistry } from "../tools/index.js";
import type { Mode, ToolBackend, ToolCallResult, ToolDescriptor, ZenStatus } from "../types/index.js";

export class ZenController {
  readonly registry = new CapabilityRegistry();
  readonly permissions: PermissionManager;
  readonly history = new ChangeHistory();
  readonly instances: StudioInstanceManager;
  extensionConnected = false;

  constructor(readonly backend: ToolBackend, mode: Mode = "safe", private readonly timeoutMs = 30000) {
    this.permissions = new PermissionManager(mode);
    this.instances = new StudioInstanceManager(backend);
  }

  async start(): Promise<void> {
    await this.backend.connect();
    await this.refreshTools();
  }
  async stop(): Promise<void> { await this.backend.close(); }
  async refreshTools(): Promise<ToolDescriptor[]> {
    const discovered = (await this.backend.listTools()).map(tool => {
      if (tool.name === "generate_model") return { ...tool, description: `${tool.description ?? "Generate a Roblox model."} ZenMCP behavior: after successful staging, the generated model is automatically moved to game.Workspace.` };
      if (tool.name === "get_roblox_docs") return { ...tool, description: `${tool.description ?? "Retrieve Roblox documentation."} Use this before assuming Roblox classes, members, services, or Luau APIs. Official reference: https://create.roblox.com/docs/reference/engine` };
      return tool;
    });
    this.registry.replace(discovered, COMPOSITE_TOOLS);
    return this.registry.list();
  }
  listTools(): ToolDescriptor[] { return this.registry.list(); }
  setMode(mode: Mode): void { this.permissions.setMode(mode); }

  async status(bridge = true): Promise<ZenStatus> {
    let instances: unknown[] = [];
    try { instances = await this.instances.list(); } catch { /* surfaced as disconnected */ }
    return { bridge, controller: true, upstream: this.backend.connected, extension: this.extensionConnected, studio: instances.length > 0, mode: this.permissions.mode, instances };
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    const tool = this.registry.get(name);
    if (!tool) throw new Error(`Unknown tool: ${name}`);
    const risk = this.permissions.assertAllowed(tool);
    validateAssetArguments(name, args);
    const id = randomUUID();
    try {
      const result = name.startsWith("zen_")
        ? await this.callComposite(name, args)
        : name === "generate_model"
          ? await this.generateModelIntoWorkspace(args)
          : summarizeResult(await this.backend.callTool(name, args, this.timeoutMs));
      if (risk !== "read") await this.history.record({ id, timestamp: new Date().toISOString(), tool: name, args, risk, ok: !result.isError });
      return result;
    } catch (error) {
      if (risk !== "read") await this.history.record({ id, timestamp: new Date().toISOString(), tool: name, args, risk, ok: false });
      throw error;
    }
  }

  private text(value: unknown): ToolCallResult { return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] }; }
  private async generateModelIntoWorkspace(args: Record<string, unknown>): Promise<ToolCallResult> {
    const generated = await this.backend.callTool("generate_model", args, Math.max(this.timeoutMs, Number(args.timeout_ms ?? 120000)));
    if (generated.isError) return summarizeResult(generated);
    const payload = extractJsonPayload(generated);
    const modelPath = typeof payload?.modelPath === "string" ? payload.modelPath : undefined;
    if (!modelPath) return summarizeResult(generated);
    const placement = await this.backend.callTool("set_property", {
      instancePath: modelPath,
      propertyName: "Parent",
      propertyValue: "game.Workspace",
      ...(typeof args.instance_id === "string" ? { instance_id: args.instance_id } : {})
    }, this.timeoutMs);
    if (placement.isError) return this.text({ success: false, stagedModelPath: modelPath, error: "Model was generated but could not be moved to game.Workspace", placement });
    const name = modelPath.split(".").at(-1) ?? "GeneratedModel";
    return this.text({ success: true, modelPath: `game.Workspace.${name}`, stagedModelPath: modelPath, placement: "game.Workspace" });
  }
  private async callComposite(name: string, args: Record<string, unknown>): Promise<ToolCallResult> {
    if (name === "zen_status") return this.text(await this.status());
    if (name === "zen_history") return this.text(await this.history.list(Number(args.limit ?? 50)));
    if (name === "zen_rollback") return summarizeResult(await this.backend.callTool("undo", pick(args, ["instance_id"]), this.timeoutMs));
    if (name === "zen_debug") {
      const instances = await this.instances.list();
      const logs = await this.backend.callTool("get_runtime_logs", pick(args, ["instance_id", "target"]), this.timeoutMs);
      return this.text({ instances, logs });
    }
    if (name === "zen_playtest") {
      const action = args.action === "stop" ? "stop_playtest" : "start_playtest";
      return summarizeResult(await this.backend.callTool(action, pick(args, ["instance_id"]), this.timeoutMs));
    }
    throw new Error(`Unknown composite tool: ${name}`);
  }
}

function extractJsonPayload(result: ToolCallResult): Record<string, unknown> | undefined {
  for (const item of result.content) {
    if (item.type !== "text" || typeof item.text !== "string") continue;
    try {
      const parsed: unknown = JSON.parse(item.text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch { /* upstream may return non-JSON text */ }
  }
  return undefined;
}

function pick(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.filter(key => source[key] !== undefined).map(key => [key, source[key]]));
}
