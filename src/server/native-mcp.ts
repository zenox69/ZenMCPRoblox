import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { ensureConfig } from "../config/index.js";
import { RobloxMcpBackend } from "../upstream/index.js";
import { ZenController } from "./controller.js";

export async function runNativeMcp(): Promise<void> {
  const config = await ensureConfig();
  const controller = new ZenController(new RobloxMcpBackend(config.autoInstallPlugin), config.mode, config.requestTimeoutMs);
  await controller.start();
  const server = new Server({ name: "zen-mcp-roblox", version: "0.1.0" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: controller.listTools() }));
  server.setRequestHandler(CallToolRequestSchema, async request => await controller.callTool(request.params.name, request.params.arguments ?? {}));
  server.onclose = () => { void controller.stop(); };
  await server.connect(new StdioServerTransport());
}
