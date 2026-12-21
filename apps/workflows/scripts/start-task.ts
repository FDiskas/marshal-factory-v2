// Starts one task run on the factory's queue, as the dashboard or the reactor would, and with --wait prints how it ended.
// Usage: DATABASE_URL=… bun apps/workflows/scripts/start-task.ts <task> ['[json args]'] [--key <idempotency key>] [--wait]
import { createDatabase, startTaskRun } from "@factory/db";
import { parseArgs } from "node:util";
import { awaitTaskRun } from "./acceptance/ops";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { key: { type: "string" }, wait: { type: "boolean", default: false } } });
const [task, rawArgs = "[]"] = positionals;
const databaseUrl = process.env.DATABASE_URL;
if (!task || !databaseUrl) {
  console.error("usage: DATABASE_URL=… bun apps/workflows/scripts/start-task.ts <task> ['[json args]'] [--key <idempotency key>] [--wait]");
  process.exit(2);
}
const args: unknown = JSON.parse(rawArgs);
if (!Array.isArray(args)) throw new Error("the task's args must be a JSON array, such as '[{\"job\":\"…\"}]'");
const database = createDatabase(databaseUrl, 2);
try {
  const { runId } = await startTaskRun(database.db, task, args, values.key ?? null);
  console.log(JSON.stringify({ runId, ...(values.wait ? await awaitTaskRun(database.db, runId) : {}) }, null, 2));
} finally {
  await database.end();
}
