import { createDatabase, type Database, type HeldTaskRun, postgresTasks, readTaskRun, startTaskRun } from "@factory/db";
import { migrate } from "@factory/db/migrate";
import { describeDb, freshDatabase, type TestDatabase } from "@factory/testing";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import type { TaskDefinition, TaskRegistry } from "./registry";
import { spawnAttempt } from "./serve";
import { type AttemptExit, createWorker, HANDLER_FAILED, type SpawnAttempt, type Worker, WORKER_TIMINGS } from "./worker";

const FIXTURE_ENTRY = fileURLToPath(new URL("./fixtures/entry.ts", import.meta.url));

type FakeProcess = { run: HeldTaskRun; killed: boolean; exit: (exit: AttemptExit) => void };

function fakeProcesses() {
  const started: FakeProcess[] = [];
  const spawn: SpawnAttempt = (run) => {
    let resolve!: (exit: AttemptExit) => void;
    const exited = new Promise<AttemptExit>((r) => (resolve = r));
    const proc: FakeProcess = { run, killed: false, exit: (exit) => resolve(exit) };
    started.push(proc);
    return {
      exited,
      kill: () => {
        proc.killed = true;
        resolve({ code: null, signal: "SIGKILL" });
      },
    };
  };
  return { spawn, started };
}

