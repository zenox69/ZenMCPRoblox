import assert from "node:assert/strict";
import test from "node:test";
import { validateAssetArguments } from "../../src/assets/index.js";

test("asset workflow accepts Roblox HTTPS resources", () => {
  assert.doesNotThrow(() => validateAssetArguments("insert_asset", { nested: { url: "https://create.roblox.com/store/asset/123" } }));
});

test("asset workflow rejects nested local paths and arbitrary hosts", () => {
  assert.throws(() => validateAssetArguments("upload_asset", { nested: [{ file: "C:\\private\\secret.png" }] }), /forbidden/);
  assert.throws(() => validateAssetArguments("insert_asset", { url: "https://example.com/payload" }), /not approved/);
});
