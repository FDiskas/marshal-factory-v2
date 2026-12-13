import { ConnectedSource, type Role } from "@factory/core";
import { headers } from "next/headers";
import { AddPasskeyForm } from "@/components/account/add-passkey-form";
import { SettingsRow, SettingsRows, SettingsSection } from "@/components/kit/settings";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { auth } from "../../../../auth";
import { LINK_OUTCOMES } from "../../../../identity-links/link-flow";
import { linkRows } from "../../../../identity-links/link-rows";
import { requirePrincipal } from "../../../../principal";
import { db } from "../../../../services";
import { removePasskey } from "./actions";
import { LinkedAccounts, noticeOf } from "./linked-accounts";

export const dynamic = "force-dynamic";

const ROLE_LABEL: Record<Role, string> = { owner: "Owner", member: "Member" };

type Search = Promise<{ link?: string | string[]; provider?: string | string[] }>;

async function linkNotice(search: Search): Promise<string | null> {
  const { link, provider } = await search;
  const outcome = LINK_OUTCOMES.find((o) => o === link);
  const parsed = ConnectedSource.safeParse(provider);
  return outcome && parsed.success ? noticeOf(outcome, parsed.data) : null;
}

export default async function AccountPage({ searchParams }: { searchParams: Search }) {
  const me = await requirePrincipal();
  const passkeys = await auth().api.listPasskeys({ headers: await headers() });
  const rows = await linkRows(db().db, me.id);
  const notice = await linkNotice(searchParams);
  return (
    <>
      <SettingsSection title="Signed in">
        <SettingsRows>
          <SettingsRow label="GitHub login" help="You sign in with this GitHub account.">
            <span className="font-mono text-[13px]">{me.login}</span>
            <Badge variant="secondary">{ROLE_LABEL[me.role]}</Badge>
          </SettingsRow>
        </SettingsRows>
      </SettingsSection>
      <SettingsSection title="Passkeys" description="A passkey signs you in without GitHub. It stops working if you lose access to this factory.">
        <SettingsRows>
          {passkeys.length === 0 ? (
            <p className="px-4 py-3.5 text-muted-foreground text-sm">No passkeys yet.</p>
          ) : (
            <ul aria-label="Passkeys" className="divide-y">
              {passkeys.map((passkey) => (
                <li key={passkey.id} data-passkey={passkey.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-medium text-sm">{passkey.name || "Unnamed passkey"}</span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      Added <time dateTime={new Date(passkey.createdAt).toISOString()}>{new Date(passkey.createdAt).toISOString().slice(0, 10)}</time>
                    </span>
                  </div>
                  <form action={removePasskey}>
                    <input type="hidden" name="id" value={passkey.id} />
                    <Button type="submit" variant="outline" size="sm" aria-label={`Remove ${passkey.name || "unnamed passkey"}`}>
                      Remove
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <AddPasskeyForm />
        </SettingsRows>
      </SettingsSection>
      {(rows.length > 0 || notice) && <LinkedAccounts rows={rows} notice={notice} />}
    </>
  );
}
