import { ConnectedSource, type Role } from "@factory/core";
import { headers } from "next/headers";
import { AddPasskeyForm } from "@/components/account/add-passkey-form";
import { SettingsHeader, SettingsSection } from "@/components/kit/settings";
import { settingsSection } from "@/components/settings/sections";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { FingerprintIcon } from "lucide-react";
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
  const { label, description } = settingsSection("/settings/account");
  return (
    <>
      <SettingsHeader title={label} description={description} />
      <SettingsSection title="Signed in" description="You sign in with this GitHub account.">
        <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3.5">
          <Avatar className="size-8">
            <AvatarFallback className="bg-foreground font-medium text-background text-xs">{me.login.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-medium font-mono text-[13px]">{me.login}</span>
            <span className="text-muted-foreground text-xs">GitHub login</span>
          </div>
          <Badge variant="secondary">{ROLE_LABEL[me.role]}</Badge>
        </div>
      </SettingsSection>
      <SettingsSection title="Passkeys" description="Sign in without GitHub, with your fingerprint, face or a security key. A passkey stops working if you lose access to this factory.">
        <div className="overflow-hidden rounded-xl border bg-card">
          {passkeys.length === 0 ? (
            <p className="px-4 py-6 text-center text-muted-foreground text-sm">No passkeys yet.</p>
          ) : (
            <>
              <div className="hidden grid-cols-[minmax(0,1fr)_7.5rem_5.5rem] gap-4 border-b px-4 py-2.5 font-medium text-muted-foreground text-xs sm:grid">
                <span>Name</span>
                <span>Added</span>
                <span className="sr-only">Actions</span>
              </div>
              <ul aria-label="Passkeys">
                {passkeys.map((passkey) => {
                  const name = passkey.name || "Unnamed passkey";
                  const added = new Date(passkey.createdAt).toISOString();
                  return (
                    <li key={passkey.id} data-passkey={passkey.id} className="flex items-center gap-3 border-t px-4 py-3 first:border-t-0 sm:grid sm:grid-cols-[minmax(0,1fr)_7.5rem_5.5rem] sm:gap-4">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground">
                          <FingerprintIcon className="size-4" />
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium text-sm">{name}</span>
                          <span className="truncate text-muted-foreground text-xs tabular-nums sm:hidden">
                            Added <time dateTime={added}>{added.slice(0, 10)}</time>
                          </span>
                        </div>
                      </div>
                      <time dateTime={added} className="hidden text-muted-foreground text-sm tabular-nums sm:block">
                        {added.slice(0, 10)}
                      </time>
                      <form action={removePasskey} className="flex justify-end">
                        <input type="hidden" name="id" value={passkey.id} />
                        <Button type="submit" variant="ghost" size="sm" aria-label={`Remove ${passkey.name || "unnamed passkey"}`}>
                          Remove
                        </Button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <AddPasskeyForm />
        </div>
      </SettingsSection>
      {(rows.length > 0 || notice) && <LinkedAccounts rows={rows} notice={notice} />}
    </>
  );
}
