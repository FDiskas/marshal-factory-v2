import { SANDBOX_USD_PER_HOUR } from "@factory/core";
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { SpendChart } from "./spend-chart";

const day = Date.UTC(2026, 11, 1);

test("the day table names an unpriced day no price, not $0, and labels compute as an estimate", () => {
  const html = renderToString(
    <SpendChart
      days={[
        { day, modelUsd: null, computeSeconds: 0, turns: 2 },
        { day: day + 86_400_000, modelUsd: 0.42, computeSeconds: 3600, turns: 1 },
      ]}
      usdPerHour={SANDBOX_USD_PER_HOUR}
    />,
  );
  const rows = [...html.matchAll(/<tr><th scope="row">(.*?)<\/th><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map((m) => m.slice(1));
  expect(rows).toEqual([
    ["Dec 1", "no price", "$0.00", "2"],
    ["Dec 2", "$0.42", `~$${SANDBOX_USD_PER_HOUR.toFixed(2)}`, "1"],
  ]);
  expect(html).toContain("Compute estimate");
});
