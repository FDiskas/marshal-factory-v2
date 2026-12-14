import { type BoardCard, type CardCi, JobId, QuestionId, NO_JOB_SPEND, RepoFullName, type Stage, TurnId } from "@factory/core";
import { describe, expect, test } from "bun:test";
import { statusOf } from "./job-status";
import { boardColumnsOf, cardBeside, groupOf, groupRows, type ListedJob, listGroupsOf, type ListScope, listRowOf, listRowsOf, newJobsOf, rememberCards, takesNewJobs, shownCards, TERMINAL_LIMIT } from "./jobs-model";
import { jobsHref, jobsLocationOf } from "./jobs-url";

const AT = new Date("2026-12-01T12:00:00Z");
let n = 0;
const id = () => JobId.parse(`dashboard:00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`);

const card = (over: Partial<BoardCard> = {}): BoardCard => ({
  id: id(),
  key: "d-key",
  title: "A job",
  harness: "claude",
  model: null,
  repo: RepoFullName.parse("acme/web"),
  stage: "implementing",
  stageAt: AT,
  claimedAt: AT,
  claimTx: "1",
  stageCause: null,
  stageEventId: null,
  dismissedItem: null,
  driver: null,
  attempt: 1,
  spend: NO_JOB_SPEND,
  pr: null,
  live: null,
  attention: null,
  ci: null,
  evidence: null,
  acts: { stage: "implementing", attempt: 1, stopRequested: false, prState: null, decision: null, merging: null, watch: null, retryOpen: false, dismissible: null, turns: 1, live: false, pushing: false, question: false, driver: null, commandOpen: false, commandsUnpushed: 0, sandbox: "none" },
  ...over,
});

const listed = (stage: Stage, archived = false): ListedJob => ({
  id: id(),
  key: "d-key",
  title: `${stage} job`,
  repo: RepoFullName.parse("acme/web"),
  harness: "claude",
  model: null,
  stage,
  archivedAt: archived ? AT : null,
  claimedAt: AT,
  lastActivityAt: AT,
  spend: NO_JOB_SPEND,
});

describe("statusOf", () => {
  test("a question reads Question on both the chip and the card line, never the question's sentence", () => {
    const status = statusOf(card({ stage: "waiting", attention: { kind: "question", id: QuestionId.parse("q:turn_a:pr"), text: "No PR: the turn ran in a scratch workspace.", options: [] } }));
    expect(status).toEqual({ label: "Question", line: "Question", tone: "primary", busy: false });
  });

  test("what needs the owner wins over CI, and CI over the recipe's checks", () => {
    const failedCi: CardCi = { state: "failed", names: ["test"] };
    const evidence = { text: "Checks failed at abc1234 · 1/2 checks", tone: "destructive" } as const;
    expect(statusOf(card({ attention: { kind: "slot" }, ci: failedCi, evidence }))?.label).toBe("Waiting for a slot");
    expect(statusOf(card({ ci: failedCi, evidence }))?.line).toBe("CI failed · test");
    expect(statusOf(card({ evidence }))).toEqual({ label: "Checks failed", line: "Checks failed at abc1234 · 1/2 checks", tone: "error", busy: false });
  });

  test("a running turn with nothing else to say reads Working, and an idle job has no chip", () => {
    expect(statusOf(card({ live: { kind: "start", state: "running", since: AT } }))).toEqual({ label: "Working", line: "Working", tone: "secondary", busy: true });
    expect(statusOf(card())).toBeNull();
  });

  test("a failing or stale recipe check outranks a passing or running CI, since the list chip is the only status", () => {
    const failed = { text: "Checks failed at abc1234 · 1/2 checks", tone: "destructive" } as const;
    const stale = { text: "Not verified at head", tone: "warning" } as const;
    const verified = { text: "Verified at abc1234 · 2/2 checks", tone: "success" } as const;
    expect(statusOf(card({ ci: { state: "passed" }, evidence: failed }))).toEqual({ label: "Checks failed", line: failed.text, tone: "error", busy: false });
    expect(statusOf(card({ ci: { state: "running" }, evidence: stale }))?.label).toBe("Not verified");
    expect(statusOf(card({ ci: { state: "passed" }, evidence: verified }))?.label).toBe("CI passed");
    expect(statusOf(card({ ci: { state: "failed", names: [] }, evidence: failed }))?.label).toBe("CI failed");
  });

  test("a running turn on a job still in Queued reads Starting, so the Queued column never says Working", () => {
    const live = { kind: "start" as const, state: "running" as const, since: AT };
    expect(statusOf(card({ stage: "queued", live }))?.label).toBe("Starting");
    expect(statusOf(card({ stage: "triage", live }))?.label).toBe("Working");
  });

  test("an interrupted turn is a short label, not the sentence", () => {
    expect(statusOf(card({ attention: { kind: "interrupted", turn: TurnId.parse("turn_a") } }))?.line).toBe("Interrupted");
  });
});

