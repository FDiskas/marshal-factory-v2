"use client";

import { useEffect } from "react";
import { documentTitle } from "@/lib/page-title";
import { useBoard } from "../../live/board-provider";
import { badgeOf } from "../../live/use-board-feed";
import { useNow } from "../../live/use-now";

/** The Inbox tab carries its live count, from the first load on. The page's metadata title stays plain, and Next restores it on the next navigation. */
export function InboxTitle() {
  const board = useBoard();
  const count = badgeOf(board, new Date(useNow() ?? board.readAt));
  const wanted = documentTitle(count > 0 ? `Inbox (${count})` : "Inbox");
  // On a direct load Next writes the metadata title after this effect runs, so the title is put back whenever it changes.
  useEffect(() => {
    const apply = () => {
      if (document.title !== wanted) document.title = wanted;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [wanted]);
  return null;
}
