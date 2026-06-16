import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { fmtDate, heading, table } from "../format.js";
import { handle, type ToolDeps } from "./util.js";
import type { SprintState } from "../types.js";

export function registerListTools(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    "jira_list_boards",
    {
      title: "List Boards",
      description:
        "List the Jira boards this account can see, with their ids. Use the id with the other tools when the account has more than one board.",
      inputSchema: {},
    },
    async () =>
      handle(async () => {
        const boards = await deps.provider.listBoards();
        if (boards.length === 0) return "No boards found for this account.";
        const rows = boards.map((b) => [
          String(b.id),
          b.name,
          b.type,
          b.projectKey ?? "-",
        ]);
        return `${heading(2, "Boards")}\n\n${table(["id", "name", "type", "project"], rows)}`;
      }),
  );

  server.registerTool(
    "jira_list_sprints",
    {
      title: "List Sprints",
      description:
        "List sprints for a board with their ids, state, and dates. Pass a boardId when the account has multiple boards. Optionally filter by state.",
      inputSchema: {
        boardId: z
          .number()
          .int()
          .optional()
          .describe("Board id. Optional when the account has a single board."),
        state: z
          .enum(["active", "closed", "future"])
          .optional()
          .describe("Filter by sprint state."),
      },
    },
    async ({ boardId, state }) =>
      handle(async () => {
        let targetBoard = boardId;
        if (targetBoard == null) {
          const boards = await deps.provider.listBoards();
          if (boards.length === 0) return "No boards found for this account.";
          if (boards.length > 1) {
            return "This account has multiple boards. Pass a boardId (see jira_list_boards).";
          }
          targetBoard = boards[0].id;
        }

        const states = state ? ([state] as SprintState[]) : undefined;
        const sprints = await deps.provider.listSprints(targetBoard, states);
        if (sprints.length === 0) return "No sprints found for this board.";

        const rows = sprints.map((s) => [
          String(s.id),
          s.name,
          s.state,
          `${fmtDate(s.startDate)} → ${fmtDate(s.endDate)}`,
        ]);
        return `${heading(2, "Sprints")}\n\n${table(["id", "name", "state", "dates"], rows)}`;
      }),
  );
}