describe("the list groups", () => {
  test("waiting comes first, archived last, and rows keep the page's order inside a group", () => {
    const rows = [listed("implementing"), listed("waiting"), listed("failed", true), listed("queued"), listed("merged")].map((job) => listRowOf(job, undefined));
    const groups = groupRows(rows);
    expect(groups.map((g) => g.group)).toEqual(["waiting", "active", "merged", "archived"]);
    expect(groups[1]?.rows.map((r) => r.stage)).toEqual(["implementing", "queued"]);
  });

  test("a job still on the board takes its live stage, so it moves group without a reload", () => {
    const job = listed("implementing");
    const live = card({ id: job.id, stage: "waiting" });
    const row = listRowOf(job, live);
    expect(groupOf(row.stage, row.archived)).toBe("waiting");
  });

  test("a card that leaves the board keeps the row on its last live stage, not the older page read", () => {
    const job = listed("implementing");
    const live = card({ id: job.id, stage: "waiting" });
    const seen = rememberCards(rememberCards(new Map(), [live]), []);
    expect(listRowsOf([job], seen, null).map((row) => row.stage)).toEqual(["waiting"]);
  });

  test("a row whose live card moved out of the filtered stage group leaves the list", () => {
    const moved = listed("implementing");
    const stays = listed("queued");
    const seen = rememberCards(new Map(), [card({ id: moved.id, stage: "waiting" }), card({ id: stays.id, stage: "triage" })]);
    expect(listRowsOf([moved, stays], seen, "active").map((row) => row.id)).toEqual([stays.id]);
    expect(listRowsOf([moved, stays], seen, "waiting").map((row) => row.id)).toEqual([moved.id]);
  });

  test("a filtered page whose rows all moved out of its stage group says so, while an empty read does not", () => {
    const first = listed("implementing");
    const second = listed("queued");
    const seen = rememberCards(new Map(), [card({ id: first.id, stage: "waiting" }), card({ id: second.id, stage: "merged" })]);
    expect(listGroupsOf([first, second], seen, "active")).toEqual({ groups: [], movedOut: true });
    expect(listGroupsOf([], seen, "active")).toEqual({ groups: [], movedOut: false });
    const kept = listGroupsOf([first, second], rememberCards(new Map(), [card({ id: first.id, stage: "waiting" })]), "active");
    expect(kept.movedOut).toBe(false);
    expect(kept.groups.flatMap((g) => g.rows.map((row) => row.id))).toEqual([second.id]);
  });

  test("an archived job stays in Archived whatever its stage", () => {
    expect(groupOf("failed", true)).toBe("archived");
    expect(groupOf("failed", false)).toBe("failed");
  });
});

