import { sql } from "drizzle-orm";
import { describeDb, freshDatabase, type TestDatabase } from "@factory/testing";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { migrate } from "./migrate";
import { createDatabase, type Database } from "./pool";
import {
  cancelTaskRun,
  claimTaskRuns,
  expiredTaskRuns,
  postgresTasks,
  pruneTaskRuns,
  readTaskRun,
  recordTaskAttemptOutcome,
  renewTaskRunLeases,
  settleTaskAttempt,
  startTaskRun,
  TASK_RUN_KEY_MS,
  TASK_RUN_RETENTION_MS,
  taskRunStatus,
} from "./task-runs";

describeDb("the task queue on Postgres", () => {
  let database: TestDatabase;
  let pg: Database;
  beforeAll(async () => {
    database = await freshDatabase({ setup: migrate });
    pg = createDatabase(database.url, 4);
  });
  afterAll(async () => {
    await pg?.end();
    await database?.drop();
  });
  beforeEach(async () => {
    await pg.db.execute(sql`delete from task_runs`);
  });

  const ago = (ms: number) => sql`now() - make_interval(secs => ${ms / 1_000})`;

  test("a repeated key returns the first run, and a start without a key always makes a new one", async () => {
    const tasks = postgresTasks(pg.db);
    const first = await tasks.start("advanceJob", [{ job: "job_1" }], "advanceJob:job_1:intent:1");
    const again = await tasks.start("advanceJob", [{ job: "job_1", other: true }], "advanceJob:job_1:intent:1");
    expect(again.runId).toBe(first.runId);
    const [a, b] = await Promise.all([startTaskRun(pg.db, "ping", [], null), startTaskRun(pg.db, "ping", [], null)]);
    expect(a.runId).not.toBe(b.runId);
    expect((await readTaskRun(pg.db, first.runId))?.args).toEqual([{ job: "job_1" }]);
  });

  test("concurrent starts under one key converge on one run", async () => {
    const runs = await Promise.all(Array.from({ length: 8 }, () => startTaskRun(pg.db, "openPr", [1], "openPr:turn_1")));
    expect(new Set(runs.map((run) => run.runId)).size).toBe(1);
  });

  test("a key older than a day starts a new run, and the old run keeps its history", async () => {
    const old = await startTaskRun(pg.db, "reconcile", [], "reconcile:k");
    await pg.db.execute(sql`update task_runs set created_at = ${ago(TASK_RUN_KEY_MS + 60_000)} where id = ${old.runId}`);
    const fresh = await startTaskRun(pg.db, "reconcile", [], "reconcile:k");
    expect(fresh.runId).not.toBe(old.runId);
    expect(await readTaskRun(pg.db, old.runId)).not.toBeNull();
  });

  test("a claim takes due runs once, oldest first, and counts the attempt", async () => {
    const due = await startTaskRun(pg.db, "ping", [], null);
    const later = await startTaskRun(pg.db, "ping", [], null);
    await pg.db.execute(sql`update task_runs set available_at = now() + interval '1 hour' where id = ${later.runId}`);
    const [a, b] = await Promise.all([claimTaskRuns(pg.db, "w1", 5, 60_000), claimTaskRuns(pg.db, "w2", 5, 60_000)]);
    const claimed = [...(a ?? []), ...(b ?? [])];
    expect(claimed.map((run) => [run.id, run.attempt])).toEqual([[due.runId, 1]]);
    expect(await taskRunStatus(pg.db, due.runId)).toBe("running");
    expect(await claimTaskRuns(pg.db, "w1", 0, 60_000)).toEqual([]);
  });

  test("a success settles the run with the result its process recorded", async () => {
    const { runId } = await startTaskRun(pg.db, "ping", [], null);
    const [held] = await claimTaskRuns(pg.db, "w1", 1, 60_000);
    if (!held) throw new Error("nothing claimed");
    await recordTaskAttemptOutcome(pg.db, held, { result: { ok: true } });
    expect(await settleTaskAttempt(pg.db, held, { ok: true })).toBe(true);
    expect(await readTaskRun(pg.db, runId)).toMatchObject({ status: "succeeded", attempt: 1, result: { ok: true } });
    expect(await settleTaskAttempt(pg.db, held, { ok: true }), "a settled attempt is not settled twice").toBe(false);
  });

  test("a failure with a retry goes back to the queue keeping the process's error, and the last one fails the run", async () => {
    const { runId } = await startTaskRun(pg.db, "openPr", [], null);
    const [first] = await claimTaskRuns(pg.db, "w1", 1, 60_000);
    if (!first) throw new Error("nothing claimed");
    await recordTaskAttemptOutcome(pg.db, first, { error: "boom" });
    expect(await settleTaskAttempt(pg.db, first, { ok: false, error: null, retryInMs: 0 })).toBe(true);
    expect(await readTaskRun(pg.db, runId)).toMatchObject({ status: "pending", error: "boom" });
    const [second] = await claimTaskRuns(pg.db, "w2", 1, 60_000);
    expect(second?.attempt).toBe(2);
    if (!second) throw new Error("nothing claimed");
    expect(await settleTaskAttempt(pg.db, second, { ok: false, error: "killed by SIGKILL", retryInMs: null })).toBe(true);
    expect(await readTaskRun(pg.db, runId)).toMatchObject({ status: "failed", error: "killed by SIGKILL" });
  });

  test("a cancel wins over the attempt that was running, which can no longer renew or settle", async () => {
    const tasks = postgresTasks(pg.db);
    const { runId } = await tasks.start("runTurn", ["turn_1"], "runTurn:turn_1");
    const [held] = await claimTaskRuns(pg.db, "w1", 1, 60_000);
    if (!held) throw new Error("nothing claimed");
    expect(await tasks.cancel(runId)).toBe("canceled");
    expect(await renewTaskRunLeases(pg.db, "w1", [held], 60_000)).toEqual(new Set());
    expect(await settleTaskAttempt(pg.db, held, { ok: true })).toBe(false);
    expect(await tasks.status(runId)).toBe("canceled");
    expect(await tasks.cancel(runId)).toBe("over");
    expect(await tasks.cancel("trn-missing")).toBe("not_found");
  });

  test("an expired lease is reaped once, and only while it is still past due", async () => {
    await startTaskRun(pg.db, "runTurn", [], null);
    const [held] = await claimTaskRuns(pg.db, "dead", 1, 60_000);
    if (!held) throw new Error("nothing claimed");
    expect(await expiredTaskRuns(pg.db)).toEqual([]);
    expect(await renewTaskRunLeases(pg.db, "dead", [held], 60_000)).toEqual(new Set([held.id]));
    expect(await settleTaskAttempt(pg.db, held, { ok: false, error: "lease expired", retryInMs: 0 }, { expired: true }), "a live lease is not reaped").toBe(false);
    await pg.db.execute(sql`update task_runs set lease_until = now() - interval '1 second' where id = ${held.id}`);
    const [expired] = await expiredTaskRuns(pg.db);
    expect(expired).toEqual(held);
    if (!expired) throw new Error("nothing expired");
    const reaps = await Promise.all([1, 2].map(() => settleTaskAttempt(pg.db, expired, { ok: false, error: "lease expired", retryInMs: 0 }, { expired: true })));
    expect(reaps.filter(Boolean)).toHaveLength(1);
    expect(await taskRunStatus(pg.db, held.id)).toBe("pending");
  });

  test("ended runs are pruned after the retention window, and a pruned run reads as over", async () => {
    const { runId } = await startTaskRun(pg.db, "ping", [], null);
    const live = await startTaskRun(pg.db, "ping", [], null);
    await pg.db.execute(sql`update task_runs set status = 'succeeded', finished_at = ${ago(TASK_RUN_RETENTION_MS + 60_000)} where id = ${runId}`);
    expect(await pruneTaskRuns(pg.db)).toBe(1);
    expect(await taskRunStatus(pg.db, runId)).toBe("failed");
    expect(await taskRunStatus(pg.db, live.runId)).toBe("pending");
    expect(await cancelTaskRun(pg.db, runId)).toBe("not_found");
  });
});