const registryOf = (...definitions: Omit<TaskDefinition, "run">[]): TaskRegistry => new Map(definitions.map((d) => [d.name, { ...d, run: () => null }]));

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, what: string): Promise<T> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}: last saw ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describeDb("the workflow worker", () => {
  let database: TestDatabase;
  let pg: Database;
  const workers: Worker[] = [];
  beforeAll(async () => {
    database = await freshDatabase({ setup: migrate });
    pg = createDatabase(database.url, 4);
  });
  afterAll(async () => {
    await pg?.end();
    await database?.drop();
  });
  beforeEach(async () => {
    await Promise.all(workers.splice(0).map((w) => w.stop()));
    await pg.db.execute(sql`delete from task_runs`);
  });

  const once = { maxRetries: 0, waitDurationMs: 0, backoffScaling: 1 };
  const twice = { maxRetries: 1, waitDurationMs: 0, backoffScaling: 1 };

  function worker(registry: TaskRegistry, spawn: SpawnAttempt, overrides: Partial<{ concurrency: number; drainMs: number; id: string }> = {}) {
    const created = createWorker({
      db: pg.db,
      id: overrides.id ?? "test-worker",
      registry,
      spawn,
      concurrency: overrides.concurrency ?? 4,
      timings: { ...WORKER_TIMINGS, drainMs: overrides.drainMs ?? 50 },
      log: () => {},
    });
    workers.push(created);
    return created;
  }

  const run = (runId: string) => readTaskRun(pg.db, runId);

  test("an attempt that exits 0 settles its run as succeeded", async () => {
    const { spawn, started } = fakeProcesses();
    const w = worker(registryOf({ name: "ping", retry: once }), spawn);
    const { runId } = await startTaskRun(pg.db, "ping", [], null);
    await w.pollOnce();
    expect(started.map((p) => [p.run.id, p.run.attempt])).toEqual([[runId, 1]]);
    started[0]?.exit({ code: 0, signal: null });
    expect((await until(() => run(runId), (r) => r?.status !== "running", "the run to settle"))?.status).toBe("succeeded");
    expect(w.active()).toBe(0);
  });

  test("a failed attempt is retried by its policy, and the last failure fails the run", async () => {
    const { spawn, started } = fakeProcesses();
    const w = worker(registryOf({ name: "flaky", retry: twice }), spawn);
    const { runId } = await startTaskRun(pg.db, "flaky", [], null);
    await w.pollOnce();
    started[0]?.exit({ code: HANDLER_FAILED, signal: null });
    await until(() => run(runId), (r) => r?.status === "pending", "the retry to queue");
    await w.pollOnce();
    expect(started[1]?.run.attempt).toBe(2);
    started[1]?.exit({ code: 137, signal: null });
    expect(await until(() => run(runId), (r) => r?.status === "failed", "the run to fail")).toMatchObject({ attempt: 2, error: "the attempt's process exited with code 137" });
  });

  test("an attempt past its timeout is killed and fails with the timeout as its error", async () => {
    const { spawn, started } = fakeProcesses();
    const w = worker(registryOf({ name: "slow", timeoutSeconds: 0.05 }), spawn);
    const { runId } = await startTaskRun(pg.db, "slow", [], null);
    await w.pollOnce();
    expect(await until(() => run(runId), (r) => r?.status === "failed", "the timeout")).toMatchObject({ error: "the attempt timed out after 0.05 s" });
    expect(started[0]?.killed).toBe(true);
  });

  test("a cancelled run's attempt is killed at the next heartbeat and the run stays cancelled", async () => {
    const { spawn, started } = fakeProcesses();
    const w = worker(registryOf({ name: "runTurn", retry: twice }), spawn);
    const tasks = postgresTasks(pg.db);
    const { runId } = await tasks.start("runTurn", ["turn_1"], "runTurn:turn_1");
    await w.pollOnce();
    expect(await tasks.cancel(runId)).toBe("canceled");
    await w.beatOnce();
    expect(started[0]?.killed).toBe(true);
    await until(async () => w.active(), (n) => n === 0, "the attempt to leave");
    expect(await tasks.status(runId)).toBe("canceled");
  });

  test("a worker runs at most its concurrency at once, and an unknown task fails without a process", async () => {
    const { spawn, started } = fakeProcesses();
    const w = worker(registryOf({ name: "ping" }), spawn, { concurrency: 2 });
    for (let i = 0; i < 3; i++) await startTaskRun(pg.db, "ping", [i], null);
    const unknown = await startTaskRun(pg.db, "nope", [], null);
    await pg.db.execute(sql`update task_runs set available_at = now() - interval '1 minute' where id = ${unknown.runId}`);
    await w.pollOnce();
    expect(await until(() => run(unknown.runId), (r) => r?.status === "failed", "the unknown task to fail")).toMatchObject({ error: "no task named nope is registered on this worker" });
    await w.pollOnce();
    expect(started).toHaveLength(2);
    expect(w.active()).toBe(2);
  });

  test("a stop lets attempts drain, then kills the rest and puts them back in the queue if they have attempts left", async () => {
    const { spawn, started } = fakeProcesses();
    const w = worker(registryOf({ name: "long", retry: twice }, { name: "lone" }), spawn, { drainMs: 30 });
    const long = await startTaskRun(pg.db, "long", [], null);
    const lone = await startTaskRun(pg.db, "lone", [], null);
    await w.pollOnce();
    await w.stop();
    expect(started.every((p) => p.killed)).toBe(true);
    expect(await run(long.runId)).toMatchObject({ status: "pending", attempt: 1, error: "the worker stopped before the attempt finished" });
    expect(await run(lone.runId)).toMatchObject({ status: "failed" });
    await w.pollOnce();
    expect(started, "a stopped worker claims nothing").toHaveLength(2);
  });

  test("another worker's expired lease is reaped into a retry, and the attempt runs again here", async () => {
    const { spawn, started } = fakeProcesses();
    const w = worker(registryOf({ name: "runTurn", retry: twice }), spawn);
    const { runId } = await startTaskRun(pg.db, "runTurn", [], null);
    await pg.db.execute(sql`update task_runs set status = 'running', attempt = 1, worker = 'dead-worker', lease_until = now() - interval '1 second' where id = ${runId}`);
    await w.pollOnce();
    expect(started.map((p) => p.run.attempt)).toEqual([2]);
    expect(await run(runId)).toMatchObject({ status: "running", error: "worker dead-worker stopped renewing the attempt's lease" });
  });

  test("a real attempt process runs its handler with the run's args and records the result or the error", async () => {
    const w = worker(registryOf({ name: "echo" }, { name: "boom" }), spawnAttempt({ ...process.env, DATABASE_URL: database.url }, [FIXTURE_ENTRY]));
    const echo = await startTaskRun(pg.db, "echo", [{ job: "job_1" }, 2], null);
    const boom = await startTaskRun(pg.db, "boom", [], null);
    await w.pollOnce();
    expect(await until(() => run(echo.runId), (r) => r?.status !== "running", "echo to settle")).toMatchObject({ status: "succeeded", result: { args: [{ job: "job_1" }, 2], attempt: 1, runId: echo.runId } });
    expect(await until(() => run(boom.runId), (r) => r?.status !== "running", "boom to settle")).toMatchObject({ status: "failed", error: "boom" });
  }, 30_000);
});