describe("the list's totals and live jobs", () => {
  const counts = { waiting: 3, active: 40, failed: 1, merged: 0, archived: 0 };
  // The read saw transactions below 100 and 101; 100 was still running, and 105 started after.
  const SNAPSHOT = "100:102:100";
  const everything: ListScope = { group: null, repo: null, harness: null, model: null, source: null, snapshot: SNAPSHOT, takesNew: true };
  const filedLater = (over: Partial<BoardCard> = {}) => card({ claimTx: "105", ...over });

  test("a group counts its jobs over every page, and a live move shifts the count by one", () => {
    const waiting = listed("waiting");
    const active = listed("implementing");
    const read = [waiting, active];
    expect(groupRows(listRowsOf(read, new Map(), null), read, counts).map((g) => [g.group, g.rows.length, g.count])).toEqual([
      ["waiting", 1, 3],
      ["active", 1, 40],
    ]);
    const answered = card({ id: waiting.id, stage: "implementing" });
    const { groups } = listGroupsOf(read, new Map([[waiting.id, answered]]), null, counts);
    expect(groups.map((g) => [g.group, g.rows.length, g.count]), "a group the page shows no row of leaves the list").toEqual([["active", 2, 41]]);
  });

  test("a job filed since the read joins its group at the top, and counts", () => {
    const read = [listed("implementing")];
    const filed = filedLater({ stage: "queued", title: "Filed just now" });
    const added = newJobsOf([filed, filedLater({ id: read[0]!.id })], read, everything);
    expect(added.map((job) => job.id)).toEqual([filed.id]);
    const { groups } = listGroupsOf(read, new Map(), null, counts, added);
    expect(groups[0]).toMatchObject({ group: "active", count: 41 });
    expect(groups[0]!.rows.map((row) => row.title)).toEqual(["Filed just now", "implementing job"]);
  });

  test("new means the read's snapshot did not see the claim: an older job moving into view is not new, an in-flight claim is", () => {
    const older = card({ claimTx: "42", stageAt: new Date(AT.getTime() + 60_000), stage: "waiting" });
    expect(newJobsOf([older], [], everything), "an older job moving into view joins nothing").toEqual([]);
    expect(newJobsOf([card({ claimTx: "101" })], [], everything), "a claim that committed before the read").toEqual([]);
    expect(newJobsOf([card({ claimTx: "100" })], [], everything), "a claim begun before the read but committed after it").toHaveLength(1);
    expect(newJobsOf([filedLater()], [], everything)).toHaveLength(1);
  });

  test("a card with no claim transaction counts as seen, and never joins or breaks the list", () => {
    expect(newJobsOf([card({ claimTx: null }), filedLater()], [], everything)).toHaveLength(1);
  });

  test("jobs filed since join in the list's own order, newest claim then id, whatever the feed order or claim transactions", () => {
    const at = (s: number) => new Date(AT.getTime() + s * 1_000);
    const first = filedLater({ claimTx: "1000", title: "first", claimedAt: at(1), stageAt: at(9) });
    const second = filedLater({ claimTx: "105", title: "second", claimedAt: at(2), stageAt: at(1) });
    const tieLow = filedLater({ id: JobId.parse("dashboard:00000000-0000-4000-8000-0000000000a1"), claimTx: "120", title: "tie a1", claimedAt: at(3) });
    const tieHigh = filedLater({ id: JobId.parse("dashboard:00000000-0000-4000-8000-0000000000b2"), claimTx: "110", title: "tie b2", claimedAt: at(3) });
    expect(newJobsOf([first, tieLow, second, tieHigh], [], everything).map((job) => job.title)).toEqual(["tie b2", "tie a1", "second", "first"]);
  });

  test("a job filed since joins only a list whose filters it matches", () => {
    expect(newJobsOf([filedLater()], [], { ...everything, repo: "acme/api" })).toEqual([]);
    expect(newJobsOf([filedLater()], [], { ...everything, source: "github" })).toEqual([]);
    expect(newJobsOf([filedLater()], [], { ...everything, takesNew: false })).toEqual([]);
    expect(newJobsOf([filedLater()], [], { ...everything, source: "dashboard" })).toHaveLength(1);
  });

  test("a preset period runs up to now and takes new jobs; a custom range ended in the past, or a later page, does not", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    expect(takesNewJobs({ after: null, choice: "7d", period: { to: now } }, now), "a preset ends exactly at the read").toBe(true);
    expect(takesNewJobs({ after: null, choice: "all", period: null }, now)).toBe(true);
    expect(takesNewJobs({ after: null, choice: "custom", period: { to: new Date("2026-12-15T00:00:00Z") } }, now), "a custom range through today").toBe(true);
    expect(takesNewJobs({ after: null, choice: "custom", period: { to: new Date("2026-12-01T00:00:00Z") } }, now)).toBe(false);
    expect(takesNewJobs({ after: { claimedUs: "1", id: "x" }, choice: "7d", period: { to: now } }, now)).toBe(false);
  });
});

