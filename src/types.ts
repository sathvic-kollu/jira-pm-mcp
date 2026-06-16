/**
 * Normalized domain types.
 *
 * Everything downstream of the data provider (analytics, tools, formatting)
 * speaks these types only. The real Jira client and the demo provider both
 * produce them, so no analytics code knows or cares where the data came from.
 */

export type SprintState = "active" | "closed" | "future";

/** Jira groups every status into one of three lanes. We normalize to these. */
export type StatusCategory = "todo" | "inprogress" | "done" | "unknown";

export interface Board {
  id: number;
  name: string;
  type: string; // "scrum" | "kanban" | ...
  projectKey?: string;
  projectName?: string;
}

export interface Sprint {
  id: number;
  name: string;
  state: SprintState;
  boardId?: number;
  startDate?: string; // ISO 8601
  endDate?: string; // ISO 8601
  completeDate?: string; // ISO 8601, set when closed
  goal?: string;
}

export interface IssueLink {
  key: string;
  summary?: string;
  status: string;
  statusCategory: StatusCategory;
}

export interface Comment {
  author?: string;
  created: string; // ISO 8601
  /** Plain text, already flattened from Atlassian Document Format. */
  body: string;
}

export interface ChangelogEvent {
  timestamp: string; // ISO 8601
  author?: string;
  field: string; // human field name, e.g. "status", "Story Points", "Sprint"
  fieldId?: string;
  from?: string | null;
  fromString?: string | null;
  to?: string | null;
  toString?: string | null;
}

export interface Issue {
  id: string;
  key: string;
  summary: string;
  type: string; // "Story" | "Bug" | "Task" | ...
  status: string; // raw status name, e.g. "In Review"
  statusCategory: StatusCategory;
  assignee?: string; // display name
  assigneeId?: string;
  reporter?: string;
  /** undefined when the team does not estimate the issue in points. */
  storyPoints?: number;
  flagged: boolean; // impediment flag set in Jira
  labels: string[];
  priority?: string;
  created: string; // ISO 8601
  updated: string; // ISO 8601
  resolutionDate?: string; // ISO 8601
  parentKey?: string;
  subtask: boolean;
  blockedBy: IssueLink[];
  blocks: IssueLink[];
  comments: Comment[];
  changelog?: ChangelogEvent[]; // populated only when requested
}

/**
 * The single seam between data sources and everything else.
 * Implemented by the live Jira client and by the demo provider.
 */
export interface JiraDataProvider {
  /** True when serving synthetic data (no credentials configured). */
  readonly isDemo: boolean;

  /** Display name of the detected story-points field, or null if none. */
  storyPointsFieldName(): Promise<string | null>;

  listBoards(): Promise<Board[]>;

  /** Sprints for a board, optionally filtered by state. Newest first. */
  listSprints(boardId: number, states?: SprintState[]): Promise<Sprint[]>;

  getSprint(sprintId: number): Promise<Sprint | null>;

  getSprintIssues(
    sprintId: number,
    opts?: { withChangelog?: boolean },
  ): Promise<Issue[]>;
}
