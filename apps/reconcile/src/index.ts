import { createDatabase, postgresTasks } from "@factory/db";
import { tick } from "./tick";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("the reconcile cron needs DATABASE_URL in its environment");
const database = createDatabase(databaseUrl, 1);
const tasks = postgresTasks(database.db);

const log = (level: "info" | "error", msg: string, fields: Record<string, unknown> = {}) => console.info(JSON.stringify({ level, component: "reconcile-cron", msg, ...fields }));

async function runTick(): Promise<void> {
  try {
    const result = await tick(tasks, database.db, new Date());
    log("info", result.started ? "reconcile started" : "nothing due", { ...result });
  } catch (error) {
    log("error", "tick failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

/** A second past each minute, so the tick's minute is the one just begun. */
const untilNextMinute = (now: number) => 60_000 - (now % 60_000) + 1_000;

if (process.argv.includes("--once")) {
  await runTick();
  await database.end();
} else {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    timer = setTimeout(() => void runTick().finally(schedule), untilNextMinute(Date.now()));
  };
  const stop = () => {
    clearTimeout(timer);
    void database.end().finally(() => process.exit(0));
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  await runTick();
  schedule();
}
