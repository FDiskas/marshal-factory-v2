import { retryDelayMs } from "@factory/core";
import { type AttemptEnd, claimTaskRuns, type Db, expiredTaskRuns, type HeldTaskRun, pruneTaskRuns, renewTaskRunLeases, settleTaskAttempt } from "@factory/db";
import type { TaskRegistry } from "./registry";

export interface AttemptExit {
  code: number | null;
  signal: string | null;
}

/** One attempt's own process. `kill` ends it at once, as a crash would: every task is written to survive that. */
export interface AttemptProcess {
  exited: Promise<AttemptExit>;
  kill(): void;
}

export type SpawnAttempt = (run: HeldTaskRun) => AttemptProcess;

/** The exit code of an attempt whose handler threw: its process recorded the error on the run. */
export const HANDLER_FAILED = 1;

export interface WorkerTimings {
  pollMs: number;
  leaseMs: number;
  heartbeatMs: number;
  pruneEveryMs: number;
  /** On stop, how long running attempts may finish before they are killed and put back in the queue. */
  drainMs: number;
  defaultTimeoutSeconds: number;
}

export const WORKER_TIMINGS: WorkerTimings = { pollMs: 1_000, leaseMs: 60_000, heartbeatMs: 10_000, pruneEveryMs: 3_600_000, drainMs: 20_000, defaultTimeoutSeconds: 2 * 3_600 };

type Log = (msg: string, fields?: Record<string, unknown>) => void;

export interface WorkerDeps {
  db: Db;
  /** Unique per process, so a lease names the one process that may settle its attempt. */
  id: string;
  registry: TaskRegistry;
  spawn: SpawnAttempt;
  concurrency: number;
  timings: WorkerTimings;
  log: Log;
}

interface Running {
  run: HeldTaskRun;
  proc: AttemptProcess;
  timer: ReturnType<typeof setTimeout>;
  /** Why the worker ended the attempt itself, which overrides how its process exited. */
  ending: string | null;
  /** Ended by the worker's stop, so it goes back to the queue at once if it has attempts left. */
  interrupted: boolean;
  /** Cancelled or taken over: the run is no longer this worker's to settle. */
  lost: boolean;
  exited: boolean;
  settled: Promise<void>;
}

