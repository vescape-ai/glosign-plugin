import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["mcp/src/main.mjs"],
  bundle: true,
  platform: "node",
  target: "node18",
  format: "esm",
  outfile: "mcp/server.mjs",
  legalComments: "eof",
  banner: {
    js: [
      "#!/usr/bin/env node",
      "/* Self-contained Glosign plugin MCP server.",
      " * Bundles @glosign/sdk@0.1.0-beta.8 (MIT, Glosign/BusinessOn)",
      " * and @modelcontextprotocol/sdk (MIT).",
      " * See NOTICE.",
      " */"
    ].join("\n")
  },
  logLevel: "info"
});
