"use client";

import type { Stage } from "@factory/core";
import { LayoutGroup, MotionConfig } from "motion/react";
import { useState } from "react";
import { type BoardFilter, boardColumnsOf } from "@/components/jobs/jobs-model";
import type { JobsNav } from "@/components/jobs/jobs-nav";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { Column } from "./column";

const EVERY_JOB: BoardFilter = { repo: null, harness: null, model: null };

/** The Merged and Failed columns a person asked to see in full. The jobs page owns it so its keyboard walks the same cards. */
export interface BoardExpansion {
  expanded: ReadonlySet<Stage>;
  onExpand: (stage: Stage) => void;
}

export function Board({ filter = EVERY_JOB, nav, expansion }: { filter?: BoardFilter; nav?: JobsNav; expansion?: BoardExpansion }) {
  const { cards, movedAt, readAt } = useBoard();
  const now = useNow() ?? readAt;
  const [ownExpanded, setOwnExpanded] = useState<ReadonlySet<Stage>>(new Set());
  const { expanded, onExpand } = expansion ?? { expanded: ownExpanded, onExpand: (stage: Stage) => setOwnExpanded((s) => new Set(s).add(stage)) };
  return (
    <section aria-label="Board" className="flex min-h-0 min-w-0 flex-1 snap-x snap-mandatory divide-x overflow-x-auto sm:snap-none">
      <MotionConfig reducedMotion="user">
        <LayoutGroup>
          {boardColumnsOf(cards, filter).map((column) => (
            <Column key={column.stage} column={column} expanded={expanded} onExpand={onExpand} now={now} movedAt={movedAt} nav={nav} />
          ))}
        </LayoutGroup>
      </MotionConfig>
    </section>
  );
}
