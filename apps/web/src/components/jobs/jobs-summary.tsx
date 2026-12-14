"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

/** What the open list or board shows now: every matching job over all pages, and how many items J/K can walk. */
export interface LiveSummary {
  total: number;
  items: number;
}

const Summary = createContext<{ live: LiveSummary | null; publish: (summary: LiveSummary) => void }>({ live: null, publish: () => {} });

/** Carries the workspace's live counts to the page footer, which renders outside it. */
export function JobsSummaryProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState<LiveSummary | null>(null);
  return <Summary value={{ live, publish: setLive }}>{children}</Summary>;
}

export function usePublishSummary({ total, items }: LiveSummary) {
  const { publish } = useContext(Summary);
  useEffect(() => publish({ total, items }), [publish, total, items]);
}

/** The live summary, or the server read's until the workspace has rendered. */
export function useLiveSummary(initial: LiveSummary): LiveSummary {
  return useContext(Summary).live ?? initial;
}

/** The footer's `N jobs`, agreeing with the group headers as the live feed moves them. A later page says how many of them it lists. */
export function JobsTotal({ initial, laterPage = false }: { initial: { total: number; items: number }; laterPage?: boolean }) {
  const { total, items } = useLiveSummary(initial);
  const jobs = total === 1 ? "1 job" : `${total} jobs`;
  return <span className="tabular-nums">{laterPage ? `${items} of ${jobs}` : jobs}</span>;
}
