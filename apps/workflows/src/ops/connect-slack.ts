import { type Db, type SealingKeys, setSourceState, sourceOutbound, updateSourceConfig } from "@factory/db";
import { SlackApiError, type SlackFetch, slackApi, SlackRateLimited, tokenProblem } from "@factory/sources/slack-api";
import { z } from "zod";

export const ConnectSlackInput = z.strictObject({ savedAt: z.iso.datetime() });
export type ConnectSlackInput = z.infer<typeof ConnectSlackInput>;

export interface ConnectSlackDeps {
  db: Db;
  keys: SealingKeys;
  fetch?: SlackFetch;
}

export type ConnectSlackResult = { kind: "connected"; teamId: string } | { kind: "failed"; reason: string } | { kind: "superseded" };

const rateLimitedReason = (error: SlackRateLimited) =>
  `Slack rate-limited the token check until ${new Date(error.until).toISOString()}. After that, press Save on /setup/slack to check again.`;

/** Checks the token saved now, so a run for an older save or a retry converges on the current one, and writes only while that token is still saved. */
export async function connectSlack(deps: ConnectSlackDeps, _input: ConnectSlackInput): Promise<ConnectSlackResult> {
  const token = (await sourceOutbound(deps.db, deps.keys, "slack"))?.botToken;
  if (!token) return { kind: "superseded" };
  const stillSaved = async () => (await sourceOutbound(deps.db, deps.keys, "slack"))?.botToken === token;
  let who: Awaited<ReturnType<ReturnType<typeof slackApi>["authTest"]>>;
  try {
    who = await slackApi({ token, ...(deps.fetch ? { fetch: deps.fetch } : {}) }).authTest();
  } catch (error) {
    const reason = error instanceof SlackRateLimited ? rateLimitedReason(error) : error instanceof SlackApiError ? tokenProblem(error.code) : null;
    if (reason === null) throw error;
    if (!(await stillSaved())) return { kind: "superseded" };
    await setSourceState(deps.db, "slack", "failed", reason);
    return { kind: "failed", reason };
  }
  if (!(await stillSaved())) return { kind: "superseded" };
  await updateSourceConfig(deps.db, "slack", { teamId: who.teamId, teamName: who.teamName, botUserId: who.botUserId });
  await setSourceState(deps.db, "slack", "connected");
  return { kind: "connected", teamId: who.teamId };
}
