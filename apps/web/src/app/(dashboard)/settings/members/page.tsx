import { OWNER_LOGIN_SETTING } from "@factory/core";
import { listMembers, resolveActors } from "@factory/db";
import { InviteForm, SeatActions } from "@/components/members/member-forms";
import { SettingsSection } from "@/components/kit/settings";
import { Badge } from "@/components/ui/badge";
import { authConfig } from "../../../../auth";
import { requireCan } from "../../../../principal";
import { db } from "../../../../services";

export const dynamic = "force-dynamic";

const DateOnly = ({ at }: { at: Date }) => <time dateTime={at.toISOString()}>{at.toISOString().slice(0, 10)}</time>;

const STATE = {
  invited: { label: "Invited", variant: "outline" },
  active: { label: "Member", variant: "secondary" },
  removed: { label: "Removed", variant: "secondary" },
} as const;

export default async function MembersPage() {
  await requireCan("manage_members");
  const rows = await listMembers(db().db);
  const inviters = await resolveActors(db().db, [...new Set(rows.map((row) => row.invitedBy))]);
  const owner = authConfig(process.env).ownerLogin?.trim();
  const now = new Date();
  return (
    <>
      <SettingsSection
        title="Invite"
        description="Invite a teammate by GitHub login. They sign in with GitHub through the link, once, within seven days. Members file, answer, steer, take over and merge; only the owner changes settings and members."
      >
        <InviteForm />
      </SettingsSection>
      <SettingsSection title="Members" action={<span className="text-muted-foreground text-xs tabular-nums">{rows.filter((row) => row.state === "active").length + (owner ? 1 : 0)} with access</span>}>
        <div className="overflow-hidden rounded-xl border bg-card">
          <table aria-label="Members" className="w-full text-[13px]">
            <thead className="text-left text-muted-foreground text-xs">
              <tr className="border-b">
                <th className="h-9 px-4 font-medium">GitHub login</th>
                <th className="h-9 pr-4 font-medium">State</th>
                <th className="hidden h-9 pr-4 font-medium sm:table-cell">Invited</th>
                <th className="hidden h-9 pr-4 font-medium sm:table-cell">Joined</th>
                <th className="h-9 pr-4 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {owner ? (
                <tr data-login={owner.toLowerCase()} data-state="owner">
                  <td className="h-11 px-4 font-medium">{owner}</td>
                  <td className="pr-4">
                    <Badge variant="secondary">Owner</Badge>
                  </td>
                  <td className="hidden pr-4 text-muted-foreground text-xs sm:table-cell">
                    Set by <span className="font-mono">{OWNER_LOGIN_SETTING}</span>
                  </td>
                  <td className="hidden sm:table-cell" />
                  <td />
                </tr>
              ) : null}
              {rows.map((row) => {
                const expired = row.state === "invited" && row.expiresAt !== null && row.expiresAt <= now;
                return (
                  <tr key={row.login} data-login={row.login} data-state={row.state}>
                    <td className="h-11 px-4 font-medium">{row.githubLogin ?? row.login}</td>
                    <td className="pr-4">
                      <Badge variant={expired ? "warning" : STATE[row.state].variant}>{expired ? "Invite expired" : STATE[row.state].label}</Badge>
                    </td>
                    <td className="hidden pr-4 text-muted-foreground text-xs tabular-nums sm:table-cell">
                      <DateOnly at={row.invitedAt} /> by {inviters[row.invitedBy] ?? row.invitedBy}
                    </td>
                    <td className="hidden pr-4 text-muted-foreground text-xs tabular-nums sm:table-cell">{row.joinedAt ? <DateOnly at={row.joinedAt} /> : null}</td>
                    <td className="py-2 pr-4 text-right">
                      <SeatActions login={row.login} state={row.state} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="border-t px-4 py-3 text-muted-foreground text-sm">No one is invited yet.</p> : null}
        </div>
      </SettingsSection>
    </>
  );
}
