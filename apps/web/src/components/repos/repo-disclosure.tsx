"use client";

import { ChevronDownIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { isOpenIn, openReposOf, withRepoOpen } from "./open-param";

/**
 * A repository card that folds its fields away. Whether it is open is read from the URL on every render, so a redirect,
 * Back or Forward moves it too. The panel stays mounted while closed, so folding keeps a half-typed policy or secret.
 */
export function RepoDisclosure({ repo, fallbackOpen, header, children }: { repo: string; fallbackOpen: readonly string[]; header: ReactNode; children: ReactNode }) {
  const params = useSearchParams();
  const open = isOpenIn(openReposOf(new URLSearchParams(params.toString()), fallbackOpen), repo);
  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        const updated = withRepoOpen(new URLSearchParams(window.location.search), fallbackOpen, repo, next);
        window.history.replaceState(window.history.state, "", `${window.location.pathname}?${updated.toString()}`);
      }}
      render={<section className="relative w-full overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs/5" />}
      data-repo-card={repo}
      data-expanded={open ? "" : undefined}
    >
      {header}
      <CollapsiblePanel keepMounted className="ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none">
        <div className="flex flex-col gap-5 border-t p-4">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

export function RepoDisclosureTrigger({ repo }: { repo: string }) {
  return (
    <CollapsibleTrigger
      render={<Button aria-label={`Details of ${repo}`} className="transition-[scale,background-color] duration-150 ease-out active:scale-[0.94] [&[data-panel-open]>svg]:rotate-180" size="icon-sm" variant="ghost" />}
    >
      <ChevronDownIcon className="transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none" />
    </CollapsibleTrigger>
  );
}
