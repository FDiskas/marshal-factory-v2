import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { awaitSchema, createDatabase } from "@factory/db";
import { runAttempt } from "./attempt";
import { registeredTasks, type TaskRegistry } from "./registry";
import { createWorker, type SpawnAttempt, WORKER_TIMINGS } from "./worker";

type Env = Record<string, string | undefined>;

/** Set on an attempt's own process: the run it serves. Without it the process is the worker. */
export const TASK_RUN_ENV = "FACTORY_TASK_RUN_ID";

export const DEFAULT_CONCURRENCY = 16;
const MAX_CONCURRENCY = 256;
/** The worker can start before web's migrate has finished. */
const WORKER_SCHEMA_WAIT_MS = 10 * 60_000;

export function workerConcurrency(env: Env): number {
  const raw = env.FACTORY_WORKER_CONCURRENCY;
  if (raw === undefined || raw === "") return DEFAULT_CONCURRENCY;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > MAX_CONCURRENCY) throw new Error(`FACTORY_WORKER_CONCURRENCY must be a whole number from 1 to ${MAX_CONCURRENCY}, not ${raw}`);
  return value;
}

const log = (msg: string, fields: Record<string, unknown> = {}) => console.error(JSON.stringify({ level: "info", component: "worker", msg, ...fields }));

/** Each attempt runs this same entry script again in its own process, as each Workflow run had its own instance. */
export const spawnAttempt =
  (env: Env, entry: readonly string[] = process.argv.slice(1)): SpawnAttempt =>
  (run) => {
    const childEnv = Object.fromEntries(Object.entries({ ...env, [TASK_RUN_ENV]: run.id }).filter((pair): pair is [string, string] => pair[1] !== undefined));
    const child = Bun.spawn([process.execPath, ...entry], { env: childEnv, stdio: ["ignore", "inherit", "inherit"] });
    return {
      exited: child.exited.then((code) => (child.signalCode === null ? { code, signal: null } : { code: null, signal: String(child.signalCode) })),
      kill: () => child.kill("SIGKILL"),
    };
  };

/** The entry script calls this after registering its tasks: it runs one attempt when told a run, and the worker otherwise. */
export async function serve(registry: TaskRegistry = registeredTasks(), env: Env = process.env): Promise<void> {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("the workflow service needs DATABASE_URL in its environment");
  const runId = env[TASK_RUN_ENV];
  if (runId) process.exit(await runAttempt(registry, runId, databaseUrl));

  const database = createDatabase(databaseUrl, 3);
  await awaitSchema(database.pool, { waitMs: WORKER_SCHEMA_WAIT_MS });
  const id = `${hostname()}:${process.pid}:${randomBytes(3).toString("hex")}`;
  const concurrency = workerConcurrency(env);
  const worker = createWorker({ db: database.db, id, registry, spawn: spawnAttempt(env), concurrency, timings: WORKER_TIMINGS, log });
  worker.start();
  log("worker started", { worker: id, concurrency, tasks: [...registry.keys()] });

  let stopping: Promise<void> | undefined;
  const shutdown = (signal: string) => {
    stopping ??= (async () => {
      log("worker stopping", { signal, active: worker.active() });
      await worker.stop();
      await database.end();
      process.exit(0);
    })();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
