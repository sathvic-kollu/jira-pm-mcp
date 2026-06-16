import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolDeps } from "./util.js";
import { registerSprintHealth } from "./sprintHealth.js";
import { registerBlockers } from "./blockers.js";
import { registerStandup } from "./standup.js";
import { registerBurndown } from "./burndown.js";
import { registerVelocity } from "./velocity.js";
import { registerWeeklyStatus } from "./weeklyStatus.js";
import { registerListTools } from "./list.js";

/** Wire every tool onto the server. One place to see the full tool surface. */
export function registerAllTools(server: McpServer, deps: ToolDeps): void {
  registerSprintHealth(server, deps);
  registerBlockers(server, deps);
  registerStandup(server, deps);
  registerBurndown(server, deps);
  registerVelocity(server, deps);
  registerWeeklyStatus(server, deps);
  registerListTools(server, deps);
}
