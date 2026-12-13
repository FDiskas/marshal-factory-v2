import { describe, expect, test } from "bun:test";
import { openingCheck, tickSummary, warmState } from "./health-view";

describe("warmState", () => {
  test("a repo without a ready snapshot on the current base is stale when its newest build is ready on another base, never unbuilt", () => {
    expect(warmState({ ready: false, newest: "ready" })).toBe("stale");
    expect(warmState({ ready: false, newest: "building" })).toBe("building");
    expect(warmState({ ready: false, newest: "failed" })).toBe("failed");
  });

  test("a repo whose newest build was retired reads retired, not built on an older base", () => {
    expect(warmState({ ready: false, newest: "gone" })).toBe("retired");
    expect(warmState({ ready: true, newest: "gone" })).toBe("ready");
  });

  test("a ready snapshot on the current base still serves while a newer build runs or fails", () => {
    expect(warmState({ ready: true, newest: "ready" })).toBe("ready");
    expect(warmState({ ready: true, newest: "failed" })).toBe("ready");
    expect(warmState({ ready: true, newest: "building" })).toBe("ready");
  });
});

describe("tickSummary", () => {
  test("skipped steps read as not due, not as waiting", () => {
    expect(tickSummary([{ name: "kicks", state: "ran" }, { name: "sweep", state: "skipped" }, { name: "poll", state: "skipped" }])).toBe("1 ran · 2 not due");
    expect(tickSummary([{ name: "kicks", state: "failed", failure: { kind: "Error", message: "x", since: "2026-12-08T12:00:00.000Z", lastAt: "2026-12-08T12:00:00.000Z" } }])).toBe("1 failed");
    expect(tickSummary(null)).toBe("Never ticked");
  });
});

describe("openingCheck", () => {
  const checks = [
    { id: "sources", level: "warn" },
    { id: "reconcile", level: "error" },
    { id: "snapshots", level: "ok" },
  ] as const;

  test("opens on the first worst check", () => {
    expect(openingCheck(checks, null)).toBe(1);
  });

  test("opens on the check a build notice belongs to, even when it is ok", () => {
    expect(openingCheck(checks, "snapshots")).toBe(2);
  });
});
