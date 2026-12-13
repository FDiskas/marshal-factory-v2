"use client";

import { Stat, StatsStrip } from "@/components/kit/stats";
import { useComputeRate } from "@/components/compute-rate";
import { computePrice, formatUsd } from "../../live/format";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { homeOf } from "./home-model";

/** What the server read from spendSummary for the last 24 hours. */
export interface DaySpend {
  turns: number;
  modelUsd: number | null;
  computeSeconds: number;
}

/** No turn ended means nothing was spent. Turns with no price are the harnesses that report none. */
const spendText = ({ turns, modelUsd }: DaySpend) => (modelUsd !== null ? formatUsd(modelUsd) : turns === 0 ? "$0.00" : "No price");

export function HomeStats({ spend }: { spend: DaySpend }) {
  const { cards, readAt } = useBoard();
  const now = useNow() ?? readAt;
  const usdPerHour = useComputeRate();
  const view = homeOf(cards, new Date(now));
  return (
    <StatsStrip label="Factory today" className="overflow-hidden rounded-lg border-x">
      <Stat label="Needs you" value={view.needsYou.length} tone={view.needsYou.length > 0 ? "accent" : "default"} hint={view.needsYou.length > 0 ? "Questions, reviews, failures" : "All clear"} />
      <Stat label="Running" value={view.running.length} hint={`${view.live} ${view.live === 1 ? "turn" : "turns"} live`} />
      <Stat label="Merged, 7 days" value={view.mergedThisWeek} />
      <Stat label="Spend, 24 hours" value={spendText(spend)} hint={`${computePrice(spend.computeSeconds, usdPerHour)} compute`} />
    </StatsStrip>
  );
}
