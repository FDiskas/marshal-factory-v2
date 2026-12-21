import { createDatabase, type Db, readTaskRun, recordTaskAttemptOutcome } from "@factory/db";
import type { TaskRegistry } from "./registry";
import { HANDLER_FAILED } from "./worker";

/** The attempt found nothing to run: its run is gone, no longer running, or names a task this build lacks. */
export const NOTHING_TO_RUN = 2;

const ERROR_CHARS = 8_000;

async function withDb<T>(url: string, use: (db: Db) => Promise<T>): Promise<T> {
  const database = createDatabase(url, 1);
  try {
    return await use(database.db);
  } finally {
    await database.end();
  }
}

/** A JSON round trip, so a result the run row cannot hold fails here, in the handler's attempt. */
const storable = (value: unknown): unknown => (value === undefined ? null : (JSON.parse(JSON.stringify(value)) as unknown));

/**
 * Runs one attempt of a run in this process and records its result or error on the run. The connection is not held while
 * the handler runs, since the handler opens its own. Returns the process's exit code.
 */
export async function runAttempt(registry: TaskRegistry, runId: string, databaseUrl: string): Promise<number> {
  const run = await withDb(databaseUrl, (db) => readTaskRun(db, runId));
  const definition = run ? registry.get(run.task) : undefined;
  if (!run || run.status !== "running" || !definition) {
    console.error(JSON.stringify({ level: "warn", component: "task", msg: "nothing to run", runId, status: run?.status ?? null, task: run?.task ?? null }));
    return NOTHING_TO_RUN;
  }
  let outcome: { result: unknown } | { error: string };
  try {
    outcome = { result: storable(await definition.run({ metadata: { taskRunId: run.id, attempt: run.attempt } }, ...run.args)) };
  } catch (error) {
    console.error(JSON.stringify({ level: "error", component: "task", msg: "task attempt threw", task: run.task, runId, attempt: run.attempt, error: error instanceof Error ? error.stack : String(error) }));
    outcome = { error: (error instanceof Error ? error.message : String(error)).slice(0, ERROR_CHARS) };
  }
  await withDb(databaseUrl, (db) => recordTaskAttemptOutcome(db, run, outcome));
  return "result" in outcome ? 0 : HANDLER_FAILED;
}
