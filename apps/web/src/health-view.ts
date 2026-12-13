import type { HealthLevel, TickStep, WarmReading } from "@factory/core";

export type WarmState = "ready" | "building" | "failed" | "stale" | "retired";

/**
 * A warm overview exists only once a build row does, so a repo's warm snapshot is never unbuilt. Without a ready snapshot on the
 * current base, a newest build that is ready was built on an older base (stale), and one that is gone was retired, for any reason.
 * Either way jobs start from the base snapshot.
 */
export function warmState(w: Pick<WarmReading, "ready" | "newest">): WarmState {
  if (w.newest === "building" || w.newest === "failed") return w.ready ? "ready" : w.newest;
  if (w.ready) return "ready";
  return w.newest === "gone" ? "retired" : "stale";
}

const TICK_LABEL: Record<TickStep["state"], string> = { ran: "ran", failed: "failed", skipped: "not due" };

/** The Reconcile row's one line. A skipped step was not due this minute, which is not a backlog. */
export function tickSummary(steps: readonly TickStep[] | null): string {
  if (!steps) return "Never ticked";
  const states = ["ran", "failed", "skipped"] as const;
  return (
    states
      .map((state) => [steps.filter((step) => step.state === state).length, TICK_LABEL[state]] as const)
      .flatMap(([n, label]) => (n > 0 ? [`${n} ${label}`] : []))
      .join(" · ") || "No steps"
  );
}

const RANK: Record<HealthLevel, number> = { ok: 0, warn: 1, error: 2 };

/** The check the page opens on: the one asked for, such as Snapshots after a base build was started, else the first worst. */
export function openingCheck<Id extends string>(checks: readonly { id: Id; level: HealthLevel }[], asked: Id | null): number {
  const wanted = asked === null ? -1 : checks.findIndex((check) => check.id === asked);
  if (wanted >= 0) return wanted;
  return checks.reduce((worst, check, i) => (RANK[check.level] > RANK[checks[worst]?.level ?? "ok"] ? i : worst), 0);
}
