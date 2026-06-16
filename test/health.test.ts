/**
 * Sprint-health verdict and projection tests, especially the early-sprint
 * stability gate. The demo dataset is frozen at day 5 of 14, so these cover the
 * cases it cannot: a day-2 sprint (projection must not fire) and a mid-sprint
 * case where the projection legitimately escalates the verdict.
 *
 * Run with: npx tsx test/health.test.ts
 */

import assert from "node:assert/strict";
import { computeSprintHealth, formatSprintHealth } from "../src/analytics/sprintHealth.js";
import type { Issue, Sprint } from "../src/types.js";

const DAY = 86_400_000;
const NOW = Date.now();

function sprint(elapsedDays: number, totalDays: number): Sprint {
  const start = NOW - elapsedDays * DAY;
  return {
    id: 1,
    name: "Test Sprint",
    state: "active",
    startDate: new Date(start).toISOString(),
    endDate: new Date(start + totalDays * DAY).toISOString(),
  };
}

let n = 0;
function issue(points: number, done: boolean): Issue {
  n++;
  return {
    id: String(n),
    key: `T-${n}`,
    summary: `Item ${n}`,
    type: "Story",
    status: done ? "Done" : "To Do",
    statusCategory: done ? "done" : "todo",
    assignee: "Tester",
    storyPoints: points,
    flagged: false,
    labels: [],
    created: new Date(NOW - 30 * DAY).toISOString(),
    updated: new Date(NOW).toISOString(),
    subtask: false,
    blockedBy: [],
    blocks: [],
    comments: [],
  };
}

// A) Day 2 of 14: one ticket done. Projection (10% * 14/2 = 70%) must NOT fire.
{
  const h = computeSprintHealth(sprint(2, 14), [issue(5, true), ...Array.from({ length: 9 }, () => issue(5, false))], { now: NOW });
  assert.equal(h.projectionReliable, false, "day 2 projection is unreliable");
  assert.equal(h.verdict, "on-track", "early sprint should not be forced at-risk by a noisy projection");
  const out = formatSprintHealth(h, { storyPointsField: "Story Points", isDemo: false });
  assert.match(out, /Too early in the sprint/, "suppresses the projection % when unreliable");
  assert.doesNotMatch(out, /finishes around/, "no projected % printed early");
}

// B) Day 7 of 14, only 10% done: clearly behind on pace.
{
  const h = computeSprintHealth(sprint(7, 14), [issue(5, true), ...Array.from({ length: 9 }, () => issue(5, false))], { now: NOW });
  assert.equal(h.projectionReliable, true, "day 7 projection is reliable");
  assert.equal(h.verdict, "behind");
}

// C) Day 6 of 14, 38% done: on-track by raw pace, but projected < 90% so the
//    reliable projection escalates the verdict to at-risk.
{
  const h = computeSprintHealth(sprint(6, 14), [issue(19, true), issue(31, false)], { now: NOW });
  assert.equal(h.projectionReliable, true);
  assert.ok(h.completionFraction > 0.37 && h.completionFraction < 0.39, "~38% complete");
  assert.equal(h.verdict, "at-risk", "reliable projection under 90% escalates to at-risk");
}

console.log("health.test.ts: all assertions passed ✓");
