"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBoard } from "../../live/board-provider";
import { badgeOf } from "../../live/use-board-feed";
import { useNow } from "../../live/use-now";
import { AWAY_MS, baselineFor, type Digest, digestOf, type Visit, visitOf, Visits, VISITS_KEY } from "./away";

function readVisits(): Visits | null {
  try {
    const raw = window.localStorage.getItem(VISITS_KEY);
    const parsed = raw === null ? null : Visits.safeParse(JSON.parse(raw));
    return parsed?.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeVisits(visits: Visits) {
  try {
    window.localStorage.setItem(VISITS_KEY, JSON.stringify(visits));
  } catch {}
}

/** What moved on the board since the owner's last visit, or null before the client clock starts. */
export function useAwayDigest(): { digest: Digest | null; markSeen: () => void } {
  const board = useBoard();
  const now = useNow();
  const [baseline, setBaseline] = useState<Visit | null>(null);
  const snapshot = useRef<() => Visit>(() => visitOf([], 0, Date.now()));
  snapshot.current = () => {
    const at = Date.now();
    return visitOf(board.cards, badgeOf(board, new Date(at)), at);
  };

  useEffect(() => {
    const open = () => {
      const visits = baselineFor(readVisits(), snapshot.current());
      writeVisits(visits);
      setBaseline(visits.baseline);
    };
    const onVisibility = () => {
      const stored = readVisits();
      if (document.visibilityState === "hidden") {
        if (stored) writeVisits({ ...stored, left: snapshot.current() });
      } else if (!stored || Date.now() - stored.left.at >= AWAY_MS) open();
    };
    const onHide = () => {
      const stored = readVisits();
      if (stored) writeVisits({ ...stored, left: snapshot.current() });
    };
    open();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);

  const markSeen = useCallback(() => {
    const visit = snapshot.current();
    writeVisits({ baseline: visit, left: visit });
    setBaseline(visit);
  }, []);

  if (baseline === null || now === null) return { digest: null, markSeen };
  return { digest: digestOf(baseline, board.cards, badgeOf(board, new Date(now)), now), markSeen };
}
