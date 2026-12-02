import assert from "node:assert/strict";
import test from "node:test";
import { validateManifests } from "../scripts/validate-plugin.mjs";

test("plugin.json and mcp.json match the Agent Plugins schemas", async () => {
  const errors = await validateManifests();
  assert.deepEqual(errors, []);
});
