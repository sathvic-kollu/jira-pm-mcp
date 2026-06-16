/**
 * Builds the right data provider from config and resolves which sprint a tool
 * should operate on. Tools never construct providers themselves; they take a
 * JiraDataProvider, which keeps them identical across live and demo modes.
 */

import type { Config } from "./config.js";
import { JiraClient } from "./jira/client.js";
import { MockProvider } from "./jira/mock.js";
import type { Board, JiraDataProvider, Sprint } from "./types.js";

export function createProvider(config: Config): JiraDataProvider {
  if (config.demoMode || !config.credentials) {
    return new MockProvider();
  }
  return new JiraClient(config.credentials, config.storyPointsField);
}

export interface ResolvedSprint {
  sprint: Sprint;
  board?: Board;
}

/** Resolve a single target board from an optional id. */
export async function resolveBoard(
  provider: JiraDataProvider,
  boardId?: number,
): Promise<Board> {
  const boards = await provider.listBoards();
  if (boards.length === 0) {
    throw new Error("No boards found for this Jira account.");
  }
  if (boardId != null) {
    const board = boards.find((b) => b.id === boardId);
    if (!board) throw new Error(`No board found with id ${boardId}.`);
    return board;
  }
  if (boards.length === 1) return boards[0];
  throw new Error(
    `This account has ${boards.length} boards. Pass a boardId (see jira_list_boards).`,
  );
}

/**
 * Resolve the sprint a tool should act on, given optional explicit ids.
 *
 * Priority: explicit sprintId, else the active sprint of the chosen board
 * (or the single board if only one exists), else the most recently closed
 * sprint so the tools still return something useful between sprints.
 */
export async function resolveSprint(
  provider: JiraDataProvider,
  args: { boardId?: number; sprintId?: number },
): Promise<ResolvedSprint> {
  if (args.sprintId != null) {
    const sprint = await provider.getSprint(args.sprintId);
    if (!sprint) throw new Error(`No sprint found with id ${args.sprintId}.`);
    return { sprint };
  }

  const boards = await provider.listBoards();
  if (boards.length === 0) {
    throw new Error(
      "No boards found for this Jira account. Check that the account can see at least one scrum board.",
    );
  }

  let board: Board | undefined;
  if (args.boardId != null) {
    board = boards.find((b) => b.id === args.boardId);
    if (!board) throw new Error(`No board found with id ${args.boardId}.`);
  } else if (boards.length === 1) {
    board = boards[0];
  } else {
    throw new Error(
      `This account has ${boards.length} boards. Pass a boardId (use jira_list_boards to see them) or a sprintId.`,
    );
  }

  const active = await provider.listSprints(board.id, ["active"]);
  if (active.length > 0) return { sprint: active[0], board };

  const closed = await provider.listSprints(board.id, ["closed"]);
  if (closed.length > 0) return { sprint: closed[0], board };

  throw new Error(
    `Board "${board.name}" has no active or closed sprints to analyze.`,
  );
}
