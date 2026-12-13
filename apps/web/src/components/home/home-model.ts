import type { BoardCard } from "@factory/core";

export const RECENT_TASKS_MAX = 4;

/** The newest distinct titles of jobs filed from the dashboard, to start again from. */
export function recentTasks(cards: readonly BoardCard[]): string[] {
  const titles = [...cards]
    .filter((card) => card.id.startsWith("dashboard:"))
    .sort((a, b) => b.stageAt.getTime() - a.stageAt.getTime())
    .map((card) => card.title.trim())
    .filter((title) => title !== "");
  return [...new Set(titles)].slice(0, RECENT_TASKS_MAX);
}

export type DayPart = "morning" | "afternoon" | "evening";

export function dayPartAt(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}

/** "12s", "4m", "3h", "2d": one unit, for a dense row. */
export function shortAge(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}
