/**
 * Sprint health: the snapshot read of where a sprint stands right now.
 * Pure functions over normalized issues, so the smoke test can assert on the
 * numbers directly. No changelog needed (scope-added is layered in optionally).
 */

import type { Issue, Sprint } from "../types.js";
import { bar, bullets, heading, num, pct, plural } from "../format.js";

const STALE_DAYS = 3;

export type PaceVerdict =
  | "complete"
  | "ahead"
  | "on-track"
  | "at-risk"
  | "behind"
  | "incomplete";

export interface AtRiskItem {
  key: string;
  summary: string;
  assignee?: string;
  reasons: string[];
}

export interface SprintHealth {
  sprintName: string;
  goal?: string;
  state: Sprint["state"];
  unit: "points" | "issues";
  usePoints: boolean;

  daysTotal: number;
  daysElapsed: number;
  daysRemaining: number;
  timeElapsedFraction: number;

  committed: number;
  done: number;
  inProgress: number;
  todo: number;
  completionFraction: number;
  projectedFinalFraction: number;
  projectionReliable: boolean;

  issueCount: number;
  doneIssueCount: number;
  unestimatedCount: number;
  flaggedCount: number;
  blockedCount: number;
  staleCount: number;
  unassignedCount: number;
  scopeAddedUnits?: number;

  verdict: PaceVerdict;
  atRisk: AtRiskItem[];
}

export function isBlockedStatus(issue: Issue): boolean {
  return /block/i.test(issue.status);
}

function isStale(issue: Issue, nowIso: string): boolean {
  if (issue.statusCategory !== "inprogress") return false;
  const days = (Date.parse(nowIso) - Date.parse(issue.updated)) / 86_400_000;
  return days > STALE_DAYS;
}

function weightFn(usePoints: boolean) {
  return (i: Issue) => (usePoints ? i.storyPoints ?? 0 : 1);
}

export function computeSprintHealth(
  sprint: Sprint,
  issues: Issue[],
  opts: { now: number; scopeAddedUnits?: number },
): SprintHealth {
  const nowIso = new Date(opts.now).toISOString();
  // Sub-tasks distort point math (parents already carry the estimate).
  const work = issues.filter((i) => !i.subtask);
  const usePoints = work.some((i) => typeof i.storyPoints === "number");
  const w = weightFn(usePoints);

  const committed = sum(work.map(w));
  const done = sum(work.filter((i) => i.statusCategory === "done").map(w));
  const inProgress = sum(
    work.filter((i) => i.statusCategory === "inprogress").map(w),
  );
  const todo = sum(work.filter((i) => i.statusCategory === "todo").map(w));
  const completionFraction = committed > 0 ? done / committed : 0;

  const daysTotal =
    sprint.startDate && sprint.endDate
      ? Math.max(1, Math.round((Date.parse(sprint.endDate) - Date.parse(sprint.startDate)) / 86_400_000))
      : 0;
  const elapsedRaw = sprint.startDate
    ? Math.round((opts.now - Date.parse(sprint.startDate)) / 86_400_000)
    : 0;
  const daysElapsed = Math.max(0, Math.min(daysTotal, elapsedRaw));
  const daysRemaining = Math.max(0, daysTotal - daysElapsed);
  const timeElapsedFraction =
    sprint.state === "closed"
      ? 1
      : daysTotal > 0
        ? daysElapsed / daysTotal
        : 0;

  const projectedFinalFraction =
    daysElapsed > 0 && sprint.state === "active"
      ? completionFraction * (daysTotal / daysElapsed)
      : completionFraction;
  // The projection divides by elapsed days, so it is noise early on (one ticket
  // closing on day 2 of 14 implies 140%). Only trust it past the first chunk of
  // the sprint, with both a day floor and a fraction floor for short and long
  // sprints alike.
  const projectionReliable =
    sprint.state === "active" && daysElapsed >= 3 && timeElapsedFraction >= 0.25;

  const flaggedCount = work.filter((i) => i.flagged).length;
  const blockedCount = work.filter(
    (i) => i.statusCategory !== "done" && (i.flagged || isBlockedStatus(i) || hasOpenBlocker(i)),
  ).length;
  const staleCount = work.filter((i) => isStale(i, nowIso)).length;
  const unassignedCount = work.filter(
    (i) => i.statusCategory !== "done" && !i.assignee,
  ).length;
  const unestimatedCount = usePoints
    ? work.filter((i) => typeof i.storyPoints !== "number").length
    : 0;

  return {
    sprintName: sprint.name,
    goal: sprint.goal,
    state: sprint.state,
    unit: usePoints ? "points" : "issues",
    usePoints,
    daysTotal,
    daysElapsed,
    daysRemaining,
    timeElapsedFraction,
    committed,
    done,
    inProgress,
    todo,
    completionFraction,
    projectedFinalFraction,
    projectionReliable,
    issueCount: work.length,
    doneIssueCount: work.filter((i) => i.statusCategory === "done").length,
    unestimatedCount,
    flaggedCount,
    blockedCount,
    staleCount,
    unassignedCount,
    scopeAddedUnits: opts.scopeAddedUnits,
    verdict: verdictOf(
      sprint,
      completionFraction,
      timeElapsedFraction,
      projectedFinalFraction,
      projectionReliable,
    ),
    atRisk: collectAtRisk(work, nowIso),
  };
}

function hasOpenBlocker(issue: Issue): boolean {
  return issue.blockedBy.some((l) => l.statusCategory !== "done");
}

