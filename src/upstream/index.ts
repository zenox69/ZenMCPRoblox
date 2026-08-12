import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { ToolBackend, ToolCallResult, ToolDescriptor } from "../types/index.js";
import { PROJECT_ROOT } from "../config/index.js";

export class RobloxMcpBackend implements ToolBackend {
  private client?: Client;
  private transport?: StdioClientTransport;
  connected = false;

  constructor(private readonly autoInstallPlugin = true) {}

  async connect(): Promise<void> {
    if (this.connected) return;
    const entry = path.join(PROJECT_ROOT, "node_modules", "@chrrxs", "robloxstudio-mcp", "dist", "index.js");
    const args = [entry, ...(this.autoInstallPlugin ? ["--auto-install-plugin"] : [])];
    this.transport = new StdioClientTransport({ command: process.execPath, args, cwd: PROJECT_ROOT, stderr: "pipe" });
    this.transport.stderr?.on("data", chunk => process.stderr.write(`[roblox-mcp] ${String(chunk)}`));
    this.client = new Client({ name: "zen-mcp-roblox", version: "0.1.0" });
    await this.client.connect(this.transport);
    this.connected = true;
  }

  async close(): Promise<void> {
    this.connected = false;
    await this.transport?.close();
  }

  async listTools(): Promise<ToolDescriptor[]> {
    if (!this.client) throw new Error("Upstream MCP is not connected");
    const response = await this.client.listTools();
    return response.tools as ToolDescriptor[];
  }

  async callTool(name: string, args: Record<string, unknown>, timeoutMs = 30000): Promise<ToolCallResult> {
    if (!this.client) throw new Error("Upstream MCP is not connected");
    return await this.client.callTool({ name, arguments: args }, undefined, { timeout: timeoutMs }) as ToolCallResult;
  }
}
