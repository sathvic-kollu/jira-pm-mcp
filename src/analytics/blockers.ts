/**
 * Blocker extraction. The differentiator here is that it does not just list
 * tickets in a "Blocked" status. It fuses several weak signals into one ranked
 * view: the impediment flag, blocked-by links that are still open, a hard
 * "Blocked" status, staleness, and natural-language cues in the comments
 * ("waiting on", "stuck", "dependency"). Comment scanning is why the ADF
 * flattener exists.
 */

import type { Issue } from "../types.js";
import { bullets, heading, plural } from "../format.js";
import { isBlockedStatus } from "./sprintHealth.js";

const STALE_DAYS = 3;

const COMMENT_CUE =
  /\b(blocked|blocker|stuck|waiting on|waiting for|on hold|can'?t proceed|cannot proceed|depends on|dependency|impediment|need(s|ed)? (help|input|sign[- ]?off))\b/i;

export type Severity = "high" | "medium" | "low";

export interface Blocker {
  key: string;
  summary: string;
  assignee?: string;
  status: string;
  severity: Severity;
  signals: string[];
  idleDays: number;
  note?: string; // a short comment snippet that triggered detection
}

export interface BlockerReport {
  total: number;
  high: number;
  medium: number;
  low: number;
  items: Blocker[];
}

function snippet(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function detect(issue: Issue, now: number): Blocker | null {
  if (issue.statusCategory === "done") return null;

  const signals: string[] = [];
  let note: string | undefined;

  if (issue.flagged) signals.push("flagged as impediment");
  if (isBlockedStatus(issue)) signals.push(`status is "${issue.status}"`);

  const openLinks = issue.blockedBy.filter((l) => l.statusCategory !== "done");
  for (const l of openLinks) {
    signals.push(`blocked by ${l.key} (${l.status})`);
  }

  const idleDays = Math.floor((now - Date.parse(issue.updated)) / 86_400_000);
  const stale = issue.statusCategory === "inprogress" && idleDays > STALE_DAYS;
  if (stale) signals.push(`no update in ${idleDays} days`);

  // Newest comment first, so the snippet reflects the latest situation.
  const comments = [...issue.comments].sort(
    (a, b) => Date.parse(b.created) - Date.parse(a.created),
  );
  for (const c of comments) {
    if (COMMENT_CUE.test(c.body)) {
      signals.push("comment mentions a blocker");
      note = snippet(c.body);
      break;
    }
  }

  if (signals.length === 0) return null;

  const hard =
    issue.flagged || isBlockedStatus(issue) || openLinks.length > 0;
  const severity: Severity = hard ? "high" : stale || note ? "medium" : "low";

  return {
    key: issue.key,
    summary: issue.summary,
    assignee: issue.assignee,
    status: issue.status,
    severity,
    signals,
    idleDays: Math.max(0, idleDays),
    note,
  };
}

const RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function computeBlockers(issues: Issue[], now: number): BlockerReport {
  const items = issues
    .filter((i) => !i.subtask)
    .map((i) => detect(i, now))
    .filter((b): b is Blocker => b !== null)
    .sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.idleDays - a.idleDays);

  return {
    total: items.length,
    high: items.filter((b) => b.severity === "high").length,
    medium: items.filter((b) => b.severity === "medium").length,
    low: items.filter((b) => b.severity === "low").length,
    items,
  };
}

const SEV_LABEL: Record<Severity, string> = {
  high: "🔴 High",
  medium: "🟡 Medium",
  low: "⚪ Low",
};

export function formatBlockers(
  report: BlockerReport,
  ctx: { sprintName: string; isDemo: boolean },
): string {
  const lines: string[] = [];
  lines.push(heading(2, `Blockers: ${ctx.sprintName}`));
  if (ctx.isDemo) lines.push("_Demo data. Set Jira credentials for live results._\n");

  if (report.total === 0) {
    lines.push("✅ No blockers detected. Nothing flagged, blocked, stale, or stuck in comments.");
    return lines.join("\n");
  }

  lines.push(
    `**${plural(report.total, "blocker")}**: ${report.high} high, ${report.medium} medium, ${report.low} low.\n`,
  );

  for (const sev of ["high", "medium", "low"] as Severity[]) {
    const group = report.items.filter((b) => b.severity === sev);
    if (group.length === 0) continue;
    lines.push(heading(3, SEV_LABEL[sev]));
    for (const b of group) {
      const who = b.assignee ? ` · ${b.assignee}` : " · unassigned";
      lines.push(`**${b.key}** ${b.summary}${who}`);
      lines.push(bullets(b.signals));
      if (b.note) lines.push(`  > ${b.note}`);
      lines.push("");
    }
  }

  return lines.join("\n").trimEnd();
}
