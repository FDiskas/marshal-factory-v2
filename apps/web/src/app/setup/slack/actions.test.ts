import { actorOf } from "@factory/core";
import { createDatabase, type Database, listActivity, saveSourceConnection, schema, sealingKeysFrom, setSourceState, sourceConfig, sourceOutbound, updateSourceConfig } from "@factory/db";
import { migrate } from "@factory/db/migrate";
import { describeDb, freshDatabase, type TestDatabase } from "@factory/testing";
import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as services from "../../../services";

let database: Database | undefined;
const started: string[] = [];
const KEYS = sealingKeysFrom({ FACTORY_ENCRYPTION_KEY: "n".repeat(32) });

mock.module("../../../principal", () => ({
  requireCan: async () => ({ id: "owner1", actor: actorOf("owner1"), login: "octocat", role: "owner", sessionId: "s1" }),
}));
mock.module("../../../services", () => ({
  ...services,
  db: () => {
    if (!database) throw new Error("the action reached the database");
    return database;
  },
  sealingKey: () => KEYS,
  tasks: async () => ({ start: async (_task: string, _input: unknown, key: string) => (started.push(key), { runId: "trn-1" }) }),
}));

const { changeSlackDestination, saveSlack } = await import("./actions");

const CREDENTIALS = { botToken: "xoxb-fake-bot-token-0002", signingSecret: "a".repeat(32), clientId: "123.456", clientSecret: "b".repeat(32), notify: "owner_dm", channel: "" };
const redirectOf = (run: Promise<unknown>) => run.then(() => "", (thrown: { digest?: string }) => thrown.digest ?? "");

describeDb("the Slack setup page's destination action", () => {
  let pg: TestDatabase;

  beforeAll(async () => {
    pg = await freshDatabase({ setup: migrate });
    database = createDatabase(pg.url, 1);
  });
  afterAll(async () => {
    await database?.end();
    await pg?.drop();
  });

  test("saving a destination clears the problem and starts the owner's DM failure streak over", async () => {
    await saveSourceConnection(
      database!.db,
      KEYS,
      "slack",
      {
        config: { teamId: "T0FACTORY", teamName: "Factory Team", botUserId: "U0BOT", oauthClientId: null, notify: { kind: "owner_dm" }, notifyFrom: null },
        inbound: { signingSecret: "0".repeat(32), oauthClientSecret: null },
        outbound: { botToken: "xoxb-fake-bot-token-0001" },
        state: "connected",
      },
      actorOf("owner1"),
    );
    await updateSourceConfig(database!.db, "slack", { notifyFailures: 3, notifyProblem: "Slack would not open the owner's DM" });
    const form = new FormData();
    form.set("notify", "owner_dm");
    form.set("channel", "");
    const error = (await changeSlackDestination(form).catch((thrown: unknown) => thrown)) as { digest?: string };
    expect(error.digest).toContain("result=destination_saved");
    expect((await sourceConfig(database!.db, "slack"))?.config).toMatchObject({ notifyProblem: null, notifyFailures: 0 });
  });

  test("saving the credentials records one source.saved naming no credential, and resubmitting an older form changes nothing", async () => {
    const facts = () => database!.db.select({ type: schema.events.type, payload: schema.events.payload }).from(schema.events).where(eq(schema.events.stream, "source:slack"));
    const formOf = (fields: Record<string, string>) => {
      const form = new FormData();
      for (const [name, value] of Object.entries({ ...CREDENTIALS, ...fields })) form.set(name, value);
      return form;
    };
    const older = formOf({ requestId: crypto.randomUUID() });
    const newer = formOf({ requestId: crypto.randomUUID(), botToken: "xoxb-fake-bot-token-0003" });
    expect(await redirectOf(saveSlack(older))).toContain("result=connecting");
    expect(await redirectOf(saveSlack(newer))).toContain("result=connecting");
    const newerKey = started.at(-1);
    expect(await redirectOf(saveSlack(older)), "the older form again, while the newer save is still checking").toContain("result=connecting");
    expect(started.at(-1), "it starts the newer save's check again under the same key, which Render dedupes").toBe(newerKey);
    await setSourceState(database!.db, "slack", "connected");
    expect(await redirectOf(saveSlack(older)), "the older form again, once connected").toContain("result=repeated");
    expect((await sourceOutbound(database!.db, KEYS, "slack"))?.botToken, "the newer token stays").toBe("xoxb-fake-bot-token-0003");
    const saved = await facts();
    expect(saved.map((f) => f.payload)).toEqual([older, newer].map((form) => ({ by: actorOf("owner1"), request_id: form.get("requestId") })));
    expect(JSON.stringify(saved)).not.toContain("xoxb-");
    const [entry] = (await listActivity(database!.db, { limit: 1 })).entries;
    expect(entry).toMatchObject({ actor: actorOf("owner1"), action: "saved_source", subject: { kind: "source", source: "slack" } });

    expect(await redirectOf(saveSlack(formOf({ botToken: "xoxb-fake-bot-token-0004" }))), "a form with no request id saves nothing").toContain("result=stale_form");
    expect(await facts()).toHaveLength(2);
    expect((await sourceOutbound(database!.db, KEYS, "slack"))?.botToken).toBe("xoxb-fake-bot-token-0003");
  });
});
