import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { computeSprintHealth, formatSprintHealth } from "../analytics/sprintHealth.js";
import { computeScopeChange } from "../analytics/scope.js";
import { resolveSprint } from "../provider.js";
import { handle, sprintScope, type ToolDeps } from "./util.js";

export function registerSprintHealth(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    "sprint_health_summary",
    {
      title: "Sprint Health Summary",
      description:
        "Read of how a sprint is tracking: completion vs time elapsed, a plain-language verdict (on track / at risk / behind), scope added mid-sprint, and the specific items putting the sprint at risk (blocked, stale, unassigned). Defaults to the active sprint. Falls back to issue counts when the team does not estimate in points.",
      inputSchema: sprintScope,
    },
    async ({ boardId, sprintId }) =>
      handle(async () => {
        const { sprint } = await resolveSprint(deps.provider, { boardId, sprintId });
        const withChangelog = await deps.provider.getSprintIssues(sprint.id, {
          withChangelog: true,
        });
        const storyPointsField = await deps.provider.storyPointsFieldName();
        const scope = computeScopeChange(sprint, withChangelog, storyPointsField);
        const health = computeSprintHealth(sprint, withChangelog, {
          now: Date.now(),
          scopeAddedUnits: scope.addedUnits,
        });
        return formatSprintHealth(health, {
          storyPointsField,
          isDemo: deps.provider.isDemo,
        });
      }),
  );
}
