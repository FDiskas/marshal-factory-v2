"use client";

import { PlusIcon } from "lucide-react";
import { LayoutGroup, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useId } from "react";
import { focusComposer } from "@/components/palette/composer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { JobsLayout } from "./jobs-url";
import { JobsLink } from "./keep-job";

const spring = { type: "spring", stiffness: 500, damping: 40 } as const;

/** devl's List/Board switch. Each side is a link, since the list's rows come from a server read. */
export function LayoutSwitch({ layout, hrefs }: { layout: JobsLayout; hrefs: Record<JobsLayout, string> }) {
  const group = useId();
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={group}>
        <nav aria-label="Layout" className="flex items-center rounded-md border p-0.5">
          {(["list", "board"] as const).map((v) => (
            <JobsLink
              aria-current={layout === v ? "page" : undefined}
              className={cn(
                "relative flex h-6 cursor-pointer items-center rounded-[calc(var(--radius)*0.5)] px-2 text-xs capitalize outline-none focus-visible:ring-2 focus-visible:ring-ring",
                layout === v ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
              href={hrefs[v]}
              key={v}
              scroll={false}
            >
              {layout === v && <motion.span className="absolute inset-0 rounded-[calc(var(--radius)*0.5)] bg-accent" layoutId="jobs-layout" transition={spring} />}
              <span className="relative">{v}</span>
            </JobsLink>
          ))}
        </nav>
      </LayoutGroup>
    </MotionConfig>
  );
}

/** Jobs are filed from Home's composer, so this goes there and focuses the task box. */
export function NewJobButton() {
  return (
    <Button aria-label="New job" size="sm" render={<Link href="/" onClick={() => requestAnimationFrame(focusComposer)} />}>
      <PlusIcon />
      <span className="hidden md:inline">New job</span>
    </Button>
  );
}
