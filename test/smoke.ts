/**
 * Logic smoke test: run every analytic over the demo dataset and print the
 * rendered output. Fast (no build, no process spawn) and the easiest way to
 * eyeball that the numbers and narratives make sense.
 *
 * Run with: npm run smoke
 */

import { MockProvider } from "../src/jira/mock.js";
import { resolveBoard, resolveSprint } from "../src/provider.js";
import { computeScopeChange } from "../src/analytics/scope.js";
import { computeSprintHealth, formatSprintHealth } from "../src/analytics/sprintHealth.js";
import { computeBlockers, formatBlockers } from "../src/analytics/blockers.js";
import { computeStandup, formatStandup } from "../src/analytics/standup.js";
import { computeBurndown, formatBurndown } from "../src/analytics/burndown.js";
import { computeVelocity, formatVelocity } from "../src/analytics/velocity.js";
import { buildWeeklyStatus } from "../src/analytics/weeklyStatus.js";

function divider(title: string) {
  console.log(`\n${"=".repeat(72)}\n  ${title}\n${"=".repeat(72)}`);
}

async function main() {
  const now = Date.now();
  const provider = new MockProvider(now);
  const spf = await provider.storyPointsFieldName();
  const { sprint } = await resolveSprint(provider, {});
  const board = await resolveBoard(provider);
  const issues = await provider.getSprintIssues(sprint.id, { withChangelog: true });
  const ctx = { sprintName: sprint.name, isDemo: true };

  divider("sprint_health_summary");
  const scope = computeScopeChange(sprint, issues, spf);
  const health = computeSprintHealth(sprint, issues, { now, scopeAddedUnits: scope.addedUnits });
  console.log(formatSprintHealth(health, { storyPointsField: spf, isDemo: true }));

  divider("blocker_report");
  const blockers = computeBlockers(issues, now);
  console.log(formatBlockers(blockers, ctx));

  divider("standup_generator");
  console.log(formatStandup(computeStandup(issues, { now }), ctx));

  divider("burndown_analysis");
  console.log(formatBurndown(computeBurndown(sprint, issues, now), ctx));

  divider("velocity_trends");
  const closed = await provider.listSprints(board.id, ["closed"]);
  const data = await Promise.all(
    closed.slice(0, 5).map(async (s) => ({
      sprint: s,
      issues: await provider.getSprintIssues(s.id),
    })),
  );
  const velocity = computeVelocity(data);
  console.log(formatVelocity(velocity, { boardName: board.name, isDemo: true }));

  divider("weekly_status_note");
  console.log(
    buildWeeklyStatus({ sprint, issues, health, blockers, velocity, now, isDemo: true }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
