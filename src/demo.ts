/**
 * `--demo` mode: render every tool against the synthetic dataset and print to
 * stdout, then exit. This is what makes `npx jira-pm-mcp --demo` show real
 * value in a plain terminal, instead of starting a stdio server that silently
 * waits for an MCP client.
 */

import { MockProvider } from "./jira/mock.js";
import { createProvider, resolveBoard, resolveSprint } from "./provider.js";
import { describeConfig, loadConfig } from "./config.js";
import { computeScopeChange } from "./analytics/scope.js";
import { computeSprintHealth, formatSprintHealth } from "./analytics/sprintHealth.js";
import { computeBlockers, formatBlockers } from "./analytics/blockers.js";
import { computeStandup, formatStandup } from "./analytics/standup.js";
import { computeBurndown, formatBurndown } from "./analytics/burndown.js";
import { computeVelocity, formatVelocity } from "./analytics/velocity.js";
import { buildWeeklyStatus } from "./analytics/weeklyStatus.js";

function divider(title: string): string {
  const bar = "=".repeat(66);
  return `\n${bar}\n  ${title}\n${bar}`;
}

export async function runDemo(): Promise<void> {
  const now = Date.now();
  const provider = new MockProvider(now);
  const spf = await provider.storyPointsFieldName();
  const { sprint } = await resolveSprint(provider, {});
  const board = await resolveBoard(provider);
  const issues = await provider.getSprintIssues(sprint.id, { withChangelog: true });
  const ctx = { sprintName: sprint.name, isDemo: true };

  const out: string[] = [];
  out.push("jira-pm-mcp demo. Synthetic Jira data, no credentials needed.");
  out.push("This is the output your AI assistant gets back from each tool.");

  const scope = computeScopeChange(sprint, issues, spf);
  const health = computeSprintHealth(sprint, issues, {
    now,
    scopeAddedUnits: scope.addedUnits,
  });
  out.push(divider("sprint_health_summary"));
  out.push(formatSprintHealth(health, { storyPointsField: spf, isDemo: true }));

  const blockers = computeBlockers(issues, now);
  out.push(divider("blocker_report"));
  out.push(formatBlockers(blockers, ctx));

  out.push(divider("standup_generator"));
  out.push(formatStandup(computeStandup(issues, { now }), ctx));

  out.push(divider("burndown_analysis"));
  out.push(formatBurndown(computeBurndown(sprint, issues, now), ctx));

  const closed = await provider.listSprints(board.id, ["closed"]);
  const data = [];
  for (const s of closed.slice(0, 5)) {
    data.push({ sprint: s, issues: await provider.getSprintIssues(s.id) });
  }
  const velocity = computeVelocity(data);
  out.push(divider("velocity_trends"));
  out.push(formatVelocity(velocity, { boardName: board.name, isDemo: true }));

  out.push(divider("weekly_status_note"));
  out.push(
    buildWeeklyStatus({ sprint, issues, health, blockers, velocity, now, isDemo: true }),
  );

  out.push("\n" + "-".repeat(66));
  out.push("Next steps:");
  out.push("  Connect your Jira: set JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN.");
  out.push("  Use it in Claude Desktop, Cursor, Cline, and other MCP clients.");
  out.push("  Docs: https://github.com/sathvic-kollu/jira-pm-mcp");

  console.log(out.join("\n"));
}

/**
 * `--check` mode: verify a live Jira connection end to end. This is the one
 * command that exercises the real Jira client, so run it once against your site
 * before relying on the server in a client.
 */
export async function runCheck(): Promise<void> {
  const config = loadConfig();
  if (config.demoMode) {
    console.log("No Jira credentials configured, so there is nothing to check.");
    console.log("Set JIRA_BASE_URL, JIRA_EMAIL, and JIRA_API_TOKEN, then run --check again.");
    console.log("To see sample output on demo data instead, run: jira-pm-mcp --demo");
    return;
  }

  console.log(`Checking ${describeConfig(config)} ...`);
  const provider = createProvider(config);
  try {
    const boards = await provider.listBoards();
    console.log(`  boards visible: ${boards.length}`);
    const spf = await provider.storyPointsFieldName();
    console.log(`  story points field: ${spf ?? "none detected (will use issue counts)"}`);
    const { sprint } = await resolveSprint(provider, {});
    console.log(`  target sprint: ${sprint.name} (id ${sprint.id}, ${sprint.state})`);
    const issues = await provider.getSprintIssues(sprint.id);
    console.log(`  issues in that sprint: ${issues.length}`);
    console.log("\nLive connection OK. jira-pm-mcp is ready to use with your Jira.");
  } catch (err) {
    console.error("\nLive check FAILED:");
    console.error("  " + (err instanceof Error ? err.message : String(err)));
    console.error(
      "\nCommon causes: wrong JIRA_BASE_URL, an expired or wrong API token,\n" +
        "or the account cannot see any scrum board. Fix and run --check again.",
    );
    process.exitCode = 1;
  }
}

export function printHelp(): void {
  console.log(
    [
      "jira-pm-mcp. A Jira MCP server built for project managers.",
      "",
      "Usage:",
      "  jira-pm-mcp            Start the MCP server on stdio (for an MCP client).",
      "  jira-pm-mcp --demo     Print sample output for every tool, then exit.",
      "  jira-pm-mcp --check    Verify a live Jira connection (needs credentials).",
      "  jira-pm-mcp --help     Show this help.",
      "",
      "Configure live Jira with JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN.",
      "With no credentials set, the server runs on built-in demo data.",
      "Docs: https://github.com/sathvic-kollu/jira-pm-mcp",
    ].join("\n"),
  );
}
