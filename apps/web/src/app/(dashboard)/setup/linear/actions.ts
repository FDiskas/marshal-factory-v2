"use server";

import { connectLinearKey, RepoFullName } from "@factory/core";
import { isEnabledRepo, lockSourceConnection, patchSourceConnection, recordSourceSaved, saveSourceCandidate, sourceConfig } from "@factory/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCan } from "../../../../principal";
import { db, sealingKey, tasks } from "../../../../services";

export type LinearFormState = { kind: "idle" } | { kind: "checking" } | { kind: "saved" } | { kind: "error"; message: string };

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

async function startCheck(savedAt: Date, recheckedAt: Date | null): Promise<LinearFormState> {
  try {
    await (await tasks()).start("connectLinear", [{ savedAt: savedAt.toISOString() }], connectLinearKey(savedAt, recheckedAt));
  } catch (error) {
    console.error(JSON.stringify({ level: "warn", component: "web", msg: "connectLinear did not start", error: String(error) }));
    return { kind: "error", message: "Saved, but the check could not reach Render. Click Check again in a minute." };
  }
  return { kind: "checking" };
}

export async function saveLinear(_previous: LinearFormState, form: FormData): Promise<LinearFormState> {
  const owner = await requireCan("change_settings");
  const requestId = z.uuid().safeParse(form.get("requestId"));
  if (!requestId.success) return { kind: "error", message: "The form is incomplete. Reload the page." };
  const apiKey = field(form, "apiKey");
  const oauthClientId = field(form, "oauthClientId") || null;
  const oauthClientSecret = field(form, "oauthClientSecret") || null;
  const repo = field(form, "defaultRepo");
  const defaultRepo = repo ? RepoFullName.safeParse(repo) : null;
  if (defaultRepo && (!defaultRepo.success || !(await isEnabledRepo(db().db, defaultRepo.data)))) return { kind: "error", message: "Pick an enabled repository as the default." };
  const saved = await db().db.transaction(async (tx): Promise<LinearFormState | Date | "repeated"> => {
    const current = await lockSourceConnection(tx, sealingKey(), "linear");
    const sameClient = oauthClientId === (current?.config.oauthClientId ?? null);
    if (!apiKey) {
      if (!current) return { kind: "error", message: "Paste a Linear API key." };
      if (!sameClient || oauthClientSecret) return { kind: "error", message: "Paste the API key again to change the OAuth client." };
      await patchSourceConnection(tx, "linear", null, { config: { defaultRepo: defaultRepo?.data ?? null } });
      return { kind: "saved" };
    }
    const clientSecret = oauthClientId ? (oauthClientSecret ?? (sameClient ? (current?.inbound.oauthClientSecret ?? null) : null)) : null;
    if (oauthClientId && !clientSecret) return { kind: "error", message: "Paste the OAuth client secret that goes with the client id." };
    if (!(await recordSourceSaved(tx, "linear", owner.actor, requestId.data))) return "repeated";
    const config = current?.config;
    const { updatedAt } = await saveSourceCandidate(
      tx,
      sealingKey(),
      "linear",
      {
        config: {
          organizationId: config?.organizationId ?? null,
          organizationName: config?.organizationName ?? null,
          urlKey: config?.urlKey ?? null,
          webhookId: config?.webhookId ?? null,
          webhookUrl: config?.webhookUrl ?? null,
          defaultRepo: defaultRepo?.data ?? null,
          oauthClientId,
        },
        inbound: { webhookSecret: current?.inbound.webhookSecret ?? null, oauthClientSecret: clientSecret },
        outbound: { apiKey },
        state: "connecting",
      },
      owner.actor,
    );
    return updatedAt;
  });
  revalidatePath("/setup/linear");
  if (saved === "repeated") return startUnfinishedCheck();
  return saved instanceof Date ? startCheck(saved, null) : saved;
}

/** A repeated save wrote nothing, but the request that did may have ended before its check started. The start key dedupes it. */
async function startUnfinishedCheck(): Promise<LinearFormState> {
  const info = await sourceConfig(db().db, "linear");
  return info?.state === "connecting" ? startCheck(info.updatedAt, null) : { kind: "saved" };
}

export async function checkLinearAgain(): Promise<LinearFormState> {
  await requireCan("change_settings");
  const info = await sourceConfig(db().db, "linear");
  if (!info) return { kind: "error", message: "Paste a Linear API key." };
  await patchSourceConnection(db().db, "linear", info.updatedAt, { state: "connecting", detail: null });
  revalidatePath("/setup/linear");
  return startCheck(info.updatedAt, new Date());
}
