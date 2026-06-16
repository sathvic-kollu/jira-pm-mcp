import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { computeVelocity, formatVelocity } from "../analytics/velocity.js";
import { resolveBoard } from "../provider.js";
import { handle, type ToolDeps } from "./util.js";

export function registerVelocity(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    "velocity_trends",
    {
      title: "Velocity Trends",
      description:
        "Velocity across recent closed sprints: committed vs completed per sprint, average velocity, commitment accuracy, predictability (how consistent the team is), the trend, and a recommended commitment for the next sprint. Pass a boardId if the account has more than one board.",
      inputSchema: {
        boardId: z
          .number()
          .int()
          .optional()
          .describe("Board id. Optional when the account has a single board."),
        count: z
          .number()
          .int()
          .min(2)
          .max(20)
          .optional()
          .describe("How many recent closed sprints to analyze. Default 5."),
      },
    },
    async ({ boardId, count }) =>
      handle(async () => {
        const board = await resolveBoard(deps.provider, boardId);
        const closed = await deps.provider.listSprints(board.id, ["closed"]);
        const recent = closed.slice(0, count ?? 5);
        if (recent.length === 0) {
          return `No closed sprints found for board "${board.name}".`;
        }
        const data = await Promise.all(
          recent.map(async (sprint) => ({
            sprint,
            issues: await deps.provider.getSprintIssues(sprint.id),
          })),
        );
        const velocity = computeVelocity(data);
        return formatVelocity(velocity, {
          boardName: board.name,
          isDemo: deps.provider.isDemo,
        });
      }),
  );
}
