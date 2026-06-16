#!/usr/bin/env node
/**
 * jira-pm-mcp entry point.
 *
 * A Model Context Protocol server that exposes a project-manager's reading of
 * Jira (sprint health, burndown, standups, blockers, status notes) over stdio.
 * Runs in demo mode automatically when no Jira credentials are configured.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { describeConfig, loadConfig } from "./config.js";
import { createProvider } from "./provider.js";
import { registerAllTools } from "./tools/registry.js";
import type { ToolDeps } from "./tools/util.js";

export const SERVER_NAME = "jira-pm-mcp";
export const SERVER_VERSION = "0.1.0";

export function buildServer(deps: ToolDeps): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });
  registerAllTools(server, deps);
  return server;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const provider = createProvider(config);
  const server = buildServer({ provider, config });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Logs must go to stderr; stdout is the MCP protocol channel.
  console.error(`${SERVER_NAME} v${SERVER_VERSION} running in ${describeConfig(config)}`);
}

main().catch((err) => {
  console.error("Fatal error starting jira-pm-mcp:", err);
  process.exit(1);
});
