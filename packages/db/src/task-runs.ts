import { randomBytes } from "node:crypto";
import type { RunStatus, TaskStarter } from "@factory/core";
import { type SQL, sql } from "drizzle-orm";
import type { Queryable } from "./pool";

/** A repeated start within this long returns the first run; a later one starts a new run under the same key. */
export const TASK_RUN_KEY_MS = 24 * 3_600_000;
/** How long an ended run stays readable, long past its key's day, so a late status read still finds it. */
export const TASK_RUN_RETENTION_MS = 7 * 24 * 3_600_000;

export type TaskRunState = Exclude<RunStatus, "unknown">;

export const newTaskRunId = (): string => `trn-${randomBytes(12).toString("hex")}`;

const seconds = (ms: number): SQL => sql`make_interval(secs => ${ms / 1_000})`;

export async function startTaskRun(db: Queryable, task: string, args: unknown[], idempotencyKey: string | null): Promise<{ runId: string }> {
  for (let tries = 1; ; tries++) {
    if (idempotencyKey !== null) {
      await db.execute(sql`update task_runs set idempotency_key = null where idempotency_key = ${idempotencyKey} and created_at < now() - ${seconds(TASK_RUN_KEY_MS)}`);
    }
    const id = newTaskRunId();
    const { rows } = await db.execute<{ id: string }>(sql`
      insert into task_runs (id, task, args, idempotency_key) values (${id}, ${task}, ${JSON.stringify(args)}::jsonb, ${idempotencyKey})
      on conflict (idempotency_key) do nothing
      returning id`);
    if (rows[0]) return { runId: rows[0].id };
    const existing = await db.execute<{ id: string }>(sql`select id from task_runs where idempotency_key = ${idempotencyKey}`);
    if (existing.rows[0]) return { runId: existing.rows[0].id };
    if (tries >= 3) throw new Error(`could not start ${task} under key ${idempotencyKey}: the key's run kept changing`);
  }
}

/** A run is pruned only long after it ended, so a run that is not found is one that is over. */
export async function taskRunStatus(db: Queryable, runId: string): Promise<TaskRunState> {
  const { rows } = await db.execute<{ status: TaskRunState }>(sql`select status from task_runs where id = ${runId}`);
  return rows[0]?.status ?? "failed";
}

/** A cancelled run is not retried. Its worker sees the lease is gone at its next heartbeat and kills the attempt. */
export async function cancelTaskRun(db: Queryable, runId: string): Promise<"canceled" | "over" | "not_found"> {
  const { rows } = await db.execute<{ id: string }>(sql`
    update task_runs set status = 'canceled', finished_at = now(), lease_until = null
    where id = ${runId} and status in ('pending', 'running')
    returning id`);
  if (rows.length > 0) return "canceled";
  const found = await db.execute(sql`select 1 from task_runs where id = ${runId}`);
  return found.rows.length > 0 ? "over" : "not_found";
}

export const postgresTasks = (db: Queryable): TaskStarter => ({
  start: (task, args, idempotencyKey) => startTaskRun(db, task, args, idempotencyKey),
  status: (runId) => taskRunStatus(db, runId),
  cancel: (runId) => cancelTaskRun(db, runId),
});

/** One attempt of a run, as the worker that claimed it holds it. */
export type HeldTaskRun = {
  id: string;
  task: string;
  attempt: number;
  worker: string;
};

export async function claimTaskRuns(db: Queryable, worker: string, limit: number, leaseMs: number): Promise<HeldTaskRun[]> {
  if (limit <= 0) return [];
  const { rows } = await db.execute<HeldTaskRun>(sql`
    with next as (
      select id from task_runs
      where status = 'pending' and available_at <= now()
      order by available_at, created_at
      limit ${limit}
      for update skip locked
    )
    update task_runs r
    set status = 'running', attempt = r.attempt + 1, worker = ${worker}, lease_until = now() + ${seconds(leaseMs)}, started_at = coalesce(r.started_at, now())
    from next where r.id = next.id
    returning r.id, r.task, r.attempt, r.worker`);
  return rows;
}

