/**
 * Scope-change detection from the issue changelog.
 *
 * Heuristic and clearly labeled as such: an issue counts as "added mid-sprint"
 * if the Sprint field first lists this sprint at a timestamp meaningfully after
 * the sprint started. Jira records sprint membership in the changelog as
 * comma-separated name lists (toString) and id lists (to), so we match on both.
 * When an issue has no Sprint changelog at all, we fall back to its created date.
 */

import type { Issue, Sprint } from "../types.js";

const ENTER_GRACE_MS = 12 * 3600_000; // ignore churn in the first 12h

export interface ScopeChange {
  usePoints: boolean;
  addedUnits: number;
  addedKeys: string[];
}

function listIncludes(value: string | null | undefined, needle: string): boolean {
  if (!value) return false;
  return value
    .split(",")
    .map((s) => s.trim())
    .includes(needle.trim());
}

function enteredAfterStart(issue: Issue, sprint: Sprint, startMs: number): boolean {
  const sprintEvents = (issue.changelog ?? []).filter((e) =>
    /sprint/i.test(e.field),
  );

  for (const e of sprintEvents) {
    const toHas =
      listIncludes(e.toString, sprint.name) || listIncludes(e.to, String(sprint.id));
    const fromHas =
      listIncludes(e.fromString, sprint.name) ||
      listIncludes(e.from, String(sprint.id));
    if (toHas && !fromHas) {
      return Date.parse(e.timestamp) > startMs + ENTER_GRACE_MS;
    }
  }

  // No sprint-membership history for this issue: fall back to creation time.
  if (sprintEvents.length === 0) {
    return Date.parse(issue.created) > startMs + ENTER_GRACE_MS;
  }
  return false;
}

export function computeScopeChange(
  sprint: Sprint,
  issues: Issue[],
  _storyPointsField: string | null,
): ScopeChange {
  const work = issues.filter((i) => !i.subtask);
  const usePoints = work.some((i) => typeof i.storyPoints === "number");
  const startMs = sprint.startDate ? Date.parse(sprint.startDate) : NaN;

  if (Number.isNaN(startMs)) {
    return { usePoints, addedUnits: 0, addedKeys: [] };
  }

  const added = work.filter((i) => enteredAfterStart(i, sprint, startMs));
  const addedUnits = added.reduce(
    (acc, i) => acc + (usePoints ? i.storyPoints ?? 0 : 1),
    0,
  );

  return { usePoints, addedUnits, addedKeys: added.map((i) => i.key) };
}
