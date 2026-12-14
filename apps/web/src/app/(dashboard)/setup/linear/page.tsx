import { listRepos, recentDeliveries, sourceConfig } from "@factory/db";
import { LinearCheckAgain, LinearForm } from "@/components/setup/linear-form";
import { Page } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/kit/copy-button";
import { LiveRefresh } from "@/components/kit/live-refresh";
import { authConfig } from "../../../../auth";
import { requireCan } from "../../../../principal";
import { db } from "../../../../services";
import { pageTitle } from "@/lib/page-title";

export const metadata = pageTitle("Linear", "Setup");

export const dynamic = "force-dynamic";

const STATE = {
  connecting: { label: "Checking", variant: "outline" },
  connected: { label: "Connected", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
} as const;

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

export default async function LinearSetup() {
  await requireCan("change_settings");
  const [info, repos, deliveries] = await Promise.all([sourceConfig(db().db, "linear"), listRepos(db().db), recentDeliveries(db().db, "linear", 10)]);
  const base = authConfig(process.env).baseURL;
  const state = info ? STATE[info.state] : null;
  const callback = new URL("/account/link/linear/callback", base).toString();
  return (
    <Page
      parent={{ href: "/setup", label: "Setup" }}
      width="2xl"
      crumb="Linear"
      actions={
        state ? (
          <Badge variant={state.variant} data-linear-state={info?.state}>
            {state.label}
          </Badge>
        ) : (
          <Badge variant="outline" data-linear-state="none">
            Not connected
          </Badge>
        )
      }
    >
      <h1 className="sr-only">Linear</h1>
      <LiveRefresh active={info?.state === "connecting"} />
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          Add the <code>factory</code> label to an unstarted Linear issue to file it as a job. The factory comments on the issue, moves it through the team's states as the job goes, and reads answers from comments. Remove the label or cancel
          the issue to stop the job.
        </p>
      </header>
      {info?.state === "connected" && info.config.organizationName ? (
        <p className="text-sm" data-linear-organization>
          Connected to the {info.config.organizationName} workspace. Its webhook sends issue and comment changes from every public team to {info.config.webhookUrl ?? "the factory"}.
        </p>
      ) : null}
      {info?.state === "connected" && info.detail ? (
        <p role="alert" className="text-sm text-destructive-foreground" data-linear-warning>
          {sentence(info.detail)}
        </p>
      ) : null}
      {info?.state === "failed" ? (
        <p role="alert" className="text-sm text-destructive-foreground" data-linear-failure>
          {sentence(info.detail ?? "The last check failed")} Paste a working key and save, or fix it in Linear and check again.
        </p>
      ) : null}
      {info?.state === "connecting" ? (
        <p className="text-sm text-muted-foreground" data-linear-checking>
          Checking the key with Linear. This page updates when Linear answers.
        </p>
      ) : null}
      {info && info.state !== "connected" ? <LinearCheckAgain /> : null}
      <LinearForm saved={info !== null} repos={repos.filter((r) => r.enabled).map((r) => r.fullName)} defaultRepo={info?.config.defaultRepo ?? null} oauthClientId={info?.config.oauthClientId ?? null} />
      <section className="flex flex-col gap-2 text-sm">
        <h2 className="font-medium">Linking accounts</h2>
        <p className="text-pretty text-muted-foreground">To let members link their Linear account, create an OAuth application in Linear&apos;s API settings with this callback URL, then paste its client ID and secret above.</p>
        <div className="flex min-w-0 items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-xs">{callback}</code>
          <CopyButton text={callback} label="Copy the callback URL" className="shrink-0" />
        </div>
      </section>
      <section className="flex flex-col gap-2 text-sm">
        <h2 className="font-medium">Recent deliveries</h2>
        {deliveries.length === 0 ? (
          <p className="text-muted-foreground">No deliveries yet.</p>
        ) : (
          <ul aria-label="Recent Linear deliveries" className="flex flex-col divide-y rounded-lg ring-1 ring-foreground/10">
            {deliveries.map((d) => (
              <li key={d.id} className="flex justify-between gap-3 px-3 py-2">
                <span className="font-mono text-xs">{d.event}</span>
                <span className="truncate text-muted-foreground">{d.verdict}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Page>
  );
}
