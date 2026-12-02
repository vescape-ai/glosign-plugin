import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TOOLS, handleTool } from "./tools.mjs";

export function createMcpServer(deps) {
  const server = new McpServer({
    name: "glosign",
    version: "0.1.0"
  });
  for (const tool of TOOLS) {
    server.registerTool(tool.name, {
      description: tool.description,
      inputSchema: tool.inputShape,
      annotations: tool.annotations
    }, async (args) => handleTool(tool.name, args, deps));
  }
  return server;
}
