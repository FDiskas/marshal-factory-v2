import { type BoardCard, type InboxItem, type InboxKind, inboxOf, STAGE_GROUPS, type Stage } from "@factory/core";

const DAY_MS = 86_400_000;
export const MERGED_WINDOW_MS = 7 * DAY_MS;
export const RECENT_TASKS_MAX = 3;

const ACTIVE_STAGES: ReadonlySet<Stage> = new Set(STAGE_GROUPS.active.stages);

export type NeedsTone = "warning" | "info" | "error" | "secondary";

/** One short chip per inbox kind. The full sentence lives on the job page and in the Inbox. */
export const NEEDS_LABEL: Readonly<Record<InboxKind, { label: string; tone: NeedsTone }>> = {
  question: { label: "Question", tone: "warning" },
  review: { label: "Review", tone: "info" },
  failed: { label: "Failed", tone: "error" },
  revert_failed: { label: "Revert failed", tone: "error" },
  idle: { label: "Interrupted", tone: "secondary" },
  held_idle: { label: "Held, idle", tone: "warning" },
};

export interface HomeView {
  needsYou: InboxItem[];
  /** Jobs in an active stage that need nobody, newest stage change first. */
  running: BoardCard[];
  /** Jobs with a turn starting or running right now. */
  live: number;
  mergedThisWeek: number;
}

export function homeOf(cards: readonly BoardCard[], now: Date): HomeView {
  const needsYou = inboxOf(cards, now);
  const waiting = new Set(needsYou.map((item) => item.card.id));
  const running = cards.filter((card) => ACTIVE_STAGES.has(card.stage) && !waiting.has(card.id)).sort((a, b) => b.stageAt.getTime() - a.stageAt.getTime());
  return {
    needsYou,
    running,
    live: cards.filter((card) => card.live !== null).length,
    mergedThisWeek: cards.filter((card) => card.stage === "merged" && now.getTime() - card.stageAt.getTime() <= MERGED_WINDOW_MS).length,
  };
}

/** The newest distinct titles of jobs filed from the dashboard, to start again from. */
export function recentTasks(cards: readonly BoardCard[]): string[] {
  const titles = [...cards]
    .filter((card) => card.id.startsWith("dashboard:"))
    .sort((a, b) => b.stageAt.getTime() - a.stageAt.getTime())
    .map((card) => card.title.trim())
    .filter((title) => title !== "");
  return [...new Set(titles)].slice(0, RECENT_TASKS_MAX);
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
