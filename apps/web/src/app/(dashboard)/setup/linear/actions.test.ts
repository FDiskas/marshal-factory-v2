import { actorOf } from "@factory/core";
import { createDatabase, type Database, schema, sealingKeysFrom, setSourceState, sourceOutbound } from "@factory/db";
import { migrate } from "@factory/db/migrate";
import { describeDb, freshDatabase, type TestDatabase } from "@factory/testing";
import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as services from "../../../../services";

let database: Database | undefined;
const started: string[] = [];
const KEYS = sealingKeysFrom({ FACTORY_ENCRYPTION_KEY: "l".repeat(32) });

mock.module("../../../../principal", () => ({
  requireCan: async () => ({ id: "owner1", actor: actorOf("owner1"), login: "octocat", role: "owner", sessionId: "s1" }),
}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("../../../../services", () => ({
  ...services,
  db: () => {
    if (!database) throw new Error("the action reached the database");
    return database;
  },
  sealingKey: () => KEYS,
  tasks: async () => ({ start: async (_task: string, _input: unknown, key: string) => (started.push(key), { runId: "trn-1" }) }),
}));

const { saveLinear } = await import("./actions");

const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ defaultRepo: "", oauthClientId: "", oauthClientSecret: "", ...fields })) form.set(name, value);
  return form;
};

describeDb("the Linear setup page's save action", () => {
  let pg: TestDatabase;
  const facts = () => database!.db.select({ payload: schema.events.payload }).from(schema.events).where(eq(schema.events.stream, "source:linear"));

  beforeAll(async () => {
    pg = await freshDatabase({ setup: migrate });
    database = createDatabase(pg.url, 1);
  });
  afterAll(async () => {
    await database?.end();
    await pg?.drop();
  });

  test("a save records one source.saved, and a repeat of its request writes nothing and only restarts a check still running", async () => {
    const older = formOf({ apiKey: "lin_api_older", requestId: crypto.randomUUID() });
    const newer = formOf({ apiKey: "lin_api_newer", requestId: crypto.randomUUID() });
    expect(await saveLinear({ kind: "idle" }, older)).toEqual({ kind: "checking" });
    expect(await saveLinear({ kind: "idle" }, newer)).toEqual({ kind: "checking" });
    const newerKey = started.at(-1);
    expect(await saveLinear({ kind: "idle" }, older), "the older form again, while the newer save is checking").toEqual({ kind: "checking" });
    expect(started.at(-1), "it starts the newer save's check again under the same key").toBe(newerKey);
    expect((await sourceOutbound(database!.db, KEYS, "linear", "candidate"))?.apiKey, "the newer key stays the candidate").toBe("lin_api_newer");

    await setSourceState(database!.db, "linear", "connected");
    const starts = started.length;
    expect(await saveLinear({ kind: "idle" }, older), "the older form again, once connected").toEqual({ kind: "saved" });
    expect(started).toHaveLength(starts);
    expect((await facts()).map((f) => f.payload)).toEqual([older, newer].map((form) => ({ by: actorOf("owner1"), request_id: form.get("requestId") })));
    expect(JSON.stringify(await facts())).not.toContain("lin_api");
  });

  test("a form with no request id saves nothing", async () => {
    const before = await facts();
    expect(await saveLinear({ kind: "idle" }, formOf({ apiKey: "lin_api_stale" }))).toEqual({ kind: "error", message: "The form is incomplete. Reload the page." });
    expect(await facts()).toEqual(before);
  });
});
