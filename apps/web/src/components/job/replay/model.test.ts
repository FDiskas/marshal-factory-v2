import { RepoFullName, type TurnId } from "@factory/core";
import type { FeedEvent } from "@factory/db";
import { describe, expect, test } from "bun:test";
import { EMPTY_VIEW, foldFeed, type PathStage, type TimelineItem, walkPath, withOlder } from "../../../live/timeline";
import { prBadgeOf } from "./run-replay";
import { entriesOf, planOf, traceOf } from "./model";

const walk = (items: readonly TimelineItem[]): PathStage[] => items.reduce(walkPath, ["queued"]);

const T0 = 1_700_000_000_000;
const TURN = "turn_a" as TurnId;
const TURN_2 = "turn_b" as TurnId;
let seq = 0;
const at = (s: number) => ({ key: `100-${++seq}`, at: new Date(T0 + s * 1000).toISOString() });
const metering = { kind: "not_metered" } as const;

const queued = (s: number): TimelineItem => ({ ...at(s), kind: "queued", title: "Add hello.txt", repo: "acme/web" });
const requested = (s: number, turn = TURN, n = 1): TimelineItem => ({ ...at(s), kind: "turn", turn, n, mark: { phase: "requested", prompt: "Add hello.txt" } });
const ended = (s: number, turn = TURN, n = 1, outcome: "done" | "failed_agent" = "done"): TimelineItem => ({ ...at(s), kind: "turn", turn, n, mark: { phase: "ended", outcome, text: outcome, metering } });
const report = (s: number, stage: "implementing" | "verifying"): TimelineItem => ({ ...at(s), kind: "report", turn: TURN, report: { stage, summary: `Now ${stage}` } });
const tool = (s: number, done: number | null, status: "running" | "completed" | "failed" = done === null ? "running" : "completed"): TimelineItem => ({
  ...at(s),
  kind: "tool",
  turn: TURN,
  callId: `call-${seq}`,
  title: `tool ${seq}`,
  toolKind: "execute",
  status,
  input: "ls",
  output: null,
  diffs: [],
  endedAt: done === null ? null : new Date(T0 + done * 1000).toISOString(),
});
const answer = (s: number): TimelineItem => ({ ...at(s), kind: "answer", by: "user:me", text: "Yes" });
const toWaiting = (s: number, from: "implementing" | "verifying"): TimelineItem => ({ ...at(s), kind: "stage", from, to: "waiting", cause: "pr_result" });

/** Queued, a turn that implements for 10 s and verifies for 10 s, then waits an hour for an answer that starts a second turn. */
const job = (): TimelineItem[] => [queued(0), requested(1), tool(2, 4), report(5, "implementing"), tool(6, 9), tool(10, 11, "failed"), report(15, "verifying"), tool(16, 17), ended(25), toWaiting(26, "verifying"), answer(3626), requested(3627, TURN_2, 2)];

describe("the activity entries", () => {
  test("a stage report onto the main path heads a new group, and a halt such as waiting stays in the group it stopped", () => {
    const entries = entriesOf(job(), T0 + 3700_000, "queued");
    expect(entries.filter((e) => e.heads).map((e) => e.stage)).toEqual(["queued", "implementing", "verifying"]);
    expect(entries.find((e) => e.item.kind === "answer")?.stage).toBe("verifying");
  });

  test("offsets count from the group's first row, and a finished tool call knows how long it took", () => {
    const entries = entriesOf(job(), T0 + 3700_000, "queued");
    const implementing = entries.filter((e) => e.stage === "implementing");
    expect(implementing.map((e) => e.offset)).toEqual([0, 1000, 5000]);
    expect(implementing[1]!.ms).toBe(3000);
    expect(implementing.every((e) => e.span === 6000)).toBe(true);
  });

  test("a running tool call stretches its group to now", () => {
    const entries = entriesOf([queued(0), requested(1), tool(2, null)], T0 + 12_000, "queued");
    expect(entries.at(-1)!.span).toBe(12_000);
    expect(entries.at(-1)!.ms).toBeNull();
  });

  test("a window that starts mid-job begins its first group at the stage the window started from", () => {
    const tail = [tool(30, 31), toWaiting(32, "verifying")];
    expect(entriesOf(tail, T0, "verifying")[0]).toMatchObject({ stage: "verifying", heads: true });
  });

  test("an attempt starts over at queued and heads a group even at the same stage", () => {
    const attempt: TimelineItem = { ...at(40), kind: "attempt", n: 2, by: "user:me", note: null, failure: "stop", outcome: null, pr: null };
    const entries = entriesOf([queued(0), attempt, requested(41)], T0 + 50_000, "queued");
    expect(entries.map((e) => [e.stage, e.heads])).toEqual([
      ["queued", true],
      ["queued", true],
      ["queued", false],
    ]);
  });
});

