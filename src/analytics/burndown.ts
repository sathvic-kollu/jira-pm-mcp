/**
 * Burndown analysis by replaying the issue changelog.
 *
 * This is a documented APPROXIMATION, not a pixel match to Jira's own chart.
 * For each day it reconstructs, per issue: whether the issue was in the sprint
 * (Sprint field history), its estimate (Story Points history), and whether it
 * was done (status history). Remaining work = sum of estimates for issues that
 * are in-sprint and not-done on that day. The ideal line is a straight burn
 * from the start-of-sprint commitment to zero at the end date.
 *
 * Assumptions, stated plainly because they affect the numbers:
 *  - "Done" is inferred from the status name for past states and from the exact
 *    status category for the present.
 *  - Sub-tasks are excluded (parents carry the estimate).
 *  - Requires changelog access; callers must fetch issues withChangelog: true.
 */

import type { ChangelogEvent, Issue, Sprint } from "../types.js";
import { fmtDate, heading, num, plural } from "../format.js";

const DAY = 86_400_000;
const DONE_NAME = /\b(done|closed|resolved|complete|completed|shipped|deployed)\b/i;

export type BurndownVerdict =
  | "complete"
  | "ahead"
  | "on-pace"
  | "behind"
  | "stalled"
  | "incomplete";

export interface BurndownPoint {
  date: string;
  ideal: number;
  remaining?: number; // undefined for days in the future
}

export interface Burndown {
  unit: "points" | "issues";
  usePoints: boolean;
  daysTotal: number;
  daysElapsed: number;
  daysRemaining: number;
  committedAtStart: number;
  completed: number;
  currentRemaining: number;
  avgDailyBurn: number;
  requiredDailyBurn: number;
  verdict: BurndownVerdict;
  projectedCompletionDate?: string;
  series: BurndownPoint[];
}

function listIncludes(value: string | null | undefined, needle: string): boolean {
  if (!value) return false;
  return value.split(",").map((s) => s.trim()).includes(needle.trim());
}

