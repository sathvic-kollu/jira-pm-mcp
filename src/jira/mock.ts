/**
 * Demo data provider. Serves a realistic, self-consistent Jira dataset so the
 * server produces meaningful output with zero credentials. Dates are anchored
 * to the current day so the "active" sprint always looks live.
 *
 * The numbers are tuned to tell a believable story: a sprint that is slightly
 * behind, with scope added mid-sprint, two real blockers, a stale ticket, and
 * an unassigned item, on top of four closed sprints of velocity history.
 */

import type {
  Board,
  ChangelogEvent,
  Issue,
  IssueLink,
  JiraDataProvider,
  Sprint,
  SprintState,
  StatusCategory,
} from "../types.js";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

const ST: Record<string, { status: string; statusCategory: StatusCategory }> = {
  todo: { status: "To Do", statusCategory: "todo" },
  prog: { status: "In Progress", statusCategory: "inprogress" },
  review: { status: "In Review", statusCategory: "inprogress" },
  blocked: { status: "Blocked", statusCategory: "inprogress" },
  done: { status: "Done", statusCategory: "done" },
};

const BOARD: Board = {
  id: 1,
  name: "Mobile Banking Board",
  type: "scrum",
  projectKey: "MBANK",
  projectName: "Mobile Banking",
};

interface DemoData {
  sprints: Sprint[];
  issuesBySprint: Map<number, Issue[]>;
}

function statusEvent(ts: number, from: keyof typeof ST, to: keyof typeof ST): ChangelogEvent {
  return {
    timestamp: iso(ts),
    field: "status",
    fromString: ST[from].status,
    toString: ST[to].status,
  };
}

function buildDemoData(now: number): DemoData {
  const sprints: Sprint[] = [];
  const issuesBySprint = new Map<number, Issue[]>();

  // --- Active sprint -------------------------------------------------------
  const start = now - 5 * DAY;
  const end = now + 9 * DAY; // 14-day sprint, day 5 of 14
  const active: Sprint = {
    id: 24,
    name: "MBANK Sprint 24",
    state: "active",
    boardId: 1,
    startDate: iso(start),
    endDate: iso(end),
    goal: "Ship biometric login and clear the card-dispute backlog.",
  };
  sprints.push(active);

  const link = (key: string, summary: string, st: keyof typeof ST): IssueLink => ({
    key,
    summary,
    status: ST[st].status,
    statusCategory: ST[st].statusCategory,
  });

  const mk = (i: Partial<Issue> & { key: string; summary: string }): Issue => ({
    id: i.key.replace(/\D/g, ""),
    type: "Story",
    status: ST.todo.status,
    statusCategory: "todo",
    flagged: false,
    labels: [],
    reporter: "Priya Nair",
    created: iso(start),
    updated: iso(now - 6 * 3600_000),
    subtask: false,
    blockedBy: [],
    blocks: [],
    comments: [],
    ...i,
  });

  const activeIssues: Issue[] = [
    mk({
      key: "MBANK-101",
      summary: "Implement Face ID enrollment flow",
      assignee: "Priya Nair",
      storyPoints: 5,
      ...ST.done,
      resolutionDate: iso(start + 3 * DAY),
      changelog: [statusEvent(start + DAY, "todo", "prog"), statusEvent(start + 3 * DAY, "prog", "done")],
    }),
    mk({
      key: "MBANK-102",
      summary: "Backend: biometric token exchange endpoint",
      assignee: "Arjun Rao",
      storyPoints: 8,
      ...ST.done,
      resolutionDate: iso(start + 4 * DAY),
      changelog: [statusEvent(start + DAY, "todo", "prog"), statusEvent(start + 4 * DAY, "prog", "done")],
    }),
    mk({
      key: "MBANK-103",
      summary: "Fix card dispute status not refreshing",
      type: "Bug",
      assignee: "Wei Chen",
      storyPoints: 3,
      priority: "High",
      ...ST.done,
      resolutionDate: iso(start + 2 * DAY),
      changelog: [statusEvent(start + DAY, "todo", "prog"), statusEvent(start + 2 * DAY, "prog", "done")],
    }),
    mk({
      key: "MBANK-104",
      summary: "Card dispute detail screen redesign",
      assignee: "Sofia Alvarez",
      storyPoints: 5,
      ...ST.prog,
      changelog: [statusEvent(start + 2 * DAY, "todo", "prog")],
    }),
    mk({
      key: "MBANK-105",
      summary: "Transaction history pagination",
      assignee: "Daniel Kim",
      storyPoints: 8,
      ...ST.prog,
      updated: iso(now - 4 * DAY), // untouched 4 days -> stale
      changelog: [statusEvent(start + DAY, "todo", "prog")],
    }),
    mk({
      key: "MBANK-106",
      summary: "Accessibility pass on login screen",
      assignee: "Priya Nair",
      storyPoints: 3,
      ...ST.review,
      changelog: [
        statusEvent(start + 2 * DAY, "todo", "prog"),
        statusEvent(now - 1 * DAY, "prog", "review"),
      ],
    }),
    mk({
      key: "MBANK-107",
      summary: "Integrate vendor fraud-scoring API",
      assignee: "Arjun Rao",
      storyPoints: 5,
      flagged: true,
      ...ST.blocked,
      labels: ["dependency"],
      blockedBy: [link("MBANK-201", "Provision vendor sandbox credentials", "prog")],
      comments: [
        {
          author: "Arjun Rao",
          created: iso(now - 2 * DAY),
          body: "Blocked on vendor API credentials. Waiting on the infra team to provision the sandbox before I can test.",
        },
      ],
      changelog: [statusEvent(start + 2 * DAY, "todo", "blocked")],
    }),
    mk({
      key: "MBANK-108",
      summary: "Empty-state copy for dispute list",
      type: "Bug",
      assignee: "Wei Chen",
      storyPoints: 2,
      ...ST.todo,
    }),
    mk({
      key: "MBANK-109",
      summary: "Add statements export to PDF",
      assignee: "Sofia Alvarez",
      storyPoints: 8,
      ...ST.todo,
      created: iso(start + 3 * DAY), // pulled in mid-sprint
      changelog: [
        { timestamp: iso(start + 3 * DAY), field: "Sprint", toString: "MBANK Sprint 24" },
      ],
    }),
    mk({
      key: "MBANK-110",
      summary: "Localize error messages (es-MX)",
      assignee: undefined, // unassigned -> risk
      storyPoints: 5,
      ...ST.todo,
    }),
    mk({
      key: "MBANK-111",
      summary: "Push notification for dispute resolution",
      assignee: "Daniel Kim",
      storyPoints: 3,
      flagged: true,
      ...ST.blocked,
      comments: [
        {
          author: "Daniel Kim",
          created: iso(now - 1 * DAY),
          body: "Stuck. Dependency on MBANK-205 (notification service upgrade) is not merged yet.",
        },
      ],
      changelog: [statusEvent(now - 2 * DAY, "prog", "blocked")],
    }),
    mk({
      key: "MBANK-112",
      summary: "Analytics events for login funnel",
      type: "Task",
      assignee: "Priya Nair",
      storyPoints: 2,
      ...ST.done,
      resolutionDate: iso(start + 5 * DAY),
      changelog: [
        { timestamp: iso(start + 2 * DAY), field: "Story Points", fromString: "1", toString: "2" },
        statusEvent(start + 4 * DAY, "todo", "prog"),
        statusEvent(start + 5 * DAY, "prog", "done"),
      ],
    }),
  ];
  issuesBySprint.set(24, activeIssues);

  // --- Closed sprints for velocity history ---------------------------------
  const closed: Array<[number, string, number, number, number]> = [
    // id, name, endDaysAgo, committedPts, completedPts
    [23, "MBANK Sprint 23", 9, 52, 50],
    [22, "MBANK Sprint 22", 23, 48, 40],
    [21, "MBANK Sprint 21", 37, 55, 52],
    [20, "MBANK Sprint 20", 51, 50, 45],
  ];
  for (const [id, name, endDaysAgo, committed, completed] of closed) {
    const sEnd = now - endDaysAgo * DAY;
    const sStart = sEnd - 14 * DAY;
    sprints.push({
      id,
      name,
      state: "closed",
      boardId: 1,
      startDate: iso(sStart),
      endDate: iso(sEnd),
      completeDate: iso(sEnd),
    });
    issuesBySprint.set(id, buildClosedIssues(id, sStart, sEnd, committed, completed));
  }

  return { sprints, issuesBySprint };
}

