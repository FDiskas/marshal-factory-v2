import type { TurnId } from "@factory/core";
import { describe, expect, test } from "bun:test";
import type { TimelineItem } from "../../../live/timeline";
import { entriesOf, planOf, shortElapsed, traceOf } from "./model";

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
    const entries = entriesOf(job(), T0 + 3700_000, true);
    expect(entries.filter((e) => e.heads).map((e) => e.stage)).toEqual(["queued", "implementing", "verifying"]);
    expect(entries.find((e) => e.item.kind === "answer")?.stage).toBe("verifying");
  });

  test("offsets count from the group's first row, and a finished tool call knows how long it took", () => {
    const entries = entriesOf(job(), T0 + 3700_000, true);
    const implementing = entries.filter((e) => e.stage === "implementing");
    expect(implementing.map((e) => e.offset)).toEqual([0, 1000, 5000]);
    expect(implementing[1]!.ms).toBe(3000);
    expect(implementing.every((e) => e.span === 6000)).toBe(true);
  });

  test("a running tool call stretches its group to now", () => {
    const entries = entriesOf([queued(0), requested(1), tool(2, null)], T0 + 12_000, true);
    expect(entries.at(-1)!.span).toBe(12_000);
    expect(entries.at(-1)!.ms).toBeNull();
  });

  test("a window that starts mid-job takes its first stage from the first loaded move, and one from the start begins at queued", () => {
    const tail = [tool(30, 31), toWaiting(32, "verifying")];
    expect(entriesOf(tail, T0, false)[0]!.stage).toBe("verifying");
    expect(entriesOf(tail, T0, true)[0]!.stage).toBe("queued");
  });

  test("an attempt starts over at queued and heads a group even at the same stage", () => {
    const attempt: TimelineItem = { ...at(40), kind: "attempt", n: 2, by: "user:me", note: null, failure: "stop", outcome: null, pr: null };
    const entries = entriesOf([queued(0), attempt, requested(41)], T0 + 50_000, true);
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
    const plan = planOf("waiting", items, entriesOf(items, now, true), now);
    const byStage = Object.fromEntries(plan.map((s) => [s.stage, s]));
    expect(byStage.queued).toMatchObject({ status: "done", tools: 1, ms: 4000 });
    expect(byStage.implementing).toMatchObject({ status: "done", tools: 2, ms: 10_000 });
    expect(byStage.verifying, "the hour of waiting is not turn time; the second turn's 3 s so far are").toMatchObject({ status: "waiting", tools: 1, ms: 13_000 });
    expect(byStage.pr).toMatchObject({ status: "pending", tools: 0, ms: 0 });
  });

  test("the current stage names the tool call the agent is in", () => {
    const items = [queued(0), requested(1), report(2, "implementing"), tool(3, null)];
    const plan = planOf("implementing", items, entriesOf(items, T0 + 5000, true), T0 + 5000);
    expect(plan.find((s) => s.stage === "implementing")).toMatchObject({ status: "running", calling: expect.stringMatching(/^tool /) });
  });
});

describe("the trace", () => {
  test("turn time runs to scale, split at each stage, and an hour idle between turns shrinks to a small gap", () => {
    const items = [...job(), ended(3637, TURN_2, 2)];
    const trace = traceOf(entriesOf(items, T0 + 3700_000, true), T0 + 3700_000);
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
    const trace = traceOf(entriesOf(job(), T0 + 3630_000, true), T0 + 3630_000);
    expect(trace.marks.find((m) => m.label === "Answered")?.tone).toBe("primary");
    expect(trace.marks.filter((m) => m.label === "Stage report")).toHaveLength(2);
  });

  test("a running turn leaves room ahead of now, so the trace does not read as finished", () => {
    const items = [queued(0), requested(1), tool(2, null)];
    const trace = traceOf(entriesOf(items, T0 + 11_000, true), T0 + 11_000);
    expect(trace.live).toBe(true);
    expect(trace.head).toBeCloseTo(0.8, 5);
    expect(trace.bars.at(-1)).toMatchObject({ live: true, to: trace.head });
  });
});

test("short elapsed reads in tenths under a minute, then in whole units", () => {
  expect([400, 12_000, 72_000, 3_780_000, 90_000_000].map(shortElapsed)).toEqual(["0.4s", "12.0s", "1m 12s", "1h 3m", "1d 1h"]);
});
