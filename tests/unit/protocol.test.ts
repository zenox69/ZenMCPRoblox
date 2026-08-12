import assert from "node:assert/strict";
import test from "node:test";
import { authMessageSchema, requestSchema } from "../../src/bridge/protocol.js";

test("bridge protocol rejects unknown methods and extra fields", () => {
  assert.equal(requestSchema.safeParse({ v: 1, type: "request", id: "1", method: "shell", params: {} }).success, false);
  assert.equal(authMessageSchema.safeParse({ v: 1, type: "auth", token: "x".repeat(32), script: "alert(1)" }).success, false);
});

test("bridge protocol accepts a structured tool request", () => {
  assert.equal(requestSchema.safeParse({ v: 1, type: "request", id: "abc", method: "tools/call", params: { name: "get_place_info", arguments: {} } }).success, true);
});
