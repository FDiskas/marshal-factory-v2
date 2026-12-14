import { gitHubApp } from "@factory/github";
import { FakeGitHub } from "@factory/testing";
import { expect, test } from "bun:test";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup as renderMarkup } from "react-dom/server";
import { WebhookSection, type WebhookView } from "../app/(dashboard)/setup/github-app/webhook-section";
import { type HookState, readHookState } from "./hook-state";

/** The section's Try again refreshes through the app router, which a page render provides. */
const router = { refresh: () => {} } as unknown as NonNullable<Parameters<typeof AppRouterContext.Provider>[0]["value"]>;
const renderToStaticMarkup = (node: ReactNode) => renderMarkup(createElement(AppRouterContext.Provider, { value: router }, node));

const ORIGIN = "https://factory-web.onrender.com";
const HERE = `${ORIGIN}/api/github/webhook`;

async function stateOf(setup: (github: FakeGitHub) => void): Promise<HookState> {
  const github = new FakeGitHub();
  setup(github);
  return readHookState(gitHubApp({ appId: github.appId, privateKey: github.privateKey }, { fetch: github.fetch }), ORIGIN);
}

const hook = (url: string) => ({ url, content_type: "json", secret: "s", insecure_ssl: "0" });

test("the App's webhook reads as here, elsewhere, missing or unknown, and a failing read does not throw", async () => {
  expect(await stateOf((g) => (g.hookConfig = hook(HERE)))).toEqual({ kind: "here", url: HERE });
  expect(await stateOf((g) => (g.hookConfig = hook("https://old.example/hook")))).toEqual({ kind: "elsewhere", url: "https://old.example/hook" });
  expect(await stateOf(() => {})).toEqual({ kind: "missing" });
  expect(await stateOf((g) => g.hookFailures.push(503))).toEqual({ kind: "unknown", error: expect.stringContaining("503") });
});

test("the setup page shows the operator's first step only when the App has no webhook, and names a hook pointed elsewhere", () => {
  const view: WebhookView = { origin: ORIGIN, slug: "marshal-factory-x", secretStored: false, events: [], hook: { kind: "missing" }, deliveries: [] };
  const page = (h: HookState) => renderToStaticMarkup(WebhookSection({ ...view, hook: h }));
  expect(page({ kind: "missing" })).toContain(`data-hook="missing"`);
  const text = (html: string) => html.replace(/<[^>]+>/g, "");
  expect(text(page({ kind: "missing" }))).toContain("set the Webhook URL to the URL above, tick Active, save, then press Configure webhook again.");
  expect(text(page({ kind: "missing" }))).toContain("In the App&#x27;s settings");
  expect(page({ kind: "missing" }), "the App's settings are a link, not a bare URL").toContain(`href="https://github.com/settings/apps/marshal-factory-x"`);
  expect(text(renderToStaticMarkup(WebhookSection({ ...view, secretStored: true, hook: { kind: "missing" } }))), "the copy names the button on screen").toContain("then press Rotate the webhook secret again.");
  expect(page({ kind: "here", url: HERE })).not.toContain("data-hook=");
  expect(page({ kind: "elsewhere", url: "https://old.example/hook" })).toContain("GitHub sends this App&#x27;s deliveries to <span class=\"break-all\">https://old.example/hook</span>");
  expect(page({ kind: "unknown", error: "GitHub GET /app/hook/config returned 503" })).toContain(`data-hook="unknown"`);
});
