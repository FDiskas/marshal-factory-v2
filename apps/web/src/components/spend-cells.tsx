"use client";

import { type ModelSpend, totalTokens, type TurnTokens } from "@factory/core";
import { computePrice, computeText, formatTokens, formatUsd, modelSpendText, tokensTitle } from "../live/format";
import { useComputeRate } from "./compute-rate";

const NONE = <span className="text-muted-foreground">-</span>;

const unmeteredText = (n: number) => `${n} ${n === 1 ? "turn" : "turns"} not metered`;

export function ModelPrice({ model }: { model: ModelSpend }) {
  const unmetered = model.unmeteredTurns > 0 ? unmeteredText(model.unmeteredTurns) : null;
  const unpriced = model.usd !== null && model.unpricedTokens !== null ? `${formatTokens(totalTokens(model.unpricedTokens))} tokens with no price` : null;
  return (
    <span className="flex flex-col items-end" title={modelSpendText(model).title ?? undefined}>
      {model.usd !== null ? formatUsd(model.usd) : model.tokens !== null ? <span className="text-muted-foreground">no price</span> : unmetered ? <span className="text-muted-foreground">not metered</span> : NONE}
      {[unpriced, model.usd !== null ? unmetered : null].map((note) => (note ? <span key={note} className="block text-[11px] text-muted-foreground">+ {note}</span> : null))}
    </span>
  );
}

export function ComputePrice({ seconds }: { seconds: number }) {
  const usdPerHour = useComputeRate();
  return <span title={seconds > 0 ? (computeText(seconds, usdPerHour).title ?? undefined) : undefined}>{seconds > 0 ? computePrice(seconds, usdPerHour) : NONE}</span>;
}

export function Tokens({ tokens }: { tokens: TurnTokens | null }) {
  return <span title={tokens ? tokensTitle(tokens) : undefined}>{tokens ? formatTokens(totalTokens(tokens)) : NONE}</span>;
}
