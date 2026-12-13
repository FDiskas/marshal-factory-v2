"use client";

import type { JobId, Stage } from "@factory/core";
import { AnimatePresence } from "motion/react";
import type { BoardColumn } from "@/components/jobs/jobs-model";
import { shownCards } from "@/components/jobs/jobs-model";
import type { JobsNav } from "@/components/jobs/jobs-nav";
import { cn } from "@/lib/utils";
import { BoardCard } from "./board-card";
import { STAGE_META } from "./stage-meta";

export function Column({ column, expanded, onExpand, now, movedAt, nav }: { column: BoardColumn; expanded: ReadonlySet<Stage>; onExpand: (stage: Stage) => void; now: number; movedAt: ReadonlyMap<JobId, number>; nav: JobsNav | undefined }) {
  const { stage } = column;
  const { cards, hidden } = shownCards(column, expanded);
  const meta = STAGE_META[stage];
  return (
    <section data-column={stage} aria-label={meta.label} className="flex min-h-0 w-72 shrink-0 snap-start flex-col last:border-e">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b bg-muted/40 px-3 text-[13px] font-medium">
        <span aria-hidden className={cn("size-2 rounded-full", meta.dot)} />
        {meta.label}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{column.cards.length}</span>
      </header>
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-y-contain p-2 [scrollbar-width:thin]">
        {column.cards.length === 0 ? <li className="px-1 py-0.5 text-xs text-muted-foreground/72">None</li> : null}
        <AnimatePresence initial={false} mode="popLayout">
          {cards.map((card) => (
            <BoardCard key={card.id} card={card} now={now} movedAt={movedAt.get(card.id)} nav={nav} />
          ))}
        </AnimatePresence>
        {hidden > 0 ? (
          <li>
            <button type="button" onClick={() => onExpand(stage)} className="w-full rounded-md py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              Show all {column.cards.length}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
