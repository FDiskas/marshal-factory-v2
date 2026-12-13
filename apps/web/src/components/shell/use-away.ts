"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useBoard } from "../../live/board-provider";
import { badgeOf } from "../../live/use-board-feed";
import { useNow } from "../../live/use-now";
import { type Digest, digestOf, type Visit, visitOf } from "./away";
import { type Tab, type VisitStore, visitStore } from "./visit-store";

const browserTab: Tab = {
  get storage() {
    return window.localStorage;
  },
  visible: () => document.visibilityState !== "hidden",
  listen(on) {
    document.addEventListener("visibilitychange", on.visibility);
    window.addEventListener("pagehide", on.hide);
    window.addEventListener("storage", (event) => on.storage(event.key, event.newValue));
  },
};

let store: VisitStore | null = null;
const tabStore = () => (store ??= visitStore(browserTab));
const subscribe = (listener: () => void) => tabStore().subscribe(listener);
const current = () => tabStore().current();
const onServer = () => null;
const markSeen = () => tabStore().markSeen();

/** What moved on the board since the owner's last visit, or null before the client clock starts. */
export function useAwayDigest(): { digest: Digest | null; markSeen: () => void } {
  const board = useBoard();
  const now = useNow();
  const snapshot = useRef<() => Visit>(() => visitOf([], 0, Date.now()));
  snapshot.current = () => {
    const at = Date.now();
    return visitOf(board.cards, badgeOf(board, new Date(at)), at);
  };

  useLayoutEffect(() => tabStore().provide(() => snapshot.current()), []);
  const visits = useSyncExternalStore(subscribe, current, onServer);

  if (visits === null || now === null) return { digest: null, markSeen };
  return { digest: digestOf(visits.baseline, board.cards, badgeOf(board, new Date(now)), now), markSeen };
}