describe("the plan", () => {
  test("each stage counts its tool calls and the turn time spent there, and the job waiting on a person marks the stage it stopped at", () => {
    const items = job();
    const now = T0 + 3630_000;
    const plan = planOf("waiting", walk(items), entriesOf(items, now, "queued"), now);
    const byStage = Object.fromEntries(plan.map((s) => [s.stage, s]));
    expect(byStage.queued).toMatchObject({ status: "done", tools: 1, ms: 4000 });
    expect(byStage.implementing).toMatchObject({ status: "done", tools: 2, ms: 10_000 });
    expect(byStage.verifying, "the hour of waiting is not turn time; the second turn's 3 s so far are").toMatchObject({ status: "waiting", tools: 1, ms: 13_000 });
    expect(byStage.pr).toMatchObject({ status: "pending", tools: 0, ms: 0 });
  });

  test("an answer turn that parks the job in Queued keeps the stage it waited on as current, and its work counts there", () => {
    const resumed: TimelineItem = { ...at(3628), kind: "stage", from: "waiting", to: "queued", cause: "resume" as never };
    const items = [...job(), resumed, tool(3630, 3632)];
    const now = T0 + 3640_000;
    const byStage = Object.fromEntries(planOf("queued", walk(items), entriesOf(items, now, "queued"), now).map((s) => [s.stage, s]));
    expect(byStage.queued?.status).toBe("done");
    expect(byStage.triage?.status).toBe("skipped");
    expect(byStage.implementing?.status).toBe("done");
    expect(byStage.verifying).toMatchObject({ status: "running", tools: 2 });
    expect(byStage.pr?.status).toBe("pending");
  });

  test("a job still in Queued keeps Queued as its current step while its first turn runs a tool there", () => {
    const items = [queued(0), requested(1), tool(2, null)];
    const plan = planOf("queued", walk(items), entriesOf(items, T0 + 5000, "queued"), T0 + 5000);
    expect(plan[0]).toMatchObject({ stage: "queued", status: "running", calling: expect.stringMatching(/^tool /) });
    expect(plan.filter((s) => s.status === "running")).toHaveLength(1);
  });

  test("a failure after a wait still points at the stage the job stood on", () => {
    const items = [queued(0), requested(1), report(2, "implementing"), toWaiting(3, "implementing"), { ...at(4), kind: "stage", from: "waiting", to: "failed", cause: "stop" } as TimelineItem];
    const plan = planOf("failed", walk(items), entriesOf(items, T0 + 5000, "queued"), T0 + 5000);
    expect(plan.find((s) => s.stage === "implementing")?.status).toBe("failed");
  });

  test("a merged job keeps the stages it never entered skipped", () => {
    const items = [queued(0), requested(1), report(2, "implementing"), { ...at(3), kind: "stage", from: "implementing", to: "merged", cause: "merged" } as TimelineItem];
    const byStage = Object.fromEntries(planOf("merged", walk(items), entriesOf(items, T0 + 5000, "queued"), T0 + 5000).map((s) => [s.stage, s.status]));
    expect(byStage).toMatchObject({ queued: "done", triage: "skipped", investigating: "skipped", implementing: "done", merged: "done" });
  });

  test("the current stage names the tool call the agent is in", () => {
    const items = [queued(0), requested(1), report(2, "implementing"), tool(3, null)];
    const plan = planOf("implementing", walk(items), entriesOf(items, T0 + 5000, "queued"), T0 + 5000);
    expect(plan.find((s) => s.stage === "implementing")).toMatchObject({ status: "running", calling: expect.stringMatching(/^tool /) });
  });
});

