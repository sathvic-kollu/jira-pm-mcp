import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { computeStandup, formatStandup } from "../analytics/standup.js";
import { resolveSprint } from "../provider.js";
import { handle, sprintScope, type ToolDeps } from "./util.js";

export function registerStandup(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    "standup_generator",
    {
      title: "Daily Standup Generator",
      description:
        "Generate a daily standup, grouped by assignee: what each person finished recently, what they are working on, and what is blocking them. Pasteable straight into Slack. Defaults to the active sprint and a one-day lookback (use sinceDays for Monday standups that cover the weekend).",
      inputSchema: {
        ...sprintScope,
        sinceDays: z
          .number()
          .int()
          .min(1)
          .max(14)
          .optional()
          .describe("Lookback window in days for 'recently done'. Default 1."),
      },
    },
    async ({ boardId, sprintId, sinceDays }) =>
      handle(async () => {
        const { sprint } = await resolveSprint(deps.provider, { boardId, sprintId });
        const issues = await deps.provider.getSprintIssues(sprint.id);
        const standup = computeStandup(issues, { now: Date.now(), sinceDays });
        return formatStandup(standup, {
          sprintName: sprint.name,
          isDemo: deps.provider.isDemo,
        });
      }),
  );
}
