import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { computeSprintHealth } from "../analytics/sprintHealth.js";
import { computeBlockers } from "../analytics/blockers.js";
import { computeScopeChange } from "../analytics/scope.js";
import { computeVelocity, type Velocity } from "../analytics/velocity.js";
import { buildWeeklyStatus } from "../analytics/weeklyStatus.js";
import { resolveBoard, resolveSprint } from "../provider.js";
import { handle, sprintScope, type ToolDeps } from "./util.js";

export function registerWeeklyStatus(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    "weekly_status_note",
    {
      title: "Weekly Status Note",
      description:
        "Generate a stakeholder-ready weekly status note: a single RAG status, a short narrative, what was delivered this week, the top risks and blockers with owners, velocity context, and the focus for next week. Composes sprint health, blockers, and velocity into one note you can send as-is. Defaults to the active sprint.",
      inputSchema: sprintScope,
    },
    async ({ boardId, sprintId }) =>
      handle(async () => {
        const now = Date.now();
        const { sprint, board } = await resolveSprint(deps.provider, { boardId, sprintId });
        const issues = await deps.provider.getSprintIssues(sprint.id, {
          withChangelog: true,
        });
        const storyPointsField = await deps.provider.storyPointsFieldName();

        const scope = computeScopeChange(sprint, issues, storyPointsField);
        const health = computeSprintHealth(sprint, issues, {
          now,
          scopeAddedUnits: scope.addedUnits,
        });
        const blockers = computeBlockers(issues, now);

        // Velocity is best-effort: a single-board demo or a known board lets us
        // add context, but a status note must still render without it.
        let velocity: Velocity | null = null;
        try {
          const targetBoard = board ?? (await resolveBoard(deps.provider));
          const closed = await deps.provider.listSprints(targetBoard.id, ["closed"]);
          const recent = closed.filter((s) => s.id !== sprint.id).slice(0, 5);
          if (recent.length > 0) {
            const data = await Promise.all(
              recent.map(async (s) => ({
                sprint: s,
                issues: await deps.provider.getSprintIssues(s.id),
              })),
            );
            velocity = computeVelocity(data);
          }
        } catch {
          velocity = null;
        }

        return buildWeeklyStatus({
          sprint,
          issues,
          health,
          blockers,
          velocity,
          now,
          isDemo: deps.provider.isDemo,
        });
      }),
  );
}
