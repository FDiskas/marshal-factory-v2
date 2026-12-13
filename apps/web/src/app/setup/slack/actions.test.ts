import { actorOf } from "@factory/core";
import { createDatabase, type Database, saveSourceConnection, sealingKeysFrom, sourceConfig, updateSourceConfig } from "@factory/db";
import { migrate } from "@factory/db/migrate";
import { describeDb, freshDatabase, type TestDatabase } from "@factory/testing";
import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import * as services from "../../../services";

let database: Database | undefined;

mock.module("../../../principal", () => ({
  requireCan: async () => ({ id: "owner1", actor: actorOf("owner1"), login: "octocat", role: "owner", sessionId: "s1" }),
}));
mock.module("../../../services", () => ({
  ...services,
  db: () => {
    if (!database) throw new Error("the action reached the database");
    return database;
  },
}));

const { changeSlackDestination } = await import("./actions");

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
      sealingKeysFrom({ FACTORY_ENCRYPTION_KEY: "n".repeat(32) }),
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
});
