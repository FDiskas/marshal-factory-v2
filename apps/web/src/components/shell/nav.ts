import { type Action, can, type Role } from "@factory/core";
import { ActivityIcon, FolderGitIcon, HeartPulseIcon, HouseIcon, InboxIcon, KeyRoundIcon, ListChecksIcon, ListIcon, type LucideIcon, PlugIcon, ReceiptIcon, SlidersHorizontalIcon, UsersIcon } from "lucide-react";

/** The dashboard layout reads this cookie, so the server renders the rail in the state the person left it. */
export const SIDEBAR_COOKIE = "sidebar_state";

export type NavBadge = "inbox";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: NavBadge;
  can?: Action;
}

export interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

export const NAV: readonly NavGroup[] = [
  {
    label: "Work",
    items: [
      { href: "/", label: "Home", icon: HouseIcon },
      { href: "/inbox", label: "Inbox", icon: InboxIcon, badge: "inbox" },
      { href: "/jobs", label: "Jobs", icon: ListIcon },
      { href: "/activity", label: "Activity", icon: ActivityIcon },
    ],
  },
  {
    label: "Insight",
    items: [
      { href: "/spend", label: "Spend", icon: ReceiptIcon },
      { href: "/health", label: "Health", icon: HeartPulseIcon },
    ],
  },
  {
    label: "Configure",
    items: [
      { href: "/repos", label: "Repositories", icon: FolderGitIcon, can: "change_settings" },
      { href: "/connect", label: "Connect", icon: KeyRoundIcon, can: "change_settings" },
      { href: "/members", label: "Members", icon: UsersIcon, can: "manage_members" },
      { href: "/settings", label: "Settings", icon: SlidersHorizontalIcon, can: "change_settings" },
      { href: "/setup", label: "Setup", icon: ListChecksIcon, can: "change_settings" },
      { href: "/setup/github-app", label: "GitHub App", icon: PlugIcon, can: "change_settings" },
    ],
  },
];

export const navFor = (role: Role): NavGroup[] =>
  NAV.map((group) => ({ ...group, items: group.items.filter((item) => item.can === undefined || can(role, item.can)) })).filter((group) => group.items.length > 0);

const covers = (href: string, pathname: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

/** The longest href that covers the path, so /setup/github-app wins over /setup and /jobs/<id> lights Jobs. */
export const activeHref = (groups: readonly NavGroup[], pathname: string): string | null =>
  groups
    .flatMap((group) => group.items.map((item) => item.href))
    .filter((href) => covers(href, pathname))
    .reduce<string | null>((best, href) => (best === null || href.length > best.length ? href : best), null);