/** Split a point total into believable issues (done ones sum to completed). */
function buildClosedIssues(
  sprintId: number,
  start: number,
  end: number,
  committed: number,
  completed: number,
): Issue[] {
  const issues: Issue[] = [];
  let n = 1;
  const add = (points: number, done: boolean) => {
    const key = `MBANK-${sprintId}${String(n).padStart(2, "0")}`;
    issues.push({
      id: `${sprintId}${n}`,
      key,
      summary: done ? `Delivered item ${n}` : `Carried-over item ${n}`,
      type: n % 4 === 0 ? "Bug" : "Story",
      status: done ? ST.done.status : ST.todo.status,
      statusCategory: done ? "done" : "todo",
      assignee: ["Priya Nair", "Arjun Rao", "Wei Chen", "Sofia Alvarez", "Daniel Kim"][n % 5],
      storyPoints: points,
      flagged: false,
      labels: [],
      created: iso(start),
      updated: iso(end),
      resolutionDate: done ? iso(end - DAY) : undefined,
      subtask: false,
      blockedBy: [],
      blocks: [],
      comments: [],
    });
    n++;
  };
  chunk(completed).forEach((p) => add(p, true));
  chunk(committed - completed).forEach((p) => add(p, false));
  return issues;
}

function chunk(total: number): number[] {
  const sizes = [8, 5, 3, 2];
  const out: number[] = [];
  let remaining = total;
  let i = 0;
  while (remaining > 0) {
    const s = Math.min(sizes[i % sizes.length], remaining);
    out.push(s);
    remaining -= s;
    i++;
  }
  return out;
}

export class MockProvider implements JiraDataProvider {
  readonly isDemo = true;
  private readonly data: DemoData;

  constructor(now: number = Date.now()) {
    this.data = buildDemoData(now);
  }

  async storyPointsFieldName(): Promise<string | null> {
    return "Story Points";
  }

  async listBoards(): Promise<Board[]> {
    return [BOARD];
  }

  async listSprints(boardId: number, states?: SprintState[]): Promise<Sprint[]> {
    if (boardId !== BOARD.id) return [];
    let s = [...this.data.sprints];
    if (states?.length) s = s.filter((x) => states.includes(x.state));
    return s;
  }

  async getSprint(sprintId: number): Promise<Sprint | null> {
    return this.data.sprints.find((s) => s.id === sprintId) ?? null;
  }

  async getSprintIssues(
    sprintId: number,
    opts?: { withChangelog?: boolean },
  ): Promise<Issue[]> {
    const issues = this.data.issuesBySprint.get(sprintId) ?? [];
    // Mirror the live client: only expose changelog when explicitly requested.
    return issues.map((i) => ({
      ...i,
      changelog: opts?.withChangelog ? i.changelog : undefined,
    }));
  }
}
