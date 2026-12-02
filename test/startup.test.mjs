import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import test from "node:test";
import { MISSING_KEY_MESSAGE } from "../mcp/src/key.mjs";
import { createRuntime } from "../mcp/src/main.mjs";

test("runtime refuses to start without a key", () => {
  const runtime = createRuntime({});
  assert.equal(runtime.ok, false);
  assert.equal(runtime.message, MISSING_KEY_MESSAGE);
});

test("bundled server process exits when the key is missing", async () => {
  const child = spawn(process.execPath, ["mcp/server.mjs"], {
    cwd: new URL("..", import.meta.url),
    env: { PATH: process.env.PATH ?? "" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`server did not exit\n${stderr}`));
    }, 5000);
    child.on("exit", (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });
  assert.equal(code, 1);
  assert.match(stderr, /GLOSIGN_API_KEY가 없습니다/);
  assert.equal(stderr.includes("synthetic"), false);
});