export interface Worker {
  start(): void;
  /** One round: reap expired leases, claim what fits, prune when due. */
  pollOnce(): Promise<void>;
  /** Renews the leases of running attempts and kills any whose run was cancelled or taken over. */
  beatOnce(): Promise<void>;
  /** Stops claiming, lets running attempts finish for `drainMs`, then kills and requeues the rest. */
  stop(): Promise<void>;
  active(): number;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const describeExit = (exit: AttemptExit) => (exit.signal ? `the attempt's process was killed by ${exit.signal}` : `the attempt's process exited with code ${exit.code}`);

export function createWorker(deps: WorkerDeps): Worker {
  const { db, id, registry, timings, log } = deps;
  const running = new Map<string, Running>();
  let stopping = false;
  let lastPruneAt = 0;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let beatTimer: ReturnType<typeof setInterval> | undefined;
  let polling: Promise<void> = Promise.resolve();

  async function settle(entry: Running, exit: AttemptExit) {
    if (entry.lost) return;
    const { run } = entry;
    const retryInMs = retryDelayMs(registry.get(run.task)?.retry, run.attempt);
    const end: AttemptEnd =
      entry.ending === null && exit.code === 0
        ? { ok: true }
        : { ok: false, error: entry.ending ?? (exit.code === HANDLER_FAILED ? null : describeExit(exit)), retryInMs: entry.interrupted && retryInMs !== null ? 0 : retryInMs };
    const settled = await settleTaskAttempt(db, run, end);
    log(end.ok ? "task attempt succeeded" : end.retryInMs === null ? "task run failed" : "task attempt failed, retry queued", {
      task: run.task,
      runId: run.id,
      attempt: run.attempt,
      ...(end.ok ? {} : { error: end.error ?? "the attempt's own error, recorded on the run", retryInMs: end.retryInMs }),
      ...(settled ? {} : { settled: false }),
    });
  }

  function launch(run: HeldTaskRun) {
    const definition = registry.get(run.task);
    if (!definition) {
      void settleTaskAttempt(db, run, { ok: false, error: `no task named ${run.task} is registered on this worker`, retryInMs: null }).catch((error: unknown) => log("could not fail an unknown task's run", { runId: run.id, error: message(error) }));
      return;
    }
    const timeoutSeconds = definition.timeoutSeconds ?? timings.defaultTimeoutSeconds;
    const proc = deps.spawn(run);
    const entry: Running = {
      run,
      proc,
      ending: null,
      interrupted: false,
      lost: false,
      exited: false,
      settled: Promise.resolve(),
      timer: setTimeout(() => {
        entry.ending = `the attempt timed out after ${timeoutSeconds} s`;
        proc.kill();
      }, timeoutSeconds * 1_000),
    };
    running.set(run.id, entry);
    entry.settled = proc.exited
      .then((exit) => {
        entry.exited = true;
        clearTimeout(entry.timer);
        return settle(entry, exit);
      })
      .catch((error: unknown) => log("could not settle a task attempt; its lease will expire and it will be retried", { runId: run.id, error: message(error) }))
      .finally(() => running.delete(run.id));
    log("task attempt started", { task: run.task, runId: run.id, attempt: run.attempt });
  }

  async function reap() {
    for (const expired of await expiredTaskRuns(db)) {
      if (expired.worker === id && running.get(expired.id)?.run.attempt === expired.attempt) continue;
      const retryInMs = retryDelayMs(registry.get(expired.task)?.retry, expired.attempt);
      const reaped = await settleTaskAttempt(db, expired, { ok: false, error: `worker ${expired.worker} stopped renewing the attempt's lease`, retryInMs }, { expired: true });
      if (reaped) log("reaped an attempt whose worker stopped", { task: expired.task, runId: expired.id, attempt: expired.attempt, worker: expired.worker, retryInMs });
    }
  }

  async function pollOnce() {
    try {
      await reap();
      if (!stopping) for (const run of await claimTaskRuns(db, id, deps.concurrency - running.size, timings.leaseMs)) launch(run);
      if (Date.now() - lastPruneAt >= timings.pruneEveryMs) {
        lastPruneAt = Date.now();
        const pruned = await pruneTaskRuns(db);
        if (pruned > 0) log("pruned ended task runs", { pruned });
      }
    } catch (error) {
      log("worker poll failed", { error: message(error) });
    }
  }

  async function beatOnce() {
    const entries = [...running.values()].filter((entry) => !entry.lost && !entry.exited);
    if (entries.length === 0) return;
    try {
      const held = await renewTaskRunLeases(
        db,
        id,
        entries.map((entry) => entry.run),
        timings.leaseMs,
      );
      for (const entry of entries) {
        if (held.has(entry.run.id) || entry.exited) continue;
        entry.lost = true;
        entry.proc.kill();
        log("killed an attempt whose run was cancelled or taken over", { task: entry.run.task, runId: entry.run.id, attempt: entry.run.attempt });
      }
    } catch (error) {
      log("lease renewal failed", { error: message(error) });
    }
  }

  function schedulePoll() {
    pollTimer = setTimeout(() => {
      polling = pollOnce().finally(() => {
        if (!stopping) schedulePoll();
      });
    }, timings.pollMs);
  }

  return {
    start() {
      polling = pollOnce().finally(schedulePoll);
      beatTimer = setInterval(() => void beatOnce(), timings.heartbeatMs);
    },
    pollOnce,
    beatOnce,
    async stop() {
      stopping = true;
      clearTimeout(pollTimer);
      await polling;
      const drained = Promise.all([...running.values()].map((entry) => entry.settled));
      let drainTimer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([drained, new Promise((resolve) => (drainTimer = setTimeout(resolve, timings.drainMs)))]);
      clearTimeout(drainTimer);
      for (const entry of running.values()) {
        entry.interrupted = true;
        entry.ending ??= "the worker stopped before the attempt finished";
        entry.proc.kill();
      }
      await Promise.all([...running.values()].map((entry) => entry.settled));
      clearInterval(beatTimer);
    },
    active: () => running.size,
  };
}
