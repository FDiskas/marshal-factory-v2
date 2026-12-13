import { describe, expect, test } from "bun:test";
import { jobsViewOf } from "../../list-query";
import { appliedFilters } from "./filter-menu";

const NOW = new Date("2026-12-14T12:00:00Z");
const appliedOn = (search: Record<string, string>, layout: "list" | "board" = "list") => appliedFilters(jobsViewOf(search, NOW).readParams, layout);

describe("the filter menu's applied count", () => {
  test("a custom period with both days counts once", () => {
    expect(appliedOn({ period: "custom", from: "2026-12-01", to: "2026-12-10" })).toEqual(["period"]);
  });

  test("a custom period missing a day applies nothing, so it does not count", () => {
    expect(appliedOn({ period: "custom", from: "2026-12-01" })).toEqual([]);
    expect(appliedOn({ period: "custom", to: "2026-12-10" })).toEqual([]);
    expect(appliedOn({ period: "custom" })).toEqual([]);
    expect(jobsViewOf({ period: "custom", from: "2026-12-01" }, NOW).filter.activity).toBeNull();
  });

  test("a preset period and the other list filters count", () => {
    expect(appliedOn({ period: "7d", repo: "acme/web", stage: "active" }).sort()).toEqual(["period", "repo", "stage"]);
  });

  test("the board counts only its own filters", () => {
    expect(appliedOn({ repo: "acme/web", period: "7d", source: "github" }, "board")).toEqual(["repo"]);
  });
});