const heldBy = (worker: string, runs: readonly Pick<HeldTaskRun, "id" | "attempt">[]): SQL =>
  sql`worker = ${worker} and status = 'running' and (id, attempt) in (${sql.join(
    runs.map((run) => sql`(${run.id}, ${run.attempt}::int)`),
    sql`, `,
  )})`;

/** Extends the leases this worker still holds and answers their ids; a run missing from the answer was cancelled or taken over. */
export async function renewTaskRunLeases(db: Queryable, worker: string, runs: readonly Pick<HeldTaskRun, "id" | "attempt">[], leaseMs: number): Promise<Set<string>> {
  if (runs.length === 0) return new Set();
  const { rows } = await db.execute<{ id: string }>(sql`update task_runs set lease_until = now() + ${seconds(leaseMs)} where ${heldBy(worker, runs)} returning id`);
  return new Set(rows.map((row) => row.id));
}

/**
 * How an attempt ended. A failure with `retryInMs` goes back to the queue that long from the database's clock; one without
 * it fails the run. A null `error` keeps the one the attempt's process recorded.
 */
export type AttemptEnd = { ok: true } | { ok: false; error: string | null; retryInMs: number | null };

/**
 * Only the attempt's own worker settles it, and only while the run is still running: a cancel or a takeover wins. A reaper
 * settles another worker's attempt with `expired`, which holds only while that lease is still past due.
 */
export async function settleTaskAttempt(db: Queryable, run: HeldTaskRun, end: AttemptEnd, { expired = false }: { expired?: boolean } = {}): Promise<boolean> {
  const where = expired ? sql`${heldBy(run.worker, [run])} and lease_until < now()` : heldBy(run.worker, [run]);
  const set = end.ok
    ? sql`status = 'succeeded', finished_at = now(), lease_until = null`
    : end.retryInMs !== null
      ? sql`status = 'pending', available_at = now() + ${seconds(end.retryInMs)}, worker = null, lease_until = null, error = coalesce(${end.error}, error)`
      : sql`status = 'failed', finished_at = now(), lease_until = null, error = coalesce(${end.error}, error)`;
  const { rows } = await db.execute(sql`update task_runs set ${set} where ${where} returning id`);
  return rows.length > 0;
}

/** Attempts whose worker stopped renewing their lease: it died, or lost the database for longer than a lease. */
export async function expiredTaskRuns(db: Queryable, limit = 100): Promise<HeldTaskRun[]> {
  const { rows } = await db.execute<HeldTaskRun>(sql`
    select id, task, attempt, worker from task_runs
    where status = 'running' and lease_until < now()
    order by lease_until
    limit ${limit}`);
  return rows;
}

export async function pruneTaskRuns(db: Queryable): Promise<number> {
  const { rowCount } = await db.execute(sql`delete from task_runs where status in ('succeeded', 'failed', 'canceled') and finished_at < now() - ${seconds(TASK_RUN_RETENTION_MS)}`);
  return rowCount ?? 0;
}

export type TaskRunView = {
  id: string;
  task: string;
  args: unknown[];
  status: TaskRunState;
  attempt: number;
  result: unknown;
  error: string | null;
};

export async function readTaskRun(db: Queryable, runId: string): Promise<TaskRunView | null> {
  const { rows } = await db.execute<TaskRunView>(sql`select id, task, args, status, attempt, result, error from task_runs where id = ${runId}`);
  return rows[0] ?? null;
}

/** What the attempt's own process reports. Its worker decides the run's status from how the process exited. */
export async function recordTaskAttemptOutcome(db: Queryable, run: Pick<HeldTaskRun, "id" | "attempt">, outcome: { result: unknown } | { error: string }): Promise<void> {
  const set = "result" in outcome ? sql`result = ${JSON.stringify(outcome.result ?? null)}::jsonb` : sql`error = ${outcome.error}`;
  await db.execute(sql`update task_runs set ${set} where id = ${run.id} and attempt = ${run.attempt}`);
}
