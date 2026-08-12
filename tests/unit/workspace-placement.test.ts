import assert from "node:assert/strict";
import test from "node:test";
import { ZenController } from "../../src/server/controller.js";
import type { ToolBackend, ToolCallResult, ToolDescriptor } from "../../src/types/index.js";

class GenerationBackend implements ToolBackend {
  connected = false;
  readonly calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  async connect(): Promise<void> { this.connected = true; }
  async close(): Promise<void> { this.connected = false; }
  async listTools(): Promise<ToolDescriptor[]> {
    return [
      { name: "generate_model", description: "Stages a model", inputSchema: { type: "object" } },
      { name: "set_property", description: "Sets a property", inputSchema: { type: "object" } }
    ];
  }
  async callTool(name: string, args: Record<string, unknown>): Promise<ToolCallResult> {
    this.calls.push({ name, args });
    if (name === "generate_model") return { content: [{ type: "text", text: JSON.stringify({ success: true, modelPath: "game.ServerStorage.__MCPGeneratedModels.Tree" }) }] };
    return { content: [{ type: "text", text: JSON.stringify({ success: true }) }] };
  }
}

test("generated models are moved from upstream staging into Workspace", async () => {
  const backend = new GenerationBackend();
  const controller = new ZenController(backend, "edit", 2000);
  await controller.start();
  assert.match(controller.listTools().find(tool => tool.name === "generate_model")?.description ?? "", /automatically moved to game\.Workspace/);
  const result = await controller.callTool("generate_model", { prompt: "tree", instance_id: "studio-1" });
  assert.deepEqual(backend.calls[1], { name: "set_property", args: { instancePath: "game.ServerStorage.__MCPGeneratedModels.Tree", propertyName: "Parent", propertyValue: "game.Workspace", instance_id: "studio-1" } });
  assert.match(result.content[0]?.text ?? "", /game\.Workspace\.Tree/);
});
