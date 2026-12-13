import { HARNESSES, isLiveLogin, isLoginProviderId, PROVIDER_IDS } from "@factory/core";
import { latestLogins, listConnections } from "@factory/db";
import { ProviderCard } from "@/components/connect/harness-card";
import { LoginPoller } from "@/components/connect/login-panel";
import { requireCan } from "../../../../principal";
import { db } from "../../../../services";
import { noticeOf } from "./result";

export const dynamic = "force-dynamic";

export default async function HarnessesPage({ searchParams }: { searchParams: Promise<{ result?: string | string[]; provider?: string | string[] }> }) {
  await requireCan("change_settings");
  const { result, provider } = await searchParams;
  const notice = noticeOf(result, provider);
  const [connectionRows, loginRows] = await Promise.all([listConnections(db().db), latestLogins(db().db)]);
  const connections = new Map(connectionRows.map((row) => [row.provider, row]));
  const logins = new Map(loginRows.map((row) => [row.provider, row]));
  const now = new Date();
  return (
    <>
      <p className="text-pretty text-muted-foreground text-sm">The harnesses a job can run on. Connect one with an API key or a subscription.</p>
      {notice ? (
        <p role="status" className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          {notice}
        </p>
      ) : null}
      <LoginPoller open={loginRows.some((login) => isLiveLogin(login, now))} />
      {PROVIDER_IDS.map((id) => (
        <ProviderCard key={id} spec={HARNESSES[id]} provider={id} connection={connections.get(id) ?? null} login={isLoginProviderId(id) ? (logins.get(id) ?? null) : null} now={now} />
      ))}
    </>
  );
}
