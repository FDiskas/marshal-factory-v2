import { describe, expect, test } from "bun:test";
import { isReactorStuck, nextReactorFailure, REACTOR_BACKOFF, REACTOR_STUCK_AFTER, reactorFailureText, UNSTOPPED_COMMAND_STEP } from "./reactor-failure";

const T0 = new Date("2026-12-01T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const failed = { step: "deliver_control", error: "Error: 409 Conflict" };

describe("nextReactorFailure", () => {
  test("doubles the wait from a minute and stops at an hour", () => {
    let prev = null;
    const waits: number[] = [];
    for (let run = 0; run < 8; run++) {
      const now = prev?.retryAt ?? T0;
      const next = nextReactorFailure(prev, failed, now);
      if (next.kind !== "record") throw new Error("a due failure is recorded");
      waits.push((next.failure.retryAt!.getTime() - now.getTime()) / 60_000);
      prev = next.failure;
    }
    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
    expect(prev?.since, "the run of failures keeps its first time").toEqual(T0);
    expect(REACTOR_BACKOFF.maxMs).toBe(60 * 60_000);
  });

  test("a failure inside the window counts nothing and keeps the wake", () => {
    const first = nextReactorFailure(null, failed, T0);
    if (first.kind !== "record") throw new Error("recorded");
    expect(nextReactorFailure(first.failure, failed, at(0.5))).toEqual({ kind: "rate_limited", retryAt: at(1) });
  });

  test("a failure after an effect gave up starts a new count", () => {
    const next = nextReactorFailure({ ...failed, n: 6, since: T0, at: T0, retryAt: null }, failed, at(5));
    expect(next).toMatchObject({ kind: "record", failure: { n: 1, since: at(5), retryAt: at(6) } });
  });

  test("clips the step and the error to what reactor.failed stores", () => {
    const next = nextReactorFailure(null, { step: "s".repeat(300), error: "e".repeat(2_000) }, T0);
    expect(next.kind === "record" && [next.failure.step.length, next.failure.error.length]).toEqual([100, 500]);
  });
});

test(`a job is stuck after ${REACTOR_STUCK_AFTER} failures in a row, or at once when an effect gave up`, () => {
  expect([1, 2, 3].map((n) => isReactorStuck({ n, retryAt: T0 }))).toEqual([false, false, true]);
  expect(isReactorStuck({ n: 1, retryAt: null })).toBe(true);
  expect(isReactorStuck(null)).toBe(false);
  expect(reactorFailureText({ step: "pr_comment", error: "TypeError: x", n: 6, retryAt: null })).toBe("The factory gave up on commenting on the pull request after 6 attempts: TypeError: x");
  expect(reactorFailureText({ step: UNSTOPPED_COMMAND_STEP, error: "stop-command kept failing.", n: 1, retryAt: null })).toBe("A command could not be stopped; the sandbox is left running: stop-command kept failing.");
  expect(reactorFailureText({ ...failed, n: 3, retryAt: T0 })).toBe("The factory keeps failing to advance this job: Error: 409 Conflict");
});
