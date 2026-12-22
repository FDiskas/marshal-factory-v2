import { describe, expect, test } from "bun:test";
import { dockerDiskTotalBytes, formatCpuPercent, formatGigabytes, openingCheck, resourcesSummary, tickSummary, warmLabel, warmLine } from "./health-view";

describe("warm snapshot labels", () => {
  test("Health names the db's warm state and calls it retired only when nothing usable is left", () => {
    expect(warmLabel("stale")).toBe("stale");
    expect(warmLabel("none")).toBe("retired");
    expect(warmLine({ state: "stale", ready: false })).toContain("older base");
    expect(warmLine({ state: "none", ready: false })).toStartWith("Retired");
  });

  test("a build in flight or a failure says whether the ready snapshot still serves", () => {
    expect(warmLine({ state: "building", ready: true })).toBe("Building, the ready snapshot serves meanwhile");
    expect(warmLine({ state: "failed", ready: false })).toBe("Last build failed, jobs start from the base snapshot");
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

describe("resources formatting", () => {
  const GIB = 1024 ** 3;

  test("formats gigabytes and CPU percentages cleanly at boundaries", () => {
    expect(formatGigabytes(0)).toBe("0 GB");
    expect(formatGigabytes(1.5 * GIB)).toBe("1.50 GB");
    expect(formatGigabytes(12.34 * GIB)).toBe("12.3 GB");
    expect(formatCpuPercent(0)).toBe("0%");
    expect(formatCpuPercent(3.46)).toBe("3.5%");
    expect(formatCpuPercent(18.6)).toBe("19%");
  });

  test("summarizes resources with host disk when present and Docker disk otherwise", () => {
    expect(resourcesSummary(null)).toBe("No sweep yet");
    const disk = { containersBytes: GIB, imagesBytes: 3 * GIB, volumesBytes: 2 * GIB, buildCacheBytes: 0, hostTotalBytes: 80 * GIB, hostUsedBytes: 20 * GIB };
    expect(dockerDiskTotalBytes(disk)).toBe(6 * GIB);
    const reading = {
      host: { cpus: 4, memoryBytes: 16 * GIB },
      disk,
      parts: [
        { id: "a", name: "web", kind: "service" as const, state: "running", cpuPercent: 12, memoryBytes: 2 * GIB, memoryLimitBytes: null, diskBytes: GIB },
        { id: "b", name: "job-1", kind: "sandbox" as const, state: "running", cpuPercent: 8, memoryBytes: GIB, memoryLimitBytes: null, diskBytes: GIB },
      ],
    };
    expect(resourcesSummary(reading)).toBe("3.00 GB / 16.0 GB RAM · 20% CPU · 20.0 GB / 80.0 GB disk");
    expect(resourcesSummary({ ...reading, disk: { ...disk, hostTotalBytes: null, hostUsedBytes: null } })).toBe("3.00 GB / 16.0 GB RAM · 20% CPU · 6.00 GB Docker disk");
  });
});
