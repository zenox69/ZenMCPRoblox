import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { RobloxMcpBackend } from "../../src/upstream/index.js";
import { ZenController } from "../../src/server/controller.js";

test("live Studio harmless read, disposable edit, and rollback", { skip: process.env.ZEN_MCP_LIVE_TEST !== "1", timeout: 60000 }, async () => {
  const controller = new ZenController(new RobloxMcpBackend(false), "edit", 15000);
  await controller.start();
  try {
    const instances = await controller.instances.list();
    assert.ok(instances.length > 0, "Roblox Studio must be open with the MCP plugin connected");
    const instanceId = typeof instances[0] === "object" && instances[0] ? (instances[0] as Record<string, unknown>).id : undefined;
    const target = instanceId ? { instance_id: instanceId } : {};
    const place = await controller.callTool("get_place_info", target);
    assert.equal(place.isError, undefined);
    const name = `ZenMCPRollbackTest_${randomUUID().replaceAll("-", "").slice(0, 8)}`;
    await controller.callTool("create_object", { className: "Folder", parent: "game.Workspace", name, ...target });
    await controller.callTool("zen_rollback", target);
    const found = await controller.callTool("search_objects", { query: name, searchType: "name", ...target });
    assert.doesNotMatch(found.content.map(c => c.text ?? "").join("\n"), new RegExp(`game\\.Workspace\\.${name}`));
  } finally { await controller.stop(); }
});
