/**
 * Weekly status note: the stakeholder-facing composition of the other reads.
 *
 * This is the tool a PM actually ships on a Friday. It folds sprint health,
 * blockers, and velocity into a short narrative with a single RAG status,
 * what got done this week, what is at risk, and the focus for next week. It
 * derives only light extras (this-week completions); the heavy lifting is done
 * by the analytics it is handed.
 */

import type { Issue, Sprint } from "../types.js";
import type { SprintHealth } from "./sprintHealth.js";
import type { BlockerReport } from "./blockers.js";
import type { Velocity } from "./velocity.js";
import { bullets, fmtDate, heading, num, pct, plural } from "../format.js";

const WEEK_MS = 7 * 86_400_000;

type Rag = "green" | "amber" | "red";

const RAG_LABEL: Record<Rag, string> = {
  green: "🟢 Green: on track",
  amber: "🟡 Amber: needs attention",
  red: "🔴 Red: at risk",
};

function ragOf(health: SprintHealth, blockers: BlockerReport): Rag {
  if (health.verdict === "behind" || health.verdict === "incomplete" || blockers.high >= 3) {
    return "red";
  }
  if (health.verdict === "at-risk" || blockers.high >= 1) return "amber";
  return "green";
}

export interface WeeklyStatusInput {
  sprint: Sprint;
  issues: Issue[];
  health: SprintHealth;
  blockers: BlockerReport;
  velocity: Velocity | null;
  now: number;
  isDemo: boolean;
}

export function buildWeeklyStatus(input: WeeklyStatusInput): string {
  const { sprint, issues, health, blockers, velocity, now, isDemo } = input;
  const u = health.unit;
  const weight = (i: Issue) => (health.usePoints ? i.storyPoints ?? 0 : 1);

  const completedThisWeek = issues
    .filter((i) => !i.subtask && i.statusCategory === "done")
    .filter((i) => now - Date.parse(i.resolutionDate ?? i.updated) <= WEEK_MS)
    .sort((a, b) => weight(b) - weight(a));
  const completedUnits = completedThisWeek.reduce((acc, i) => acc + weight(i), 0);

  const rag = ragOf(health, blockers);
  const lines: string[] = [];

  lines.push(heading(1, `Weekly Status: ${sprint.name}`));
  if (isDemo) lines.push("_Demo data. Set Jira credentials for live results._");
  lines.push(`_Week of ${fmtDate(new Date(now).toISOString())}_\n`);
  lines.push(`**Overall: ${RAG_LABEL[rag]}**\n`);

  // Narrative summary.
  const summary: string[] = [];
  summary.push(
    `The sprint is ${pct(health.completionFraction)} complete by ${u} with ` +
      `${plural(health.daysRemaining, "day")} left (${pct(health.timeElapsedFraction)} of the time used).`,
  );
  if (health.state === "active" && health.projectionReliable) {
    summary.push(
      health.projectedFinalFraction >= 1
        ? "At the current rate it lands all committed work."
        : `At the current rate it lands around ${pct(health.projectedFinalFraction)} of committed work.`,
    );
  }
  if (blockers.total > 0) {
    summary.push(
      `${plural(blockers.high, "high-severity blocker")} and ${blockers.medium} medium need attention.`,
    );
  } else {
    summary.push("No active blockers.");
  }
  lines.push(summary.join(" "));
  lines.push("");

  // Progress.
  lines.push(heading(2, "Progress"));
  const progress: string[] = [
    `Completed this week: ${num(completedUnits)} ${u} across ${plural(completedThisWeek.length, "issue")}`,
    `In progress: ${num(health.inProgress)} ${u}`,
    `Remaining: ${num(health.todo + health.inProgress)} ${u}`,
  ];
  if (health.scopeAddedUnits && health.scopeAddedUnits > 0) {
    progress.push(`Scope added mid-sprint: +${num(health.scopeAddedUnits)} ${u}`);
  }
  lines.push(bullets(progress));
  if (completedThisWeek.length) {
    lines.push("\nKey items delivered:");
    lines.push(
      bullets(
        completedThisWeek.slice(0, 5).map((i) => `${i.key} ${i.summary}`),
      ),
    );
  }
  lines.push("");

  // Risks & blockers.
  lines.push(heading(2, "Risks and blockers"));
  if (blockers.total === 0) {
    lines.push("None this week.");
  } else {
    lines.push(
      bullets(
        blockers.items
          .slice(0, 4)
          .map(
            (b) =>
              `**${b.key}** ${b.summary}${b.assignee ? ` (${b.assignee})` : ""}: ${b.signals[0]}`,
          ),
      ),
    );
  }
  lines.push("");

  // Velocity context.
  if (velocity && velocity.sprints.length > 0) {
    lines.push(heading(2, "Velocity context"));
    lines.push(
      `Team averages **${num(velocity.averageVelocity)} ${velocity.unit}/sprint** ` +
        `(${velocity.predictability} predictability, trend ${velocity.trend}).`,
    );
    lines.push("");
  }

  // Next week.
  lines.push(heading(2, "Focus next week"));
  const next: string[] = [];
  if (blockers.high > 0) {
    const keys = blockers.items
      .filter((b) => b.severity === "high")
      .slice(0, 3)
      .map((b) => b.key)
      .join(", ");
    next.push(`Clear ${plural(blockers.high, "high-severity blocker")} (${keys}).`);
  }
  if (health.inProgress > 0) {
    next.push(`Drive the ${num(health.inProgress)} ${u} in progress to done.`);
  }
  if (health.unassignedCount > 0) {
    next.push(`Assign ${plural(health.unassignedCount, "unowned item")}.`);
  }
  if (next.length === 0) next.push("Hold the line and close out remaining work.");
  lines.push(bullets(next));

  return lines.join("\n");
}