function verdictOf(
  sprint: Sprint,
  completion: number,
  timeElapsed: number,
  projectedFinal: number,
  projectionReliable: boolean,
): PaceVerdict {
  if (completion >= 1) return "complete";
  if (sprint.state === "closed") return "incomplete";
  const delta = completion - timeElapsed;
  let verdict: PaceVerdict;
  if (delta >= 0.1) verdict = "ahead";
  else if (delta >= -0.05) verdict = "on-track";
  else if (delta >= -0.2) verdict = "at-risk";
  else verdict = "behind";

  // Pace alone can read "on track" while the projection misses the commitment.
  // Only let the projection escalate the verdict once it is reliable (the
  // early-sprint projection swings too hard on a single ticket).
  if (
    projectionReliable &&
    (verdict === "ahead" || verdict === "on-track") &&
    projectedFinal < 0.9
  ) {
    verdict = "at-risk";
  }
  return verdict;
}

function collectAtRisk(issues: Issue[], nowIso: string): AtRiskItem[] {
  const items: AtRiskItem[] = [];
  for (const i of issues) {
    if (i.statusCategory === "done") continue;
    const reasons: string[] = [];
    if (i.flagged) reasons.push("flagged as impediment");
    if (isBlockedStatus(i)) reasons.push(`status is ${i.status}`);
    for (const l of i.blockedBy) {
      if (l.statusCategory !== "done") reasons.push(`blocked by ${l.key}`);
    }
    if (isStale(i, nowIso)) reasons.push(`no update in ${STALE_DAYS}+ days`);
    if (!i.assignee) reasons.push("unassigned");
    if (reasons.length) {
      items.push({ key: i.key, summary: i.summary, assignee: i.assignee, reasons });
    }
  }
  // Most reasons first = most at risk.
  return items.sort((a, b) => b.reasons.length - a.reasons.length);
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}

// --- Formatting ------------------------------------------------------------

const VERDICT_LABEL: Record<PaceVerdict, string> = {
  complete: "✅ Complete",
  ahead: "🟢 Ahead of pace",
  "on-track": "🟢 On track",
  "at-risk": "🟡 At risk",
  behind: "🔴 Behind",
  incomplete: "🔴 Closed incomplete",
};

export function formatSprintHealth(
  h: SprintHealth,
  ctx: { storyPointsField: string | null; isDemo: boolean },
): string {
  const unitWord = h.unit;
  const lines: string[] = [];

  lines.push(heading(2, `Sprint Health: ${h.sprintName}`));
  if (ctx.isDemo) lines.push("_Demo data. Set Jira credentials for live results._\n");
  if (h.goal) lines.push(`**Goal:** ${h.goal}\n`);

  lines.push(`**Verdict: ${VERDICT_LABEL[h.verdict]}**\n`);

  lines.push(`**Progress** (${num(h.done)} of ${num(h.committed)} ${unitWord})`);
  lines.push("```");
  lines.push(`Work done   ${bar(h.completionFraction)}`);
  if (h.state === "active") {
    lines.push(`Time used   ${bar(h.timeElapsedFraction)}`);
  }
  lines.push("```");

  if (h.state === "active") {
    const dayLine = `Day ${h.daysElapsed} of ${h.daysTotal}, ${plural(h.daysRemaining, "day")} left.`;
    if (!h.projectionReliable) {
      lines.push(`${dayLine} Too early in the sprint for a reliable projection.`);
    } else if (h.projectedFinalFraction >= 1) {
      lines.push(`${dayLine} On pace to complete all committed work.`);
    } else {
      lines.push(
        `${dayLine} At the current rate this sprint finishes around **${pct(h.projectedFinalFraction)}** of committed work.`,
      );
    }
  }
  lines.push("");

  const breakdown: string[] = [
    `Done: ${num(h.done)} ${unitWord} (${h.doneIssueCount} of ${h.issueCount} issues)`,
    `In progress: ${num(h.inProgress)} ${unitWord}`,
    `To do: ${num(h.todo)} ${unitWord}`,
  ];
  if (h.scopeAddedUnits && h.scopeAddedUnits > 0) {
    breakdown.push(`Scope added mid-sprint: +${num(h.scopeAddedUnits)} ${unitWord}`);
  }
  lines.push(heading(3, "Breakdown"));
  lines.push(bullets(breakdown));
  lines.push("");

  const risks: string[] = [];
  if (h.blockedCount) risks.push(`${plural(h.blockedCount, "blocked item")}`);
  if (h.staleCount) risks.push(`${plural(h.staleCount, "stale item")} (no recent update)`);
  if (h.unassignedCount) risks.push(`${plural(h.unassignedCount, "unassigned item")}`);
  if (ctx.storyPointsField && h.unestimatedCount) {
    risks.push(`${plural(h.unestimatedCount, "unestimated item")}`);
  }
  lines.push(heading(3, "Risk signals"));
  lines.push(bullets(risks));
  lines.push("");

  if (h.atRisk.length) {
    lines.push(heading(3, "Items needing attention"));
    lines.push(
      bullets(
        h.atRisk
          .slice(0, 8)
          .map(
            (r) =>
              `**${r.key}** ${r.summary}` +
              `${r.assignee ? ` (${r.assignee})` : ""}: ${r.reasons.join(", ")}`,
          ),
      ),
    );
    if (h.atRisk.length > 8) lines.push(`\n_+ ${h.atRisk.length - 8} more._`);
  }

  if (!h.usePoints) {
    lines.push(
      "\n_No story-point estimates found, so figures are issue counts._",
    );
  }

  return lines.join("\n");
}
