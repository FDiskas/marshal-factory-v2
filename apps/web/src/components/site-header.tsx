import { can, type Role } from "@factory/core";
import { ActivityIcon, FolderGitIcon, HeartPulseIcon, KeyRoundIcon, ListChecksIcon, ListIcon, LogOutIcon, PlugIcon, ReceiptIcon, SlidersHorizontalIcon, UserIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { InboxLink } from "@/components/inbox/inbox-link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

const label = "sr-only sm:not-sr-only";

export function SiteHeader({ login, role }: { login: string; role: Role }) {
  return (
    <header className="border-b">
      <div className="flex h-12 items-center justify-between gap-2 px-4 sm:gap-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight whitespace-nowrap">
          <span aria-hidden className="size-2 rounded-full bg-foreground" />
          <span className={label}>Marshal Factory</span>
        </Link>
        <div className="flex min-w-0 items-center gap-0.5 sm:gap-1">
          <Button variant="ghost" size="sm" render={<Link href="/account" aria-label="Account" />}>
            <UserIcon aria-hidden className="sm:hidden" />
            <span className={label}>{login}</span>
          </Button>
          <InboxLink />
          <Button variant="ghost" size="sm" render={<Link href="/activity" aria-label="Activity" />}>
            <ActivityIcon aria-hidden className="sm:hidden" />
            <span className={label}>Activity</span>
          </Button>
          <Button variant="ghost" size="sm" render={<Link href="/jobs" aria-label="Jobs" />}>
            <ListIcon aria-hidden className="sm:hidden" />
            <span className={label}>Jobs</span>
          </Button>
          <Button variant="ghost" size="sm" render={<Link href="/spend" aria-label="Spend" />}>
            <ReceiptIcon aria-hidden className="sm:hidden" />
            <span className={label}>Spend</span>
          </Button>
          <Button variant="ghost" size="sm" render={<Link href="/health" aria-label="Health" />}>
            <HeartPulseIcon aria-hidden className="sm:hidden" />
            <span className={label}>Health</span>
          </Button>
          {can(role, "change_settings") && (
            <>
              <Button variant="ghost" size="sm" render={<Link href="/repos" aria-label="Repositories" />}>
                <FolderGitIcon aria-hidden className="sm:hidden" />
                <span className={label}>Repositories</span>
              </Button>
              <Button variant="ghost" size="sm" render={<Link href="/settings" aria-label="Settings" />}>
                <SlidersHorizontalIcon aria-hidden className="sm:hidden" />
                <span className={label}>Settings</span>
              </Button>
              <Button variant="ghost" size="sm" render={<Link href="/setup" aria-label="Setup" />}>
                <ListChecksIcon aria-hidden className="sm:hidden" />
                <span className={label}>Setup</span>
              </Button>
              <Button variant="ghost" size="sm" render={<Link href="/connect" aria-label="Connect" />}>
                <KeyRoundIcon aria-hidden className="sm:hidden" />
                <span className={label}>Connect</span>
              </Button>
              <Button variant="ghost" size="sm" render={<Link href="/setup/github-app" aria-label="GitHub App" />}>
                <PlugIcon aria-hidden className="sm:hidden" />
                <span className={label}>GitHub App</span>
              </Button>
            </>
          )}
          {can(role, "manage_members") && (
            <Button variant="ghost" size="sm" render={<Link href="/members" aria-label="Members" />}>
              <UsersIcon aria-hidden className="sm:hidden" />
              <span className={label}>Members</span>
            </Button>
          )}
          <ThemeToggle />
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm" aria-label="Sign out">
              <LogOutIcon aria-hidden className="sm:hidden" />
              <span className={label}>Sign out</span>
            </Button>
          </form>
        </div>
      </div>
    </header>
  );
}
