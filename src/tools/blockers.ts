import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { computeBlockers, formatBlockers } from "../analytics/blockers.js";
import { resolveSprint } from "../provider.js";
import { handle, sprintScope, type ToolDeps } from "./util.js";

export function registerBlockers(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    "blocker_report",
    {
      title: "Blocker Report",
      description:
        "Find and rank everything getting in the way in a sprint. Goes beyond the Blocked column: fuses the impediment flag, open 'is blocked by' links, hard Blocked status, stale in-progress tickets, and natural-language cues in comments ('waiting on', 'stuck', 'dependency') into one severity-ranked list. Defaults to the active sprint.",
      inputSchema: sprintScope,
    },
    async ({ boardId, sprintId }) =>
      handle(async () => {
        const { sprint } = await resolveSprint(deps.provider, { boardId, sprintId });
        const issues = await deps.provider.getSprintIssues(sprint.id);
        const report = computeBlockers(issues, Date.now());
        return formatBlockers(report, {
          sprintName: sprint.name,
          isDemo: deps.provider.isDemo,
        });
      }),
  );
}
