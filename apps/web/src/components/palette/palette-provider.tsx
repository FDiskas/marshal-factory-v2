"use client";

import type { Role } from "@factory/core";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { type ReactNode, useMemo, useTransition } from "react";
import { signOut } from "@/app/actions";
import { useBoard } from "../../live/board-provider";
import { actionItems, goToItems, jobItems, type PaletteAction } from "./items";
import { PaletteLayers } from "./palette";

const COMPOSER = "textarea[name=task]";
const COMPOSER_WAIT_MS = 5000;

/** Home renders the composer after the navigation commits, so watch for it instead of focusing right away. */
function focusWhenPresent(selector: string) {
  const focus = () => {
    const element = document.querySelector<HTMLElement>(selector);
    element?.focus();
    return element !== null;
  };
  if (focus()) return;
  const observer = new MutationObserver(() => {
    if (focus()) stop();
  });
  const timer = window.setTimeout(() => stop(), COMPOSER_WAIT_MS);
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(timer);
  };
  observer.observe(document.body, { childList: true, subtree: true });
}

interface PaletteProviderProps {
  role: Role;
  setupDone: boolean;
  collapsed: boolean;
  onToggleSidebar: () => void;
  children: ReactNode;
}

export function PaletteProvider({ role, setupDone, collapsed, onToggleSidebar, children }: PaletteProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { cards } = useBoard();
  const { resolvedTheme, setTheme } = useTheme();
  const [, startTransition] = useTransition();
  const dark = resolvedTheme === "dark";

  const pages = useMemo(() => goToItems(role, setupDone), [role, setupDone]);
  const jobs = useMemo(() => jobItems(cards), [cards]);
  const actions = useMemo(() => actionItems({ dark, collapsed }), [dark, collapsed]);
  const sources = useMemo(() => ({ pages, jobs, actions }), [pages, jobs, actions]);

  const act = (action: Exclude<PaletteAction, "shortcuts">) => {
    switch (action) {
      case "new-job":
        if (pathname !== "/") router.push("/");
        requestAnimationFrame(() => focusWhenPresent(COMPOSER));
        return;
      case "toggle-theme":
        setTheme(dark ? "light" : "dark");
        return;
      case "toggle-sidebar":
        onToggleSidebar();
        return;
      case "sign-out":
        startTransition(() => signOut());
        return;
    }
  };

  return (
    <PaletteLayers sources={sources} navigate={(href) => router.push(href)} act={act}>
      {children}
    </PaletteLayers>
  );
}
