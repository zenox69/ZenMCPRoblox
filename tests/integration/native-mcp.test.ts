import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { PROJECT_ROOT } from "../../src/config/index.js";

test("native MCP adapter exposes dynamically discovered controller tools", { timeout: 30000 }, async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(PROJECT_ROOT, "dist", "src", "cli", "index.js"), "mcp"],
    cwd: PROJECT_ROOT,
    stderr: "pipe"
  });
  const client = new Client({ name: "zen-native-test", version: "0.1.0" });
  try {
    await client.connect(transport);
    const result = await client.listTools();
    assert.ok(result.tools.length > 10);
    assert.ok(result.tools.some(tool => tool.name === "zen_status"));
    assert.ok(result.tools.some(tool => tool.name === "get_connected_instances"));
  } finally {
    await transport.close();
  }
});
