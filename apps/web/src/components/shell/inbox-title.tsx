"use client";

import { useEffect } from "react";
import { documentTitle } from "@/lib/page-title";
import { useBoard } from "../../live/board-provider";
import { badgeOf } from "../../live/use-board-feed";
import { useNow } from "../../live/use-now";

/** The Inbox tab carries its live count. The page's metadata title stays plain, and Next restores it on the next navigation. */
export function InboxTitle() {
  const board = useBoard();
  const count = badgeOf(board, new Date(useNow() ?? board.readAt));
  useEffect(() => {
    document.title = documentTitle(count > 0 ? `Inbox (${count})` : "Inbox");
  }, [count]);
  return null;
}
