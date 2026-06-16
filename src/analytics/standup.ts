/**
 * Daily standup generator, grouped by assignee.
 *
 * Deliberately does NOT replay the changelog. "What changed since yesterday" is
 * derived from the resolution date and the updated timestamp inside a lookback
 * window plus the current status. That is robust and matches how a PM actually
 * reads the board the morning of standup.
 */

import type { Issue } from "../types.js";
import { heading } from "../format.js";
import { isBlockedStatus } from "./sprintHealth.js";

export interface IssueRef {
  key: string;
  summary: string;
  status: string;
}

export interface PersonStandup {
  name: string;
  doneRecently: IssueRef[];
  inProgress: IssueRef[];
  blockers: IssueRef[];
}

export interface Standup {
  sinceDays: number;
  people: PersonStandup[];
  unassignedInProgress: IssueRef[];
}

const ref = (i: Issue): IssueRef => ({ key: i.key, summary: i.summary, status: i.status });

function isBlocked(i: Issue): boolean {
  return (
    i.flagged ||
    isBlockedStatus(i) ||
    i.blockedBy.some((l) => l.statusCategory !== "done")
  );
}

function changedWithin(i: Issue, now: number, sinceDays: number): boolean {
  const windowMs = sinceDays * 86_400_000;
  const ts = i.resolutionDate ?? i.updated;
  return now - Date.parse(ts) <= windowMs;
}

export function computeStandup(
  issues: Issue[],
  opts: { now: number; sinceDays?: number },
): Standup {
  const sinceDays = opts.sinceDays ?? 1;
  const work = issues.filter((i) => !i.subtask);

  const names = [
    ...new Set(work.map((i) => i.assignee).filter((a): a is string => !!a)),
  ].sort();

  const people: PersonStandup[] = names.map((name) => {
    const mine = work.filter((i) => i.assignee === name);
    return {
      name,
      doneRecently: mine
        .filter(
          (i) =>
            i.statusCategory === "done" && changedWithin(i, opts.now, sinceDays),
        )
        .map(ref),
      inProgress: mine
        .filter((i) => i.statusCategory === "inprogress" && !isBlocked(i))
        .map(ref),
      blockers: mine.filter((i) => i.statusCategory !== "done" && isBlocked(i)).map(ref),
    };
  });

  return {
    sinceDays,
    people,
    unassignedInProgress: work
      .filter((i) => !i.assignee && i.statusCategory === "inprogress")
      .map(ref),
  };
}

function line(label: string, refs: IssueRef[]): string {
  if (refs.length === 0) return `- ${label}: none`;
  return `- ${label}: ${refs.map((r) => `${r.key} (${r.summary})`).join("; ")}`;
}

export function formatStandup(
  s: Standup,
  ctx: { sprintName: string; isDemo: boolean },
): string {
  const window = s.sinceDays === 1 ? "since yesterday" : `last ${s.sinceDays} days`;
  const lines: string[] = [];
  lines.push(heading(2, `Daily Standup: ${ctx.sprintName}`));
  if (ctx.isDemo) lines.push("_Demo data. Set Jira credentials for live results._");
  lines.push(`_Activity ${window}._\n`);

  for (const p of s.people) {
    const quiet =
      p.doneRecently.length === 0 &&
      p.inProgress.length === 0 &&
      p.blockers.length === 0;
    lines.push(`**${p.name}**`);
    if (quiet) {
      lines.push("- No recent activity");
    } else {
      lines.push(line("Done", p.doneRecently));
      lines.push(line("Working on", p.inProgress));
      if (p.blockers.length) lines.push(line("⚠️ Blocked", p.blockers));
    }
    lines.push("");
  }

  if (s.unassignedInProgress.length) {
    lines.push(heading(3, "Unassigned but in progress"));
    lines.push(
      s.unassignedInProgress.map((r) => `- ${r.key} (${r.summary})`).join("\n"),
    );
  }

  return lines.join("\n").trimEnd();
}
