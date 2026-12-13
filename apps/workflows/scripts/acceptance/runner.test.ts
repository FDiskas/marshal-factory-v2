import { describe, expect, test } from "bun:test";
import type { Clock } from "./clock";
import { JOB, jobView, pull, repo } from "./fixtures.test-support";
import type { RepoReader, RepoSnapshot } from "./github";
import type { Scenario } from "./model";
import type { JobView, Ops, OpsInputs, OpsOutput, OpsTask } from "./ops";
import { type RunOptions, run } from "./runner";
import { BREAK_MAIN, SCENARIOS } from "./scenarios";

function fakeClock(): Clock & { slept: number[] } {
  let now = 0;
  const slept: number[] = [];
  return { slept, now: () => now, sleep: async (ms) => void (slept.push(ms), (now += ms)) };
}

function fakeOps(states: Partial<JobView>[], replies: Partial<{ [T in OpsTask]: (args: OpsInputs[T]) => OpsOutput<T> }> = {}) {
  const calls: { task: OpsTask; args: unknown[] }[] = [];
  let read = 0;
  const ops: Ops = {
    async run(task, ...args) {
      calls.push({ task, args });
      const reply = replies[task] as ((a: typeof args) => unknown) | undefined;
      if (reply) return reply(args) as never;
      if (task === "smokeTurn") return { job: JOB, attempt: 1, turn: "turn_1", runId: "trn-1" } as never;
      if (task === "jobState") return jobView(states[Math.min(read++, states.length - 1)]) as never;
      throw new Error(`unscripted ${task}`);
    },
  };
  return { ops, calls };
}

const emptyRepo: RepoReader = { read: async (): Promise<RepoSnapshot> => ({ pulls: [], comments: {}, files: {} }) };
const OPTIONS: RunOptions = { repo: "ski043/marshal-factory-demo", runDeadline: 10 * 3_600_000, pollMs: 30_000, stopAfter: null };

const scenario = (steps: Scenario["steps"]): Scenario => ({ gate: "live", summary: "test", steps });

