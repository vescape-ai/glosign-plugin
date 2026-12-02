import path from "node:path";
import { pathToFileURL } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createGlosignClient } from "@glosign/sdk/client";
import { readApiKey } from "./key.mjs";
import { createMcpServer } from "./server.mjs";

export function createRuntime(env = process.env) {
  const key = readApiKey(env);
  if (!key.ok) {
    return { ok: false, message: key.message };
  }
  const server = createMcpServer({
    env,
    createClient(apiKey) {
      return createGlosignClient({ apiKey });
    }
  });
  return { ok: true, server };
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

if (isDirectRun()) {
  const runtime = createRuntime(process.env);
  if (!runtime.ok) {
    console.error(runtime.message);
    process.exit(1);
  }
  const transport = new StdioServerTransport();
  await runtime.server.connect(transport);
  console.error("glosign mcp server started");
}
