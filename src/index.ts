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
import { printHelp, runCheck, runDemo } from "./demo.js";
import type { ToolDeps } from "./tools/util.js";

export const SERVER_NAME = "jira-pm-mcp";
export const SERVER_VERSION = "0.1.1";

export function buildServer(deps: ToolDeps): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });
  registerAllTools(server, deps);
  return server;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return;
  }
  if (args.includes("--demo") || args.includes("demo")) {
    await runDemo();
    return;
  }
  if (args.includes("--check") || args.includes("check")) {
    await runCheck();
    return;
  }

  const config = loadConfig();
  const provider = createProvider(config);
  const server = buildServer({ provider, config });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Logs must go to stderr; stdout is the MCP protocol channel.
  console.error(`${SERVER_NAME} v${SERVER_VERSION} running in ${describeConfig(config)}`);

  // If a person ran this directly in a terminal (stdin is a TTY, so no MCP
  // client is driving it), tell them what to do instead of appearing to hang.
  if (process.stdin.isTTY) {
    console.error(
      "\nThis is an MCP server. It is now waiting for a client on stdin.\n" +
        "To see sample output instead, run:  npx jira-pm-mcp --demo\n" +
        "To use it, add it to an MCP client (Claude Desktop, Cursor, Cline):\n" +
        "  https://github.com/sathvic-kollu/jira-pm-mcp\n" +
        "Press Ctrl+C to exit.",
    );
  }
}

main().catch((err) => {
  console.error("Fatal error starting jira-pm-mcp:", err);
  process.exit(1);
});