describe("run", () => {
  test("starts a job and polls until the expectation holds", async () => {
    const clock = fakeClock();
    const { ops, calls } = fakeOps([{ stage: "queued" }, { stage: "implementing" }, { stage: "waiting", question: { id: "q_1" } }]);
    const lines: string[] = [];
    const outcome = await run("t", scenario([{ do: "start", as: "a", prompt: "do it" }, { do: "expect", job: "a", that: [{ kind: "questionOpen" }], within: "20m" }]), { ops, repo: emptyRepo, clock, log: (l) => lines.push(l) }, OPTIONS);
    expect(outcome).toEqual({ kind: "passed" });
    expect(calls[0]).toEqual({ task: "smokeTurn", args: [{ prompt: "do it", repo: "ski043/marshal-factory-demo" }] });
    expect(calls.filter((c) => c.task === "jobState")).toHaveLength(3);
    expect(clock.slept).toEqual([30_000, 30_000]);
    expect(lines.some((l) => l.includes(`a is ${JOB}`))).toBe(true);
  });

  test("a failed job stops the wait early with the step, job and stage", async () => {
    const clock = fakeClock();
    const { ops } = fakeOps([{ stage: "implementing" }, { stage: "failed" }]);
    const outcome = await run("t", scenario([{ do: "start", as: "a", prompt: "p" }, { do: "expect", job: "a", that: [{ kind: "stage", is: "merged" }], within: "90m" }]), { ops, repo: emptyRepo, clock, log: () => {} }, OPTIONS);
    expect(outcome).toEqual({ kind: "failed", failures: [{ step: 2, job: "a", stage: "failed", message: "the job failed: stage is failed, expected merged" }] });
    expect(clock.slept).toHaveLength(1);
  });

  test("a deadline produces a failure naming the step and the unmet expectation", async () => {
    const clock = fakeClock();
    const { ops } = fakeOps([{ stage: "implementing" }]);
    const outcome = await run("t", scenario([{ do: "start", as: "a", prompt: "p" }, { do: "expect", job: "a", that: [{ kind: "turnsIdle" }, { kind: "stage", is: "pr" }], within: "5m" }]), { ops, repo: emptyRepo, clock, log: () => {} }, OPTIONS);
    expect(outcome).toEqual({ kind: "failed", failures: [{ step: 2, job: "a", stage: "implementing", message: "stage is implementing, expected pr (waited 300s of 5m)" }] });
    expect(clock.now()).toBeLessThanOrEqual(5 * 60_000);
  });

  test("the run deadline cuts a long within short", async () => {
    const clock = fakeClock();
    const { ops } = fakeOps([{ stage: "implementing" }]);
    const outcome = await run("t", scenario([{ do: "start", as: "a", prompt: "p" }, { do: "expect", job: "a", that: [{ kind: "stage", is: "pr" }], within: "90m" }]), { ops, repo: emptyRepo, clock, log: () => {} }, { ...OPTIONS, runDeadline: 120_000 });
    expect(outcome).toMatchObject({ kind: "failed", failures: [{ step: 2, message: "stage is implementing, expected pr (waited 120s of 90m)" }] });
  });

  test("a refused intent fails its step, and --stop-after skips the rest", async () => {
    const { ops, calls } = fakeOps([{}], { smokeTakeover: () => ({ job: JOB, ok: false, refusal: "not_allowed", driver: null }) });
    const steps: Scenario["steps"] = [{ do: "start", as: "a", prompt: "p" }, { do: "takeover", job: "a", action: "take_over" }, { do: "command", job: "a", text: "true" }];
    const refused = await run("t", scenario(steps), { ops, repo: emptyRepo, clock: fakeClock(), log: () => {} }, OPTIONS);
    expect(refused).toMatchObject({ kind: "failed", failures: [{ step: 2, job: "a" }] });
    expect(calls.map((c) => c.task)).toEqual(["smokeTurn", "smokeTakeover"]);
    expect(await run("t", scenario(steps), { ops, repo: emptyRepo, clock: fakeClock(), log: () => {} }, { ...OPTIONS, stopAfter: 1 })).toEqual({ kind: "passed" });
  });

  test("a command is polled with show until it ends, then checked", async () => {
    const shows: string[] = ["running", "ended"];
    const command = (state: string) => ({ job: JOB, id: "cmd_1", command: { state, ended: state === "ended" ? { outcome: "ok", exit_code: 0 } : null } });
    const { ops, calls } = fakeOps([{}], {
      smokeTakeover: () => ({ job: JOB, ok: true, driver: { by: "act_owner" } }),
      smokeCommand: (args) => (args[0].action === "run" ? { ...command("requested"), ok: true } : command(shows.shift() ?? "ended")) as never,
    });
    const steps: Scenario["steps"] = [
      { do: "start", as: "a", prompt: "p" },
      { do: "takeover", job: "a", action: "take_over" },
      { do: "command", job: "a", text: "git status --short" },
      { do: "expect", job: "a", that: [{ kind: "commandSucceeded" }, { kind: "driver", held: true }] },
    ];
    expect(await run("t", scenario(steps), { ops, repo: emptyRepo, clock: fakeClock(), log: () => {} }, OPTIONS)).toEqual({ kind: "passed" });
    expect(calls.filter((c) => c.task === "smokeCommand").map((c) => (c.args[0] as { action: string }).action)).toEqual(["run", "show", "show"]);
  });

  test("an unbound alias fails the step instead of calling the factory", async () => {
    const { ops, calls } = fakeOps([{}]);
    const outcome = await run("t", scenario([{ do: "control", job: "ghost", action: "interrupt" }]), { ops, repo: emptyRepo, clock: fakeClock(), log: () => {} }, OPTIONS);
    expect(outcome).toMatchObject({ kind: "failed", failures: [{ step: 1, job: "ghost", message: "no job is bound to ghost; start it in an earlier step" }] });
    expect(calls).toEqual([]);
  });
});