describe("the trace", () => {
  test("turn time runs to scale, split at each stage, and an hour idle between turns shrinks to a small gap", () => {
    const items = [...job(), ended(3637, TURN_2, 2)];
    const trace = traceOf(entriesOf(items, T0 + 3700_000, "queued"), T0 + 3700_000);
    expect(trace.turns).toBe(2);
    expect(trace.ms).toBe(24_000 + 10_000);
    expect(trace.bars.map((b) => [b.turn, b.stage])).toEqual([
      [1, "queued"],
      [1, "implementing"],
      [1, "verifying"],
      [2, "verifying"],
    ]);
    const [, , firstEnd, second] = trace.bars;
    expect(second!.from - firstEnd!.to, "the idle hour takes a few percent, not nearly all of the trace").toBeLessThan(0.1);
    expect(trace.bars.at(-1)!.to).toBeCloseTo(1, 5);
    expect(trace.live).toBe(false);
    expect(trace.head).toBeNull();
  });

  test("what people and the factory did shows as marks in tone", () => {
    const trace = traceOf(entriesOf(job(), T0 + 3630_000, "queued"), T0 + 3630_000);
    expect(trace.marks.find((m) => m.label === "Answered")?.tone).toBe("primary");
    expect(trace.marks.filter((m) => m.label === "Stage report")).toHaveLength(2);
  });

  test("a running turn leaves room ahead of now, so the trace does not read as finished", () => {
    const items = [queued(0), requested(1), tool(2, null)];
    const trace = traceOf(entriesOf(items, T0 + 11_000, "queued"), T0 + 11_000);
    expect(trace.live).toBe(true);
    expect(trace.head).toBeCloseTo(0.8, 5);
    expect(trace.bars.at(-1)).toMatchObject({ live: true, to: trace.head });
  });
});

describe("the window's starting stage", () => {
  const TURN_ID = TURN;
  let n = 0;
  const feed = (event: FeedEvent["event"], stream: FeedEvent["stream"] = "attempt"): FeedEvent => {
    n++;
    return { cursor: `200-${n}`, at: new Date(T0 + n * 1000).toISOString(), stream, attempt: stream === "job" ? null : 1, turn: stream === "job" ? null : TURN_ID, streamVersion: n, source: "web", event };
  };
  const started = (id: string): FeedEvent => feed({ type: "tool.started", payload: { call_id: id, title: id, kind: "execute", input: "ls" } });
  const events = (): FeedEvent[] => [
    feed({ type: "job.claimed", payload: { key: "d-abc", title: "Add hello.txt", repo: RepoFullName.parse("acme/web"), harness: "claude", model: null, harness_from: null } }, "job"),
    feed({ type: "turn.requested", payload: { turn_id: TURN_ID, n: 1, kind: "start", prompt: "Add hello.txt", model: null } }),
    feed({ type: "stage.reported", payload: { stage: "implementing", summary: "Writing it." } }),
    started("a"),
    started("b"),
    started("c"),
  ];

  test("a window that drops an agent's report still groups its rows under the reported stage, not under queued", () => {
    const view = foldFeed(EMPTY_VIEW, events(), { keepNewest: 2 });
    expect(view.hasOlder).toBe(true);
    expect(view.windowStage).toBe("implementing");
    expect(entriesOf(view.items, T0 + 10_000, view.windowStage).map((e) => e.stage)).toEqual(["implementing", "implementing"]);
  });

  test("the stage carries across server pages, and an older page moves the window's start back with it", () => {
    const all = events();
    const paged = foldFeed(foldFeed(EMPTY_VIEW, all.slice(0, 4), { keepNewest: 2 }), all.slice(4), { keepNewest: 2 });
    expect(paged.windowStage).toBe("implementing");
    const older = withOlder(paged, { before: paged.items[0]!.key, through: paged.cursor, items: foldFeed(EMPTY_VIEW, all.slice(0, 4)).items, hasOlder: false, windowStage: "queued" });
    expect(older.windowStage).toBe("queued");
    expect(entriesOf(older.items, T0 + 10_000, older.windowStage).filter((e) => e.heads).map((e) => e.stage)).toEqual(["queued", "implementing"]);
  });
});

