"use client";

import type { ModelSpend } from "@factory/core";
import { computeText, modelSpendText } from "../live/format";
import { useComputeRate } from "./compute-rate";

export function Spend({ model, computeSeconds, empty, suffix }: { model: ModelSpend; computeSeconds: number; empty?: string | undefined; suffix?: string | undefined }) {
  const usdPerHour = useComputeRate();
  const spent = modelSpendText(model, empty);
  const compute = computeSeconds > 0 ? computeText(computeSeconds, usdPerHour) : null;
  return (
    <span className="tabular-nums">
      <span title={spent.title ?? undefined}>
        {spent.text}
        {suffix}
      </span>
      {compute ? <span title={compute.title ?? undefined}> · {compute.text}</span> : null}
    </span>
  );
}
