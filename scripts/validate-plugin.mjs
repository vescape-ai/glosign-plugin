import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

const PLUGIN_SCHEMA_URL = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const MCP_SCHEMA_URL = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

async function loadSchema(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`schema fetch failed ${response.status} ${url}`);
  }
  return response.json();
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export async function validateManifests() {
  const plugin = readJson("plugin.json");
  const mcp = readJson("mcp.json");
  const mcpCursor = readJson("mcp.cursor.json");
  const cursor = readJson(".cursor-plugin/plugin.json");
  const codex = readJson(".codex-plugin/plugin.json");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const pluginSchema = await loadSchema(PLUGIN_SCHEMA_URL);
  const mcpSchema = await loadSchema(MCP_SCHEMA_URL);
  const validatePlugin = ajv.compile(pluginSchema);
  const validateMcp = ajv.compile(mcpSchema);
  const errors = [];
  if (!validatePlugin(plugin)) {
    errors.push(`plugin.json: ${ajv.errorsText(validatePlugin.errors)}`);
  }
  if (!validateMcp(mcp)) {
    errors.push(`mcp.json: ${ajv.errorsText(validateMcp.errors)}`);
  }
  if (!validateMcp(mcpCursor)) {
    errors.push(`mcp.cursor.json: ${ajv.errorsText(validateMcp.errors)}`);
  }
  if (Object.hasOwn(plugin, "displayName")) {
    errors.push("plugin.json must not put displayName at the root");
  }
  const displayName = plugin.extensions?.["com.cursor.plugin"]?.displayName;
  if (displayName !== "글로싸인 전자계약 (@glosign/sdk wrap)") {
    errors.push(`unexpected displayName: ${displayName}`);
  }
  if (cursor.displayName !== displayName) {
    errors.push("cursor manifest displayName drifted from the agent extension");
  }
  if (cursor.mcpServers !== "./mcp.cursor.json") {
    errors.push('.cursor-plugin/plugin.json mcpServers must point to "./mcp.cursor.json"');
  }
  if (codex.name !== plugin.name || codex.version !== plugin.version) {
    errors.push(".codex-plugin/plugin.json name/version drifted from plugin.json");
  }
  for (const text of [plugin.description, cursor.description, codex.description]) {
    for (const word of ["@glosign/sdk", "글로싸인", "비즈니스온", "MIT"]) {
      if (!text.includes(word)) {
        errors.push(`description missing ${word}`);
      }
    }
  }
  const variable = plugin.extensions?.["com.cursor.plugin"]?.variables?.properties?.GLOSIGN_API_KEY;
  const cursorVariable = cursor.variables?.properties?.GLOSIGN_API_KEY;
  if (!variable || !cursorVariable || variable.default !== undefined || cursorVariable.default !== undefined) {
    errors.push("GLOSIGN_API_KEY must be declared with no default");
  }
  const required = plugin.extensions?.["com.cursor.plugin"]?.variables?.required;
  const cursorRequired = cursor.variables?.required;
  if (!Array.isArray(required) || !required.includes("GLOSIGN_API_KEY") || !Array.isArray(cursorRequired) || !cursorRequired.includes("GLOSIGN_API_KEY")) {
    errors.push("GLOSIGN_API_KEY must be required");
  }
  const server = mcp.mcpServers?.glosign;
  if (server?.type !== "stdio" || server.command !== "node") {
    errors.push("mcp.json server must be stdio node");
  }
  if (JSON.stringify(server?.args) !== JSON.stringify(["${PLUGIN_ROOT}/mcp/server.mjs"])) {
    errors.push("mcp.json args must use PLUGIN_ROOT");
  }
  const mcpText = JSON.stringify(mcp);
  if (mcpText.includes("${CURSOR_PLUGIN_ROOT}") || mcpText.includes("${PLUGIN_DATA}")) {
    errors.push("mcp.json must not use CURSOR_PLUGIN_ROOT or PLUGIN_DATA");
  }
  if (server?.env?.GLOSIGN_API_KEY !== "${GLOSIGN_API_KEY}") {
    errors.push("mcp.json env must pass only ${GLOSIGN_API_KEY}");
  }
  const cursorServer = mcpCursor.mcpServers?.glosign;
  if (cursorServer?.type !== "stdio" || cursorServer.command !== "node") {
    errors.push("mcp.cursor.json server must be stdio node");
  }
  if (JSON.stringify(cursorServer?.args) !== JSON.stringify(["${CURSOR_PLUGIN_ROOT}/mcp/server.mjs"])) {
    errors.push("mcp.cursor.json args must use CURSOR_PLUGIN_ROOT");
  }
  const mcpCursorText = JSON.stringify(mcpCursor);
  if (mcpCursorText.includes("${PLUGIN_ROOT}") || mcpCursorText.includes("${PLUGIN_DATA}")) {
    errors.push("mcp.cursor.json must not use PLUGIN_ROOT or PLUGIN_DATA");
  }
  if (cursorServer?.env?.GLOSIGN_API_KEY !== "${GLOSIGN_API_KEY}") {
    errors.push("mcp.cursor.json env must pass only ${GLOSIGN_API_KEY}");
  }
  const codexServer = codex.mcpServers?.glosign;
  if (codexServer?.command !== "node") {
    errors.push(".codex-plugin/plugin.json server command must be node");
  }
  if (JSON.stringify(codexServer?.args) !== JSON.stringify(["${PLUGIN_ROOT}/mcp/server.mjs"])) {
    errors.push(".codex-plugin/plugin.json args must use PLUGIN_ROOT");
  }
  if (JSON.stringify(codexServer?.env_vars) !== JSON.stringify(["GLOSIGN_API_KEY"])) {
    errors.push('.codex-plugin/plugin.json env_vars must be ["GLOSIGN_API_KEY"]');
  }
  return errors;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const errors = await validateManifests();
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(error);
    }
    process.exit(1);
  }
  console.log("plugin.json and mcp.json match the Agent Plugins 1.0.0 schemas");
}
