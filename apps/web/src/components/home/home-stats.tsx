"use client";

import { Stat, StatsStrip } from "@/components/kit/stats";
import { useComputeRate } from "@/components/compute-rate";
import { computePrice, formatUsd } from "../../live/format";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { homeOf } from "./home-model";

/** What the server read from spendSummary for the last 24 hours. */
export interface DaySpend {
  modelUsd: number | null;
  computeSeconds: number;
}

export function HomeStats({ spend }: { spend: DaySpend }) {
  const { cards, readAt } = useBoard();
  const now = useNow() ?? readAt;
  const usdPerHour = useComputeRate();
  const view = homeOf(cards, new Date(now));
  return (
    <StatsStrip label="Factory today" className="rounded-lg border-x">
      <Stat label="Needs you" value={view.needsYou.length} tone={view.needsYou.length > 0 ? "accent" : "default"} hint={view.needsYou.length > 0 ? "Questions, reviews, failures" : "All clear"} />
      <Stat label="Running" value={view.running.length} hint={`${view.live} ${view.live === 1 ? "turn" : "turns"} live`} />
      <Stat label="Merged, 7 days" value={view.mergedThisWeek} />
      <Stat label="Spend, 24 hours" value={spend.modelUsd === null ? "No price" : formatUsd(spend.modelUsd)} hint={`${computePrice(spend.computeSeconds, usdPerHour)} compute`} />
    </StatsStrip>
  );
}
