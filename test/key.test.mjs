import assert from "node:assert/strict";
import test from "node:test";
import { MISSING_KEY_MESSAGE, readApiKey } from "../mcp/src/key.mjs";

test("missing, blank, and unsubstituted keys are rejected", () => {
  for (const env of [{}, { GLOSIGN_API_KEY: "" }, { GLOSIGN_API_KEY: "   " }, { GLOSIGN_API_KEY: "${GLOSIGN_API_KEY}" }]) {
    const result = readApiKey(env);
    assert.equal(result.ok, false);
    assert.equal(result.message, MISSING_KEY_MESSAGE);
    assert.match(result.message, /다른 사람의 키로 실행하지 마세요/);
    assert.match(result.message, /법적 발신자/);
  }
});

test("a caller-supplied key is accepted and trimmed", () => {
  const result = readApiKey({ GLOSIGN_API_KEY: "  synthetic-key  " });
  assert.deepEqual(result, { ok: true, value: "synthetic-key" });
});
