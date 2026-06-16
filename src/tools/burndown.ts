import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { computeBurndown, formatBurndown } from "../analytics/burndown.js";
import { resolveSprint } from "../provider.js";
import { handle, sprintScope, type ToolDeps } from "./util.js";

export function registerBurndown(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    "burndown_analysis",
    {
      title: "Burndown Analysis",
      description:
        "Reconstruct the sprint burndown from the changelog: remaining work per day vs the ideal line, daily burn rate vs the rate needed to finish, and a projected completion date. This is a close approximation built from issue history, not a copy of Jira's chart. Defaults to the active sprint.",
      inputSchema: sprintScope,
    },
    async ({ boardId, sprintId }) =>
      handle(async () => {
        const { sprint } = await resolveSprint(deps.provider, { boardId, sprintId });
        const issues = await deps.provider.getSprintIssues(sprint.id, {
          withChangelog: true,
        });
        const burndown = computeBurndown(sprint, issues, Date.now());
        return formatBurndown(burndown, {
          sprintName: sprint.name,
          isDemo: deps.provider.isDemo,
        });
      }),
  );
}