describe("the board's column keys", () => {
  const [a1, a2, a3, b1, c1, c2] = ["a1", "a2", "a3", "b1", "c1", "c2"].map((k) => JobId.parse(`dashboard:${k}`)) as [JobId, JobId, JobId, JobId, JobId, JobId];
  const columns = [[a1, a2, a3], [], [b1], [c1, c2]];

  test("step to the next column with a card, keeping the row or taking its last", () => {
    expect(cardBeside(columns, a3, 1)).toBe(b1);
    expect(cardBeside(columns, b1, 1)).toBe(c1);
    expect(cardBeside(columns, c2, -1)).toBe(b1);
    expect(cardBeside(columns, b1, -1)).toBe(a1);
  });

  test("stop at the edges, and start on the first card when nothing is active", () => {
    expect(cardBeside(columns, c1, 1)).toBeNull();
    expect(cardBeside(columns, a1, -1)).toBeNull();
    expect(cardBeside(columns, null, 1)).toBe(a1);
  });
});

describe("the board columns", () => {
  test("filter by repository and agent, and show Failed only while it holds a job", () => {
    const other = card({ repo: RepoFullName.parse("acme/api") });
    const mine = card();
    const columns = boardColumnsOf([other, mine], { repo: "acme/web", harness: null, model: null });
    expect(columns.map((c) => c.stage)).not.toContain("failed");
    expect(columns.flatMap((c) => c.cards.map((x) => x.id))).toEqual([mine.id]);
    expect(boardColumnsOf([card({ stage: "failed" })], { repo: null, harness: null, model: null }).map((c) => c.stage)).toContain("failed");
  });

  test("filter by model, where the agent's default matches only a job with no model", () => {
    const named = card({ harness: "codex", model: "gpt-6.2-sol" });
    const plain = card();
    const ids = (model: Parameters<typeof boardColumnsOf>[1]["model"]) => boardColumnsOf([named, plain], { repo: null, harness: null, model }).flatMap((c) => c.cards.map((x) => x.id));
    expect(ids({ kind: "named", model: "gpt-6.2-sol" })).toEqual([named.id]);
    expect(ids({ kind: "default" })).toEqual([plain.id]);
    expect(ids(null).sort()).toEqual([named.id, plain.id].sort());
  });

  test("Merged shows its newest cards until expanded", () => {
    const merged = Array.from({ length: TERMINAL_LIMIT + 3 }, () => card({ stage: "merged" }));
    const column = boardColumnsOf(merged, { repo: null, harness: null, model: null }).find((c) => c.stage === "merged")!;
    expect(shownCards(column, new Set()).hidden).toBe(3);
    expect(shownCards(column, new Set(["merged"])).cards).toHaveLength(TERMINAL_LIMIT + 3);
  });
});

describe("the jobs URL", () => {
  test("reads the layout and the panel's job, and an unreadable job as none", () => {
    expect(jobsLocationOf({ view: "board", job: "dashboard:00000000-0000-4000-8000-000000000001" })).toEqual({ layout: "board", job: JobId.parse("dashboard:00000000-0000-4000-8000-000000000001") });
    expect(jobsLocationOf({ view: "grid", job: "" })).toEqual({ layout: "list", job: null });
  });

  test("keeps the filters, drops the default layout and the cursor when the layout changes", () => {
    const current = new URLSearchParams("repo=acme%2Fweb&after=abc&view=board");
    expect(jobsHref(current, { layout: "list" })).toBe("/jobs?repo=acme%2Fweb");
    expect(jobsHref(new URLSearchParams("repo=acme%2Fweb"), { job: "dashboard:x" })).toBe("/jobs?repo=acme%2Fweb&job=dashboard%3Ax");
    expect(jobsHref(new URLSearchParams("job=dashboard%3Ax"), { job: null })).toBe("/jobs");
  });
});
