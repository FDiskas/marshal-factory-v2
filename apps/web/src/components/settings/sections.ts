import { type Action, can, type Role } from "@factory/core";
import { BlocksIcon, KeyRoundIcon, type LucideIcon, SlidersHorizontalIcon, UserIcon, UsersIcon } from "lucide-react";

export interface SettingsSectionLink {
  href: string;
  label: string;
  icon: LucideIcon;
  can?: Action;
}

/** Every route under /settings, in nav order. A section without `can` is open to every signed-in person. */
export const SETTINGS_SECTIONS: readonly SettingsSectionLink[] = [
  { href: "/settings", label: "General", icon: SlidersHorizontalIcon, can: "change_settings" },
  { href: "/settings/harnesses", label: "Harnesses", icon: KeyRoundIcon, can: "change_settings" },
  { href: "/settings/members", label: "Members", icon: UsersIcon, can: "manage_members" },
  { href: "/settings/integrations", label: "Integrations", icon: BlocksIcon, can: "change_settings" },
  { href: "/settings/account", label: "Account", icon: UserIcon },
];

export const settingsSectionsFor = (role: Role): SettingsSectionLink[] => SETTINGS_SECTIONS.filter((section) => section.can === undefined || can(role, section.can));
