"use client";

import { BOARD_COLUMNS } from "@factory/core";
import { LayoutGroup, MotionConfig } from "motion/react";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { Column } from "./column";

export function Board() {
  const { cards, movedAt, readAt } = useBoard();
  const now = useNow() ?? readAt;
  const columns = BOARD_COLUMNS.filter((stage) => stage !== "failed" || cards.some((card) => card.stage === "failed"));
  return (
    <section aria-labelledby="board" className="flex min-w-0 flex-col gap-3">
      <h2 id="board" className="text-sm font-medium text-muted-foreground">
        Board
      </h2>
      <MotionConfig reducedMotion="user">
        <LayoutGroup>
          <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:snap-none">
            {columns.map((stage) => (
              <Column key={stage} stage={stage} cards={cards.filter((card) => card.stage === stage)} now={now} movedAt={movedAt} />
            ))}
          </div>
        </LayoutGroup>
      </MotionConfig>
    </section>
  );
}
