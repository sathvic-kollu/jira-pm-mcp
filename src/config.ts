/**
 * Configuration resolved from environment variables.
 *
 * Design choice: the server NEVER hard-fails on missing credentials. If the
 * Jira connection details are absent (or JIRA_DEMO_MODE=true), it transparently
 * runs in demo mode against synthetic data. This makes `npx jira-pm-mcp`
 * produce real output in seconds with zero setup, which matters for adoption.
 */

export interface JiraCredentials {
  baseUrl: string;
  email: string;
  apiToken: string;
}

export interface Config {
  demoMode: boolean;
  credentials?: JiraCredentials;
  /** Explicit story-points custom field id, e.g. "customfield_10016". */
  storyPointsField?: string;
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const baseUrl = clean(env.JIRA_BASE_URL)?.replace(/\/+$/, "");
  const email = clean(env.JIRA_EMAIL);
  const apiToken = clean(env.JIRA_API_TOKEN);
  const storyPointsField = clean(env.JIRA_STORY_POINTS_FIELD);
  const forceDemo = clean(env.JIRA_DEMO_MODE)?.toLowerCase() === "true";

  const hasCreds = Boolean(baseUrl && email && apiToken);

  if (forceDemo || !hasCreds) {
    return { demoMode: true, storyPointsField };
  }

  return {
    demoMode: false,
    storyPointsField,
    credentials: { baseUrl: baseUrl!, email: email!, apiToken: apiToken! },
  };
}

/** One-line human summary of how the server is configured, for logs. */
export function describeConfig(config: Config): string {
  if (config.demoMode) {
    return "demo mode (synthetic data, no Jira credentials configured)";
  }
  const host = config.credentials!.baseUrl.replace(/^https?:\/\//, "");
  return `live mode against ${host} as ${config.credentials!.email}`;
}
