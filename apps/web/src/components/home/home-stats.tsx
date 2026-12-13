"use client";

import { type SpendLine, totalTokens } from "@factory/core";
import { Stat, StatsStrip } from "@/components/kit/stats";
import { useComputeRate } from "@/components/compute-rate";
import { computePrice, formatTokens, formatUsd } from "../../live/format";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { homeOf } from "./home-model";

/**
 * The model spend of a day as one stat value and the caveats it leaves out. A price that covers
 * only some turns gets a `+`, so a partial number never reads as the whole spend.
 */
export function daySpendOf({ turns, model }: SpendLine): { value: string; caveats: string[] } {
  const unmetered = model.unmeteredTurns > 0 ? `${model.unmeteredTurns} ${model.unmeteredTurns === 1 ? "turn" : "turns"} not metered` : null;
  if (model.usd === null) return { value: turns === 0 ? "$0.00" : model.unpricedTokens ? "No price" : "Not metered", caveats: [] };
  const unpriced = model.unpricedTokens ? `${formatTokens(totalTokens(model.unpricedTokens))} tokens with no price` : null;
  const caveats = [unpriced, unmetered].filter((note) => note !== null);
  return { value: `${formatUsd(model.usd)}${caveats.length > 0 ? "+" : ""}`, caveats };
}

export function HomeStats({ spend }: { spend: SpendLine }) {
  const { cards, readAt } = useBoard();
  const now = useNow() ?? readAt;
  const usdPerHour = useComputeRate();
  const view = homeOf(cards, new Date(now));
  const day = daySpendOf(spend);
  const spendHint = [`${computePrice(spend.computeSeconds, usdPerHour)} compute`, ...day.caveats.map((note) => `+ ${note}`)].join(" ");
  return (
    <StatsStrip label="Factory at a glance" className="overflow-hidden rounded-lg border-x">
      <Stat label="Needs you" value={view.needsYou.length} tone={view.needsYou.length > 0 ? "accent" : "default"} hint={view.needsYou.length > 0 ? "Questions, reviews, failures" : "All clear"} />
      <Stat label="Running" value={view.running.length} hint={`${view.live} ${view.live === 1 ? "turn" : "turns"} live`} />
      <Stat label="Merged, 7 days" value={view.mergedThisWeek} />
      <Stat label="Spend, 24 hours" value={day.value} hint={<span title={spendHint}>{spendHint}</span>} />
    </StatsStrip>
  );
}
