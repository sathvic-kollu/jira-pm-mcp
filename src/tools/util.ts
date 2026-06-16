/**
 * Shared helpers for tool handlers: consistent result shaping and a single
 * place where errors become a friendly, non-crashing tool response.
 */

import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Config } from "../config.js";
import type { JiraDataProvider } from "../types.js";

/** Everything a tool handler needs, injected once at registration. */
export interface ToolDeps {
  provider: JiraDataProvider;
  config: Config;
}

export function text(s: string): CallToolResult {
  return { content: [{ type: "text", text: s }] };
}

/** Run a handler, turning any thrown error into a clean tool error result. */
export async function handle(
  fn: () => Promise<string>,
): Promise<CallToolResult> {
  try {
    return text(await fn());
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `⚠️ ${message}` }],
      isError: true,
    };
  }
}

/** Input shape shared by every sprint-scoped tool. */
export const sprintScope = {
  boardId: z
    .number()
    .int()
    .optional()
    .describe(
      "Board id. Optional when the account has a single board. Use jira_list_boards to find ids.",
    ),
  sprintId: z
    .number()
    .int()
    .optional()
    .describe(
      "Sprint id. Optional: defaults to the active sprint (or the most recent closed one).",
    ),
};
