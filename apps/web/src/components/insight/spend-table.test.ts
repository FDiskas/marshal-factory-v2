import { NO_MODEL_SPEND, type SpendLine } from "@factory/core";
import { expect, test } from "bun:test";
import { sortRows } from "./spend-table";

const usdPerHour = 0.5;
const row = (name: string, modelUsd: number | null, computeSeconds: number) => ({ name, line: { model: { ...NO_MODEL_SPEND, usd: modelUsd }, computeSeconds, turns: 1 } satisfies SpendLine });

test("the spend sort orders by model spend plus the compute estimate, the total the trend draws", () => {
  const rows = [row("cheap model, long compute", 0.1, 7200), row("pricier model, no compute", 0.5, 0), row("no price, some compute", null, 1800)];
  expect(sortRows(rows, { key: "spend", dir: "desc" }, usdPerHour).map((r) => r.name)).toEqual(["cheap model, long compute", "pricier model, no compute", "no price, some compute"]);
  expect(sortRows(rows, { key: "model", dir: "desc" }, usdPerHour).map((r) => r.name), "model alone ranks differently").toEqual(["pricier model, no compute", "cheap model, long compute", "no price, some compute"]);
});

test("ties keep the order rows came in, in either direction", () => {
  const rows = [row("a", 0.2, 0), row("b", 0.2, 0), row("c", 0.1, 0)];
  expect(sortRows(rows, { key: "spend", dir: "desc" }, usdPerHour).map((r) => r.name)).toEqual(["a", "b", "c"]);
  expect(sortRows(rows, { key: "spend", dir: "asc" }, usdPerHour).map((r) => r.name)).toEqual(["c", "a", "b"]);
});
