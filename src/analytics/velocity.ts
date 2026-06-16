/**
 * Velocity and predictability across recent closed sprints.
 *
 * Approximation, stated plainly: "committed" is the full set of work that ended
 * up in the sprint and "completed" is the done portion of it. (Jira's own chart
 * uses commitment at the moment the sprint started; reconstructing that for many
 * historical sprints is expensive, so this is the practical, slightly
 * conservative version.) Predictability is the coefficient of variation of
 * completed velocity: lower means more reliable sprint-over-sprint.
 */

import type { Issue, Sprint } from "../types.js";
import { heading, num, pct, table } from "../format.js";

export interface VelocitySprint {
  id: number;
  name: string;
  committed: number;
  completed: number;
  completionFraction: number;
}

export type Predictability = "high" | "medium" | "low" | "n/a";
export type Trend = "improving" | "declining" | "steady" | "n/a";

export interface Velocity {
  unit: "points" | "issues";
  usePoints: boolean;
  sprints: VelocitySprint[]; // oldest -> newest
  averageVelocity: number;
  averageCommitted: number;
  commitmentAccuracy: number; // completed / committed, averaged across sprints
  predictability: Predictability;
  coefficientOfVariation: number;
  trend: Trend;
  recommendedCommitment: number;
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}

function mean(xs: number[]): number {
  return xs.length ? sum(xs) / xs.length : 0;
}

function stddev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}

export function computeVelocity(
  data: Array<{ sprint: Sprint; issues: Issue[] }>,
): Velocity {
  const ordered = [...data].sort(
    (a, b) =>
      Date.parse(a.sprint.completeDate ?? a.sprint.endDate ?? "") -
      Date.parse(b.sprint.completeDate ?? b.sprint.endDate ?? ""),
  );

  const usePoints = ordered.some(({ issues }) =>
    issues.some((i) => typeof i.storyPoints === "number"),
  );
  const weight = (i: Issue) => (usePoints ? i.storyPoints ?? 0 : 1);

  const sprints: VelocitySprint[] = ordered.map(({ sprint, issues }) => {
    const work = issues.filter((i) => !i.subtask);
    const committed = sum(work.map(weight));
    const completed = sum(
      work.filter((i) => i.statusCategory === "done").map(weight),
    );
    return {
      id: sprint.id,
      name: sprint.name,
      committed,
      completed,
      completionFraction: committed > 0 ? completed / committed : 0,
    };
  });

  const velocities = sprints.map((s) => s.completed);
  const averageVelocity = mean(velocities);
  const averageCommitted = mean(sprints.map((s) => s.committed));
  const commitmentAccuracy = mean(sprints.map((s) => s.completionFraction));

  const cv = averageVelocity > 0 ? stddev(velocities) / averageVelocity : 0;
  const predictability: Predictability =
    sprints.length < 2 ? "n/a" : cv < 0.15 ? "high" : cv < 0.3 ? "medium" : "low";

  let trend: Trend = "n/a";
  if (sprints.length >= 2) {
    const half = Math.floor(velocities.length / 2) || 1;
    const older = mean(velocities.slice(0, half));
    const newer = mean(velocities.slice(-half));
    const delta = older > 0 ? (newer - older) / older : 0;
    trend = delta > 0.1 ? "improving" : delta < -0.1 ? "declining" : "steady";
  }

  // Recommend planning to the average completed velocity, the predictable number.
  const recommendedCommitment = Math.round(averageVelocity);

  return {
    unit: usePoints ? "points" : "issues",
    usePoints,
    sprints,
    averageVelocity,
    averageCommitted,
    commitmentAccuracy,
    predictability,
    coefficientOfVariation: cv,
    trend,
    recommendedCommitment,
  };
}

const PRED_LABEL: Record<Predictability, string> = {
  high: "🟢 High",
  medium: "🟡 Medium",
  low: "🔴 Low",
  "n/a": "n/a (need at least 2 sprints)",
};

const TREND_LABEL: Record<Trend, string> = {
  improving: "📈 Improving",
  declining: "📉 Declining",
  steady: "➡️ Steady",
  "n/a": "n/a",
};

export function formatVelocity(
  v: Velocity,
  ctx: { boardName: string; isDemo: boolean },
): string {
  const u = v.unit;
  const lines: string[] = [];
  lines.push(heading(2, `Velocity: ${ctx.boardName}`));
  if (ctx.isDemo) lines.push("_Demo data. Set Jira credentials for live results._\n");

  if (v.sprints.length === 0) {
    lines.push("No closed sprints found to measure velocity.");
    return lines.join("\n");
  }

  const rows = v.sprints.map((s) => [
    s.name,
    num(s.committed),
    num(s.completed),
    pct(s.completionFraction),
  ]);
  lines.push(table([`Sprint`, `Committed (${u})`, `Completed (${u})`, "Done"], rows));
  lines.push("");

  lines.push(`**Average velocity:** ${num(v.averageVelocity)} ${u}/sprint`);
  lines.push(`**Commitment accuracy:** ${pct(v.commitmentAccuracy)} of committed work completed`);
  lines.push(`**Predictability:** ${PRED_LABEL[v.predictability]} (variation ${pct(v.coefficientOfVariation)})`);
  lines.push(`**Trend:** ${TREND_LABEL[v.trend]}`);
  lines.push("");
  lines.push(
    `**Planning guide:** commit around **${num(v.recommendedCommitment)} ${u}** next sprint to match your delivered average.`,
  );

  if (!v.usePoints) lines.push("\n_No story-point estimates found, so velocity counts issues._");

  return lines.join("\n");
}