describe("the plan and the PR badge over a window", () => {
  const TURN_ID = TURN;
  let n = 0;
  const feed = (event: FeedEvent["event"], stream: FeedEvent["stream"] = "attempt"): FeedEvent => {
    n++;
    return { cursor: `300-${n}`, at: new Date(T0 + n * 1000).toISOString(), stream, attempt: stream === "job" ? null : 1, turn: stream === "job" ? null : TURN_ID, streamVersion: n, source: "web", event };
  };
  const tools = (k: number) => Array.from({ length: k }, (_, i) => feed({ type: "tool.started", payload: { call_id: `t${n}-${i}`, title: "ls", kind: "execute", input: "ls" } }));
  const moved = (from: "verifying" | "pr", to: "pr" | "implementing", cause: "pr_result" | "changes") =>
    feed({ type: "job.stage_changed", payload: { from, to, cause, move_id: `m:${n}`, at: new Date(T0).toISOString() } }, "job");
  /** Implementing, Verifying and a PR request, then the PR stage, then a review that sends the job back to Implementing. */
  const sentBack = (): FeedEvent[] => [
    feed({ type: "job.claimed", payload: { key: "d-abc", title: "Add hello.txt", repo: RepoFullName.parse("acme/web"), harness: "claude", model: null, harness_from: null } }, "job"),
    feed({ type: "turn.requested", payload: { turn_id: TURN_ID, n: 1, kind: "start", prompt: "Add hello.txt", model: null } }),
    feed({ type: "stage.reported", payload: { stage: "implementing", summary: "Writing it." } }),
    ...tools(3),
    feed({ type: "stage.reported", payload: { stage: "verifying", summary: "Checking it." } }),
    ...tools(3),
    feed({ type: "pr.requested", payload: { title: "Add hello.txt", body: "" } }),
    moved("verifying", "pr", "pr_result"),
    moved("pr", "implementing", "changes"),
    ...tools(3),
  ];
  const statuses = (view: ReturnType<typeof foldFeed>) => Object.fromEntries(planOf(view.stage, view.path, entriesOf(view.items, T0 + 60_000, view.windowStage), T0 + 60_000).map((s) => [s.stage, s.status]));

  test("a send-back makes the stage it returned to current and the stages after it upcoming, even with the early rows out of the window", () => {
    const view = foldFeed(EMPTY_VIEW, sentBack(), { keepNewest: 3 });
    expect(view.hasOlder).toBe(true);
    expect(view.path).toEqual(["queued", "implementing", "verifying", "pr", "implementing"]);
    expect(statuses(view)).toEqual({ queued: "done", triage: "skipped", investigating: "skipped", implementing: "running", verifying: "pending", pr: "pending", merged: "pending" });
  });

  test("stages whose rows left the window stay done, not skipped", () => {
    const events = sentBack().slice(0, 9);
    const view = foldFeed(EMPTY_VIEW, events, { keepNewest: 2 });
    expect(view.items.some((item) => item.kind === "report" && item.report.stage === "implementing")).toBe(false);
    expect(statuses(view)).toMatchObject({ implementing: "done", verifying: "running" });
  });

  test("the PR badge keeps a request whose row left the window, and Show earlier changes neither the badge nor the plan", () => {
    const all = sentBack();
    const view = foldFeed(EMPTY_VIEW, all, { keepNewest: 3 });
    expect(view.items.some((item) => item.kind === "pr")).toBe(false);
    expect(prBadgeOf(view).label).toBe("Requested");
    const full = foldFeed(EMPTY_VIEW, all);
    const shown = withOlder(view, { before: view.items[0]!.key, through: view.cursor, items: full.items.slice(0, full.items.length - 3), hasOlder: false, windowStage: "queued" });
    expect(shown.items).toHaveLength(full.items.length);
    expect(prBadgeOf(shown).label).toBe("Requested");
    expect(statuses(shown)).toEqual(statuses(view));
  });
});
