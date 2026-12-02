import path from "node:path";
import { spawn } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { TOOLS } from "../mcp/src/tools.mjs";

function runMissingKey() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["mcp/server.mjs"], {
      env: { PATH: process.env.PATH ?? "" },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`missing-key check timed out\n${stderr}`));
    }, 5000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr: stderr.trim() });
    });
  });
}

const missing = await runMissingKey();
console.log(JSON.stringify({
  check: "missing-key",
  exitCode: missing.code,
  stderr: missing.stderr
}, null, 2));
if (missing.code !== 1) {
  process.exit(1);
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.resolve("mcp/server.mjs")],
  env: {
    PATH: process.env.PATH ?? "",
    GLOSIGN_API_KEY: "synthetic-handshake-not-a-real-key"
  },
  stderr: "pipe"
});
const client = new Client({ name: "glosign-plugin-handshake", version: "0.1.0" });
await client.connect(transport);
const listed = await client.listTools();
const names = listed.tools.map((tool) => tool.name);
const expected = TOOLS.map((tool) => tool.name);
console.log(JSON.stringify({
  check: "initialize+tools/list",
  server: "glosign",
  toolCount: names.length,
  tools: listed.tools.map((tool) => ({
    name: tool.name,
    readOnlyHint: tool.annotations?.readOnlyHint ?? null
  }))
}, null, 2));
await client.close();
if (JSON.stringify(names) !== JSON.stringify(expected)) {
  console.error("tools/list did not match the source tool list");
  console.error(JSON.stringify({ names, expected }, null, 2));
  process.exit(1);
}
