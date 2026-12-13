"use client";

import type { Role } from "@factory/core";
import { LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { settingsSectionsFor } from "./sections";

const spring = { type: "spring", stiffness: 500, damping: 40 } as const;

export function SettingsNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const sections = settingsSectionsFor(role);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (list && current && list.scrollWidth > list.clientWidth) list.scrollLeft = current.offsetLeft - 16;
  }, [pathname]);
  if (sections.length < 2) return null;
  return (
    <nav aria-label="Settings sections" className="-mx-4 shrink-0 md:mx-0 md:w-44 md:self-start">
      <LayoutGroup id="settings-nav">
        <ul ref={listRef} className="relative flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] md:flex-col md:gap-px md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
          {sections.map(({ href, label, icon: Icon }) => {
            const on = pathname === href;
            return (
              <li key={href} className="shrink-0">
                <Link
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "press relative flex h-8 items-center gap-2 rounded-full px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-7 md:rounded-md md:px-2.5",
                    on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground md:hover:bg-accent/60",
                  )}
                >
                  {on ? <motion.span layoutId="settings-active" transition={spring} className="absolute inset-0 rounded-full bg-accent md:rounded-md" /> : null}
                  <Icon aria-hidden className="relative hidden size-4 shrink-0 md:block" />
                  <span className="relative">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </LayoutGroup>
    </nav>
  );
}