function eventsFor(issue: Issue, re: RegExp): ChangelogEvent[] {
  return (issue.changelog ?? [])
    .filter((e) => re.test(e.field))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

function pointsAt(issue: Issue, t: number): number {
  const evs = eventsFor(issue, /^story point/i);
  const current = issue.storyPoints ?? 0;
  if (evs.length === 0) return current;
  let value: number | undefined;
  let seen = false;
  for (const e of evs) {
    if (Date.parse(e.timestamp) <= t) {
      value = toNum(e.toString);
      seen = true;
    } else {
      if (!seen) value = toNum(e.fromString); // value before the first change
      break;
    }
  }
  return value ?? current;
}

function doneAt(issue: Issue, t: number): boolean {
  const evs = eventsFor(issue, /^status$/i);
  if (evs.length === 0) return issue.statusCategory === "done";
  const lastTs = Date.parse(evs[evs.length - 1].timestamp);
  if (t >= lastTs) return issue.statusCategory === "done"; // precise for present
  let name = evs[0].fromString ?? "";
  for (const e of evs) {
    if (Date.parse(e.timestamp) <= t) name = e.toString ?? name;
    else break;
  }
  return DONE_NAME.test(name);
}

function inSprintAt(issue: Issue, sprint: Sprint, t: number): boolean {
  const evs = eventsFor(issue, /sprint/i);
  const changes: Array<{ ts: number; present: boolean }> = [];
  for (const e of evs) {
    const toHas = listIncludes(e.toString, sprint.name) || listIncludes(e.to, String(sprint.id));
    const fromHas = listIncludes(e.fromString, sprint.name) || listIncludes(e.from, String(sprint.id));
    if (toHas && !fromHas) changes.push({ ts: Date.parse(e.timestamp), present: true });
    else if (fromHas && !toHas) changes.push({ ts: Date.parse(e.timestamp), present: false });
  }
  if (changes.length === 0) return true; // in the current set, no history => assume present
  let state = !changes[0].present; // state before the first recorded change
  for (const c of changes) {
    if (c.ts <= t) state = c.present;
    else break;
  }
  return state;
}

function toNum(v: unknown): number | undefined {
  if (v == null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function computeBurndown(
  sprint: Sprint,
  issues: Issue[],
  now: number,
): Burndown {
  const work = issues.filter((i) => !i.subtask);
  const usePoints = work.some((i) => typeof i.storyPoints === "number");
  const weightAt = (i: Issue, t: number) => (usePoints ? pointsAt(i, t) : 1);

  const startMs = sprint.startDate ? Date.parse(sprint.startDate) : now;
  const endMs = sprint.endDate ? Date.parse(sprint.endDate) : now;
  const daysTotal = Math.max(1, Math.round((endMs - startMs) / DAY));
  const completeMs = sprint.completeDate ? Date.parse(sprint.completeDate) : undefined;
  const asOf = sprint.state === "closed" ? completeMs ?? endMs : Math.min(now, endMs);
  const daysElapsed = Math.max(0, Math.min(daysTotal, Math.round((asOf - startMs) / DAY)));
  const daysRemaining = Math.max(0, daysTotal - daysElapsed);

  const remainingAt = (t: number) =>
    work.reduce(
      (acc, i) => acc + (inSprintAt(i, sprint, t) && !doneAt(i, t) ? weightAt(i, t) : 0),
      0,
    );

  const committedAtStart = remainingAt(startMs);
  const currentRemaining = remainingAt(asOf);
  const completed =
    work.reduce(
      (acc, i) => acc + (inSprintAt(i, sprint, asOf) && doneAt(i, asOf) ? weightAt(i, asOf) : 0),
      0,
    );

  const series: BurndownPoint[] = [];
  for (let d = 0; d <= daysTotal; d++) {
    const t = startMs + d * DAY;
    const ideal = committedAtStart * (1 - d / daysTotal);
    const remaining = t <= asOf + DAY / 2 ? remainingAt(t) : undefined;
    series.push({ date: new Date(t).toISOString(), ideal, remaining });
  }

  const avgDailyBurn = completed / Math.max(1, daysElapsed);
  const requiredDailyBurn =
    daysRemaining > 0 ? currentRemaining / daysRemaining : currentRemaining;

  let verdict: BurndownVerdict;
  let projectedCompletionDate: string | undefined;
  if (currentRemaining <= 0) {
    verdict = sprint.state === "closed" ? "complete" : "complete";
  } else if (sprint.state === "closed") {
    verdict = "incomplete";
  } else if (avgDailyBurn <= 0) {
    verdict = "stalled";
  } else {
    const daysToZero = currentRemaining / avgDailyBurn;
    projectedCompletionDate = new Date(now + daysToZero * DAY).toISOString();
    if (daysToZero <= daysRemaining * 0.8) verdict = "ahead";
    else if (daysToZero <= daysRemaining) verdict = "on-pace";
    else verdict = "behind";
  }

  return {
    unit: usePoints ? "points" : "issues",
    usePoints,
    daysTotal,
    daysElapsed,
    daysRemaining,
    committedAtStart,
    completed,
    currentRemaining,
    avgDailyBurn,
    requiredDailyBurn,
    verdict,
    projectedCompletionDate,
    series,
  };
}

const SPARK = "▁▂▃▄▅▆▇█";

function sparkline(values: number[]): string {
  const max = Math.max(1, ...values);
  return values
    .map((v) => SPARK[Math.min(SPARK.length - 1, Math.round((v / max) * (SPARK.length - 1)))])
    .join("");
}

const VERDICT_LABEL: Record<BurndownVerdict, string> = {
  complete: "✅ Complete",
  ahead: "🟢 Ahead of the ideal burn",
  "on-pace": "🟢 On pace to finish",
  behind: "🟡 Behind the ideal burn",
  stalled: "🔴 Stalled (nothing burning down)",
  incomplete: "🔴 Closed with work remaining",
};

export function formatBurndown(
  b: Burndown,
  ctx: { sprintName: string; isDemo: boolean },
): string {
  const u = b.unit;
  const lines: string[] = [];
  lines.push(heading(2, `Burndown: ${ctx.sprintName}`));
  if (ctx.isDemo) lines.push("_Demo data. Set Jira credentials for live results._");
  lines.push("_Reconstructed from the changelog. Treat as a close approximation._\n");

  lines.push(`**${VERDICT_LABEL[b.verdict]}**\n`);

  const actual = b.series.filter((p) => p.remaining !== undefined);
  if (actual.length >= 2) {
    lines.push("```");
    lines.push(`Remaining ${u}: ${sparkline(actual.map((p) => p.remaining!))}`);
    lines.push(
      `             ${fmtDate(actual[0].date)}${" ".repeat(Math.max(1, actual.length - 8))}${fmtDate(actual[actual.length - 1].date)}`,
    );
    lines.push("```");
  }

  lines.push(`Committed at start: **${num(b.committedAtStart)} ${u}**`);
  lines.push(`Completed so far: **${num(b.completed)} ${u}**`);
  lines.push(`Remaining: **${num(b.currentRemaining)} ${u}**`);
  lines.push("");
  lines.push(
    `Day ${b.daysElapsed} of ${b.daysTotal}. Burning **${num(b.avgDailyBurn)} ${u}/day**, ` +
      `need **${num(b.requiredDailyBurn)} ${u}/day** to finish on time.`,
  );

  if (b.projectedCompletionDate && b.verdict !== "complete") {
    const overrun = Date.parse(b.projectedCompletionDate) - Date.parse(b.series[b.series.length - 1].date);
    const overDays = Math.round(overrun / DAY);
    const tail =
      overDays > 0
        ? ` (about ${plural(overDays, "day")} past the end date)`
        : " (on or before the end date)";
    lines.push(`Projected completion: **${fmtDate(b.projectedCompletionDate)}**${tail}.`);
  }

  if (!b.usePoints) lines.push("\n_No story-point estimates found, so the burndown counts issues._");

  return lines.join("\n");
}