describe("transient read errors", () => {
  const flaky = (fails: number) => {
    let left = fails;
    return () => {
      if (left-- > 0) throw new Error("jobState failed: 502 from Render");
      return jobView({ stage: "waiting", question: { id: "q_1" } });
    };
  };

  test("a one-shot expectation retries a read error before it fails", async () => {
    const clock = fakeClock();
    const { ops, calls } = fakeOps([], { jobState: flaky(2) as never });
    const steps: Scenario["steps"] = [{ do: "start", as: "a", prompt: "p" }, { do: "expect", job: "a", that: [{ kind: "questionOpen" }] }];
    expect(await run("t", scenario(steps), { ops, repo: emptyRepo, clock, log: () => {} }, OPTIONS)).toEqual({ kind: "passed" });
    expect(calls.filter((c) => c.task === "jobState")).toHaveLength(3);
  });

  test("a read that keeps failing fails a one-shot expectation as a read error, not a miss", async () => {
    const { ops, calls } = fakeOps([], { jobState: flaky(99) as never });
    const steps: Scenario["steps"] = [{ do: "start", as: "a", prompt: "p" }, { do: "expect", job: "a", that: [{ kind: "questionOpen" }] }];
    const outcome = await run("t", scenario(steps), { ops, repo: emptyRepo, clock: fakeClock(), log: () => {} }, OPTIONS);
    expect(outcome).toMatchObject({ kind: "failed", failures: [{ step: 2, message: "read failed 3 times: jobState failed: 502 from Render" }] });
    expect(calls.filter((c) => c.task === "jobState")).toHaveLength(3);
  });

  test("a failed command show inside the poll window keeps polling", async () => {
    const command = (state: string) => ({ job: JOB, id: "cmd_1", command: { state, ended: state === "ended" ? { outcome: "ok", exit_code: 0 } : null } });
    const shows: (string | Error)[] = [new Error("smokeCommand failed"), new Error("smokeCommand failed"), new Error("smokeCommand failed"), new Error("smokeCommand failed"), "ended"];
    const { ops } = fakeOps([{}], {
      smokeCommand: (args) => {
        if (args[0].action === "run") return { ...command("requested"), ok: true } as never;
        const next = shows.shift() ?? "ended";
        if (next instanceof Error) throw next;
        return command(next) as never;
      },
    });
    const steps: Scenario["steps"] = [{ do: "start", as: "a", prompt: "p" }, { do: "command", job: "a", text: "true" }, { do: "expect", job: "a", that: [{ kind: "commandSucceeded" }] }];
    expect(await run("t", scenario(steps), { ops, repo: emptyRepo, clock: fakeClock(), log: () => {} }, OPTIONS)).toEqual({ kind: "passed" });
  });
});

describe("revert scenario", () => {
  const merged = jobView({ stage: "merged", pr: { number: 7, state: "merged", head: "abc" } });
  const revertPulls = [pull({ number: 7, head: "factory/d-qey73zrm", merged: true, state: "closed" }), pull({ number: 8, head: "revert-7", title: 'Revert "x" (#7)', body: "<!-- factory:revert:mrg_1 -->", merged: true, state: "closed" })];
  const reader = (sentinel: boolean[]): RepoReader => ({
    read: async (q) => repo({ pulls: q.heads.length || q.reverts ? revertPulls : [], files: Object.fromEntries(q.files.map((f) => [f, f === BREAK_MAIN ? (sentinel.length > 1 ? sentinel.shift() : sentinel[0]) ?? false : true])) }),
  });

  test("a sentinel left on main from an earlier run fails before any job starts", async () => {
    const { ops, calls } = fakeOps([merged]);
    const outcome = await run("revert", SCENARIOS.revert, { ops, repo: reader([true]), clock: fakeClock(), log: () => {} }, OPTIONS);
    expect(outcome).toMatchObject({ kind: "failed", failures: [{ step: 1, message: expect.stringContaining(`${BREAK_MAIN} is present on the default branch, expected absent`) }] });
    expect(calls).toEqual([]);
  });

  test("a stale contents read of the sentinel after the revert is polled, not failed", async () => {
    const { ops } = fakeOps([merged]);
    const outcome = await run("revert", SCENARIOS.revert, { ops, repo: reader([false, true, true, false]), clock: fakeClock(), log: () => {} }, OPTIONS);
    expect(outcome).toEqual({ kind: "passed" });
  });
});
