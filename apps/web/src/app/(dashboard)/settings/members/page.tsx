import { OWNER_LOGIN_SETTING } from "@factory/core";
import { listMembers, type MemberRow, resolveActors } from "@factory/db";
import { LockIcon, MailIcon } from "lucide-react";
import type { ReactNode } from "react";
import { InviteForm, MemberMenu, NewLink, RevokeButton, SeatList, SeatRow } from "@/components/members/member-forms";
import { SettingsHeader } from "@/components/kit/settings";
import { LocalTime } from "@/components/local-time";
import { settingsSection } from "@/components/settings/sections";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { authConfig } from "../../../../auth";
import { requireCan } from "../../../../principal";
import { db } from "../../../../services";

export const dynamic = "force-dynamic";

const DateOnly = ({ at }: { at: Date }) => <LocalTime iso={at.toISOString()} format="date" />;

const initials = (login: string) => login.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase();

const grid = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_6.5rem_2rem]";

function Person({ login, note }: { login: string; note: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar className="size-8">
        <AvatarFallback className="bg-foreground font-medium text-background text-xs">{initials(login)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate font-medium text-sm">{login}</p>
        <p className="truncate text-muted-foreground text-xs">{note}</p>
      </div>
    </div>
  );
}

function SubList({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <>
      <h3 className="mt-3 flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
        {title}
        <span className="tabular-nums">{count}</span>
      </h3>
      <div className="overflow-hidden rounded-xl border bg-card">{children}</div>
    </>
  );
}

function PendingRow({ row, inviter, now }: { row: MemberRow; inviter: string; now: Date }) {
  const expired = row.state === "invited" && row.expiresAt !== null && row.expiresAt <= now;
  return (
    <SeatRow login={row.login} state={row.state}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed text-muted-foreground">
            <MailIcon className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-2 font-medium text-sm">
              <span className="truncate">{row.githubLogin ?? row.login}</span>
              {expired ? (
                <Badge size="sm" variant="warning">
                  Invite expired
                </Badge>
              ) : row.state === "removed" ? (
                <Badge size="sm" variant="outline">
                  Removed
                </Badge>
              ) : null}
            </p>
            <p className="truncate text-muted-foreground text-xs tabular-nums">
              {row.state === "removed" && row.removedAt ? (
                <>
                  Removed <DateOnly at={row.removedAt} />
                </>
              ) : (
                <>
                  Invited <DateOnly at={row.invitedAt} /> by {inviter}
                </>
              )}
            </p>
          </div>
        </div>
        <div className="ms-11 flex flex-wrap items-center gap-1.5 sm:ms-auto">
          <NewLink login={row.login} />
          {row.state === "invited" ? <RevokeButton login={row.login} /> : null}
        </div>
      </div>
    </SeatRow>
  );
}

export default async function MembersPage() {
  await requireCan("manage_members");
  const rows = await listMembers(db().db);
  const inviters = await resolveActors(db().db, [...new Set(rows.map((row) => row.invitedBy))]);
  const owner = authConfig(process.env).ownerLogin?.trim();
  const now = new Date();
  const active = rows.filter((row) => row.state === "active");
  const pending = rows.filter((row) => row.state === "invited");
  const removed = rows.filter((row) => row.state === "removed");
  const people = active.length + (owner ? 1 : 0);
  const { label, description } = settingsSection("/settings/members");
  return (
    <>
      <SettingsHeader title={label} description={description} />
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-medium text-sm">Invite people</h2>
          <p className="text-pretty text-muted-foreground text-sm">They sign in with GitHub through the link, once, within seven days. A new invite for the same login replaces its link.</p>
        </div>
        <InviteForm />
      </section>
      <section aria-label="Members" className="flex flex-col gap-3">
        <div>
          <h2 className="font-medium text-sm">Members</h2>
          <p className="text-muted-foreground text-sm tabular-nums">
            {people} {people === 1 ? "person has" : "people have"} access.
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="hidden grid-cols-[minmax(0,1fr)_8rem_6.5rem_2rem] items-center gap-4 border-b px-4 py-2.5 font-medium text-muted-foreground text-xs sm:grid">
            <span>GitHub login</span>
            <span>Role</span>
            <span>Joined</span>
            <span className="sr-only">Actions</span>
          </div>
          <SeatList label="People with access">
            {owner ? (
              <SeatRow key={`owner:${owner}`} login={owner.toLowerCase()} state="owner">
                <div className={grid}>
                  <Person login={owner} note={<>Set by <span className="font-mono">{OWNER_LOGIN_SETTING}</span></>} />
                  <div className="col-start-1 row-start-2 flex items-center ps-11 sm:col-start-auto sm:row-start-auto sm:ps-0">
                    <span className="flex h-8 items-center gap-1.5 px-0.5 text-sm sm:h-7">
                      Owner
                      <LockIcon aria-label="Fixed" className="size-3 text-muted-foreground" />
                    </span>
                  </div>
                  <span className="hidden text-muted-foreground text-sm sm:block" />
                  <span aria-hidden className="col-start-2 row-start-1 size-8 sm:col-start-auto sm:row-start-auto sm:size-7" />
                </div>
              </SeatRow>
            ) : null}
            {active.map((row) => (
              <SeatRow key={row.login} login={row.login} state={row.state}>
                <div className={grid}>
                  <Person login={row.githubLogin ?? row.login} note={<>Invited by {inviters[row.invitedBy] ?? row.invitedBy}</>} />
                  <div className="col-start-1 row-start-2 flex items-center gap-3 ps-11 sm:col-start-auto sm:row-start-auto sm:ps-0">
                    <span className="flex h-8 items-center px-0.5 text-sm sm:h-7">Member</span>
                    <span className="text-muted-foreground text-xs tabular-nums sm:hidden">{row.joinedAt ? <>Joined <DateOnly at={row.joinedAt} /></> : null}</span>
                  </div>
                  <span className="hidden text-muted-foreground text-sm tabular-nums sm:block">{row.joinedAt ? <DateOnly at={row.joinedAt} /> : null}</span>
                  <MemberMenu login={row.login} />
                </div>
              </SeatRow>
            ))}
          </SeatList>
        </div>
        <SubList title="Invites" count={pending.length}>
          <SeatList label="Invites">
            {[...pending, ...removed].map((row) => (
              <PendingRow key={row.login} row={row} inviter={inviters[row.invitedBy] ?? row.invitedBy} now={now} />
            ))}
          </SeatList>
          {pending.length + removed.length === 0 ? <p className="px-4 py-6 text-center text-muted-foreground text-sm">No invites waiting.</p> : null}
        </SubList>
      </section>
    </>
  );
}
