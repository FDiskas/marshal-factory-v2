"use client";

import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { OPEN_PARAM } from "./open-param";


function writeOpenToUrl() {
  const params = new URLSearchParams(window.location.search);
  params.delete(OPEN_PARAM);
  const open = [...document.querySelectorAll<HTMLElement>("[data-repo-card][data-expanded]")].map((card) => card.dataset.repoCard ?? "");
  if (open.length === 0) params.set(OPEN_PARAM, "");
  for (const repo of open) params.append(OPEN_PARAM, repo);
  window.history.replaceState(window.history.state, "", `${window.location.pathname}?${params.toString()}`);
}

/** A repository card that folds its fields away. The open state lives in the URL, so a reload or a server action's redirect keeps it. */
export function RepoDisclosure({ repo, defaultOpen, header, children }: { repo: string; defaultOpen: boolean; header: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        requestAnimationFrame(writeOpenToUrl);
      }}
      render={<section className="relative w-full overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs/5" />}
      data-repo-card={repo}
      data-expanded={open ? "" : undefined}
    >
      {header}
      <CollapsiblePanel className="ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none">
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
