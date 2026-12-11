import assert from "node:assert/strict";
import test from "node:test";
import { PermissionManager, classifyRisk } from "../../src/permissions/index.js";

const read = { name: "get_place_info", inputSchema: {}, annotations: { readOnlyHint: true } };
const edit = { name: "create_object", inputSchema: {} };

test("risk classifier respects read-only annotations and mutation names", () => {
  assert.equal(classifyRisk(read), "read");
  assert.equal(classifyRisk(edit), "write");
  assert.equal(classifyRisk({ name: "delete_object", inputSchema: {} }), "destructive");
  assert.equal(classifyRisk({ name: "zen_playtest", inputSchema: {} }), "write");
  assert.equal(classifyRisk({ name: "mass_get_property", inputSchema: {} }), "read");
  assert.equal(classifyRisk({ name: "brand_new_chris_command", inputSchema: {} }), "write");
});

test("safe mode blocks composite playtest orchestration", () => {
  const permissions = new PermissionManager("safe");
  assert.throws(() => permissions.assertAllowed({ name: "zen_playtest", inputSchema: {} }), /Edit Mode/);
});

test("safe mode blocks writes until edit mode is explicit", () => {
  const permissions = new PermissionManager("safe");
  assert.throws(() => permissions.assertAllowed(edit), /Edit Mode/);
  permissions.setMode("edit");
  assert.equal(permissions.assertAllowed(edit), "write");
});

test("unknown or mixed-action tools cannot bypass Safe Mode with annotations", () => {
  const permissions = new PermissionManager("safe");
  for (const name of ["get_future_mutation", "selection", "execute_luau", "solo_playtest"]) {
    assert.throws(() => permissions.assertAllowed({ name, inputSchema: {}, annotations: { readOnlyHint: true } }), /Edit Mode/);
  }
});
