import { schemaWaitMs } from "@factory/core";
import { awaitSchema, baseSnapshotStore, createDatabase } from "@factory/db";
import { buildBaseSnapshot, dockerSandboxApi, SandboxClient } from "@factory/sandbox";

type Env = Record<string, string | undefined>;

export async function runBuildBaseSnapshot(owner: string, env: Env = process.env) {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("buildBaseSnapshot needs DATABASE_URL in the environment");
  const sandboxes = new SandboxClient(dockerSandboxApi(env));
  const groupId = await sandboxes.defaultGroupId();
  const database = createDatabase(databaseUrl, 2);
  try {
    await awaitSchema(database.pool, { waitMs: schemaWaitMs("buildBaseSnapshot") });
    const result = await buildBaseSnapshot({ sandboxes, store: baseSnapshotStore(database), groupId, owner });
    const { id, provisionHash, snapshotId, sandboxGroupId } = result.snapshot;
    return { outcome: result.outcome, buildId: id, provisionHash, snapshotId, sandboxGroupId, ...(result.outcome === "built" ? { versions: result.versions } : {}) };
  } finally {
    await database.end();
  }
}
