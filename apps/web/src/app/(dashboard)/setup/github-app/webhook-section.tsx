import { ConnectionCard, ConnectionHeader } from "@/components/kit/connection";
import { LocalTime } from "@/components/local-time";
import { CheckMark, Unreachable } from "@/components/setup/setup-marks";
import type { RecentDelivery } from "@factory/db";
import { missingEvents, REQUIRED_APP_CONFIG, webhookUrl } from "@factory/github";
import type { HookState } from "../../../../github/hook-state";
import { WebhookButton, WebhookResult, WebhookRun } from "./webhook-button";
import { webhookButton } from "./webhook-copy";

export interface WebhookView {
  origin: string;
  slug: string;
  secretStored: boolean;
  /** A short hash of the stored secret, never the secret: it changes when a run stores a new one. */
  secretMark: string | null;
  events: readonly string[] | null;
  hook: HookState;
  deliveries: readonly RecentDelivery[];
}

const link = "underline underline-offset-4 hover:text-foreground";

export function WebhookSection({ origin, slug, secretStored, secretMark, events, hook, deliveries }: WebhookView) {
  const url = webhookUrl(origin);
  const missing = events ? missingEvents(events) : null;
  const settings = `https://github.com/settings/apps/${encodeURIComponent(slug)}`;
  const tone = !secretStored ? "off" : hook.kind === "here" && missing?.length === 0 ? "on" : "partial";
  const verb = webhookButton(secretStored);
  return (
    <WebhookRun>
    <ConnectionCard
      data-webhook={secretStored ? "configured" : "unconfigured"}
      header={
        <ConnectionHeader heading="h2" label="Webhook" mark="Webhook" tone={tone} status={secretStored ? "Secret stored, hidden" : "No secret yet"}>
          <WebhookButton secretStored={secretStored} mark={secretMark} />
        </ConnectionHeader>
      }
      footer="A delivery only tells the factory to read sooner: it polls GitHub either way."
    >
      <div className="flex flex-col gap-1 text-sm">
        <p className="flex flex-wrap items-center gap-2" data-secret={secretStored ? "present" : "missing"}>
          <span className="text-muted-foreground">URL</span>
          <code className="break-all font-mono text-xs">{url}</code>
        </p>
        <p className="text-pretty text-muted-foreground text-xs">{verb} seals a new secret and points the App&apos;s webhook at this URL. GitHub then signs every delivery with it.</p>
        <WebhookResult mark={secretMark} />
      </div>
      {hook.kind === "missing" && (
        <p className="rounded-lg bg-warning/8 px-3 py-2 text-sm text-warning-foreground" data-hook="missing" role="status">
          The App has no webhook yet. In the{" "}
          <a className={link} href={settings}>
            App&apos;s settings
          </a>{" "}
          set the Webhook URL to <code className="break-all font-mono text-xs">{url}</code>, tick Active, save, then press {verb} again.
        </p>
      )}
      {hook.kind === "elsewhere" && (
        <p className="text-sm" data-hook="elsewhere">
          GitHub sends this App&apos;s deliveries to <span className="break-all">{hook.url || "no URL"}</span>. Press {verb} to point it here.
        </p>
      )}
      {hook.kind === "unknown" && (
        <div data-hook="unknown">
          <Unreachable what="Could not read the App's webhook from GitHub." error={hook.error} />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <h3 className="font-medium text-sm">Remaining steps on GitHub</h3>
        <ul className="flex flex-col gap-1 text-sm">
          <li data-step="active" className="flex items-center gap-2">
            <CheckMark ok={false} />
            <span>
              Tick <strong className="font-medium">Active</strong> under Webhook in the{" "}
              <a className={link} href={settings}>
                App&apos;s settings
              </a>
              . No API can set it.
            </span>
          </li>
          {missing === null ? (
            <li data-event-state="unknown" className="flex items-center gap-2 text-muted-foreground">
              <CheckMark ok={false} />
              Could not read which events the App subscribes to.
            </li>
          ) : (
            REQUIRED_APP_CONFIG.events.map((event) => {
              const state = missing.includes(event) ? "missing" : "present";
              return (
                <li key={event} data-event={event} data-state={state} className="flex items-center gap-2">
                  <CheckMark ok={state === "present"} />
                  <span className={state === "present" ? "text-muted-foreground" : undefined}>
                    {state === "present" ? "Subscribed to" : "Subscribe to"} <code className="font-mono text-xs">{event}</code>
                  </span>
                </li>
              );
            })
          )}
        </ul>
        {missing && missing.length > 0 && (
          <p className="text-sm">
            Subscribe {missing.length === 1 ? "it" : "them"} under{" "}
            <a className={link} href={`${settings}/permissions`}>
              Permissions & events
            </a>
            , then save.
          </p>
        )}
      </div>
      <Deliveries deliveries={deliveries} />
    </ConnectionCard>
    </WebhookRun>
  );
}

function Deliveries({ deliveries }: { deliveries: readonly RecentDelivery[] }) {
  if (deliveries.length === 0) return <p className="text-muted-foreground text-sm">No signed delivery has arrived yet.</p>;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-medium text-sm">{deliveries.length === 1 ? "Last delivery" : `Last ${deliveries.length} deliveries`}</h3>
      <ol className="flex flex-col divide-y overflow-hidden rounded-lg border bg-background" data-deliveries={deliveries.length}>
        {deliveries.map((d) => (
          <li key={d.id} className="flex flex-col gap-0.5 px-3 py-2 text-sm" data-delivery={d.id} data-status="202" data-ms={d.ms ?? ""}>
            <span className="flex flex-wrap items-baseline gap-x-2">
              <code className="font-mono text-xs">{d.event}</code>
              <span className="text-muted-foreground tabular-nums">
                202 in {d.ms === null ? "?" : `${d.ms} ms`}, {d.verdict}
              </span>
            </span>
            <span className="flex flex-wrap gap-x-2 text-muted-foreground text-xs">
              <code className="break-all font-mono">{d.id}</code>
              <LocalTime iso={d.at.toISOString()} />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
