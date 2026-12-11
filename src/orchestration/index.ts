import type { ToolDescriptor } from "../types/index.js";

const objectSchema = (properties: Record<string, unknown> = {}): Record<string, unknown> => ({ type: "object", properties });

export const COMPOSITE_TOOLS: ToolDescriptor[] = [
  { name: "zen_find_tools", description: "Find matching tool names and schemas on demand (up to 12).", inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 200 } }, required: ["query"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "zen_status", description: "Get ZenMCP, upstream, extension, mode, and Studio status.", inputSchema: objectSchema(), annotations: { readOnlyHint: true } },
  { name: "zen_history", description: "List recent successful and failed edit operations.", inputSchema: objectSchema({ limit: { type: "number" } }), annotations: { readOnlyHint: true } },
  { name: "zen_rollback", description: "Undo the latest Studio change through ChangeHistoryService.", inputSchema: objectSchema({ instance_id: { type: "string" } }), annotations: { destructiveHint: true } },
  { name: "zen_debug", description: "Collect connected instances and recent runtime logs.", inputSchema: objectSchema({ instance_id: { type: "string" }, target: { type: "string" } }), annotations: { readOnlyHint: true } },
  { name: "zen_playtest", description: "Start or stop a Roblox Studio playtest.", inputSchema: { type: "object", properties: { action: { enum: ["start", "stop"] }, instance_id: { type: "string" } }, required: ["action"] } }
];
