"use server";

import { z } from "zod";
import { requireCan } from "../../../../principal";
import { tasks } from "../../../../services";

/** `started`: the task runs; `rotate` says a secret was already stored. The page stays where it is either way. */
export type WebhookState = { kind: "idle" } | { kind: "started"; rotate: boolean } | { kind: "error"; message: string };

export async function configureWebhook(_previous: WebhookState, form: FormData): Promise<WebhookState> {
  await requireCan("change_settings");
  const requestId = z.uuid().safeParse(form.get("requestId"));
  if (!requestId.success) return { kind: "error", message: "The webhook form is incomplete. Reload the page." };
  try {
    await (await tasks()).start("configureWebhook", [], `configureWebhook:${requestId.data}`);
    return { kind: "started", rotate: form.get("rotate") === "true" };
  } catch (error) {
    console.error(JSON.stringify({ level: "warn", component: "web", msg: "configureWebhook did not start", error: String(error) }));
    return { kind: "error", message: "Render could not be reached, so nothing changed. Try again in a minute." };
  }
}
