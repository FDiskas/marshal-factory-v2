// Adapted from render-examples/software-factory (MIT, © 2026 Render Services, Inc.), app/db/migrate.ts@21ce196
import { type MigrationMeta, readMigrationFiles } from "drizzle-orm/migrator";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url));
const LOCK_NOT_AVAILABLE = "55P03";

export interface MigrateOptions {
  migrationsFolder?: string;
  /** How long one statement may wait for a table lock before the run gives up and retries. */
  lockTimeoutMs?: number;
  attempts?: number;
  /** The wait after the first lock timeout; it doubles after each further one. */
  backoffMs?: number;
}

/**
 * Applies pending drizzle-kit migrations, each in its own transaction, in drizzle's bookkeeping table. A session lock keeps
 * two processes starting at once from both applying them. Every statement waits at most `lockTimeoutMs` for a lock, so a
 * migration queued behind a long reader never queues every write behind itself; the run then retries with backoff.
 * A migration that uses CONCURRENTLY runs statement by statement outside a transaction, as Postgres requires.
 */
export async function migrate(connectionString: string, { migrationsFolder = MIGRATIONS, lockTimeoutMs = 5_000, attempts = 5, backoffMs = 1_000 }: MigrateOptions = {}): Promise<void> {
  const migrations = readMigrationFiles({ migrationsFolder });
  const client = new pg.Client({ connectionString, options: "-c jit=off" });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(hashtext('software-factory:migrate'))");
    await client.query("select set_config('lock_timeout', $1, false)", [`${lockTimeoutMs}ms`]);
    for (let attempt = 1; ; attempt++) {
      try {
        return await applyPending(client, migrations);
      } catch (error) {
        if ((error as { code?: string }).code !== LOCK_NOT_AVAILABLE || attempt >= attempts) throw error;
        const waitMs = backoffMs * 2 ** (attempt - 1);
        console.error(JSON.stringify({ level: "warn", msg: "a migration timed out waiting for a lock; retrying", attempt, waitMs }));
        await sleep(waitMs);
      }
    }
  } finally {
    await client.end();
  }
}

async function applyPending(client: pg.Client, migrations: MigrationMeta[]): Promise<void> {
  await client.query("create schema if not exists drizzle");
  await client.query("create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)");
  const { rows } = await client.query<{ created_at: string }>("select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1");
  const newest = rows[0] ? Number(rows[0].created_at) : -Infinity;
  for (const migration of migrations.filter((m) => m.folderMillis > newest)) {
    const inTransaction = !migration.sql.some((statement) => /\bconcurrently\b/i.test(statement));
    if (inTransaction) await client.query("begin");
    try {
      for (const statement of migration.sql) await client.query(statement);
      await client.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)", [migration.hash, migration.folderMillis]);
      if (inTransaction) await client.query("commit");
    } catch (error) {
      if (inTransaction) await client.query("rollback");
      throw error;
    }
  }
}
