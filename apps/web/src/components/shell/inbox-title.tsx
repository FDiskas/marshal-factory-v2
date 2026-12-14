"use client";

import { useEffect, useRef } from "react";
import { documentTitle, inboxPageTitle } from "@/lib/page-title";
import { useBoard } from "../../live/board-provider";
import { badgeOf } from "../../live/use-board-feed";
import { useNow } from "../../live/use-now";

/**
 * Writes `title` to the tab when it changes while mounted. The first render writes nothing, since the server's metadata
 * already holds it, and unmounting writes nothing, so the next page's title is never touched.
 */
export function useLiveTitle(title: string) {
  const shown = useRef(title);
  useEffect(() => {
    if (shown.current === title) return;
    shown.current = title;
    document.title = title;
  }, [title]);
}

/** The Inbox tab follows its live count. A direct load or reload already has it, from the page's `generateMetadata`. */
export function InboxTitle() {
  const board = useBoard();
  const count = badgeOf(board, new Date(useNow() ?? board.readAt));
  useLiveTitle(documentTitle(inboxPageTitle(count)));
  return null;
}
