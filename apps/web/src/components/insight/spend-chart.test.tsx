import { SANDBOX_USD_PER_HOUR } from "@factory/core";
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { SpendChart, type SpendChartSeries } from "./spend-chart";
import { tickIndexes } from "./spend-buckets";

const day = Date.UTC(2026, 11, 1);
const series = (over: Partial<SpendChartSeries>): SpendChartSeries => ({ bucket: "day", points: [], firstPartial: false, clipped: false, ...over });

test("the day table names an unpriced day no price, not $0, and labels compute as an estimate", () => {
  const html = renderToString(
    <SpendChart
      series={series({
        points: [
          { start: day, modelUsd: null, computeSeconds: 0, turns: 2 },
          { start: day + 86_400_000, modelUsd: 0.42, computeSeconds: 3600, turns: 1 },
        ],
      })}
      usdPerHour={SANDBOX_USD_PER_HOUR}
    />,
  );
  const rows = [...html.matchAll(/<tr><th scope="row">(.*?)<\/th><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map((m) => m.slice(1));
  expect(rows).toEqual([
    ["Dec 1", "no price", "$0.00", "2"],
    ["Dec 2", "$0.42", `~$${SANDBOX_USD_PER_HOUR.toFixed(2)}`, "1"],
  ]);
  expect(html).toContain("Compute estimate");
  expect(tickIndexes(2), "a 2-day window labels each day once").toEqual([0, 1]);
  expect(tickIndexes(1)).toEqual([0]);
  expect(tickIndexes(30)).toEqual([0, 14, 29]);
});

test("a weekly series says so, and the header notes a partial first bucket and a clipped series", () => {
  const html = renderToString(<SpendChart series={series({ bucket: "week", firstPartial: true, clipped: true, points: [{ start: day, modelUsd: 1, computeSeconds: 0, turns: 1 }] })} usdPerHour={SANDBOX_USD_PER_HOUR} />);
  expect(html).toContain("Spend by week");
  expect(html).toContain("Week of Dec 1, 2026");
  expect(html).toContain("newest 92 months shown, first week partial");
});
