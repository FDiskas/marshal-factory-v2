import { FAILURE_CAUSES, type FailureCause, type InboxItem, type InboxKind } from "@factory/core";
import { CircleAlertIcon, GitPullRequestIcon, HandIcon, type LucideIcon, MessageCircleQuestionIcon, PauseIcon, TriangleAlertIcon } from "lucide-react";

export type Tone = "neutral" | "info" | "warning" | "destructive";

/** Sections render in this order, which follows `INBOX_RANK`, so J/K walks the list the way it reads. */
export const KIND: Readonly<Record<InboxKind, { section: string; icon: LucideIcon; tone: Tone }>> = {
  question: { section: "Questions", icon: MessageCircleQuestionIcon, tone: "warning" },
  revert_failed: { section: "Revert failed", icon: TriangleAlertIcon, tone: "destructive" },
  review: { section: "Review", icon: GitPullRequestIcon, tone: "info" },
  idle: { section: "Interrupted", icon: PauseIcon, tone: "neutral" },
  held_idle: { section: "Idle holds", icon: HandIcon, tone: "warning" },
  failed: { section: "Failed", icon: CircleAlertIcon, tone: "destructive" },
};

const SECTION_ORDER = Object.keys(KIND) as InboxKind[];

export const TONE_TEXT: Readonly<Record<Tone, string>> = {
  neutral: "text-muted-foreground",
  info: "text-info-foreground",
  warning: "text-warning-foreground",
  destructive: "text-destructive-foreground",
};

export const TONE_BANNER: Readonly<Record<Tone, string>> = {
  neutral: "border-border bg-muted/40 text-muted-foreground",
  info: "border-info/24 bg-info/6 text-foreground",
  warning: "border-warning/32 bg-warning/6 text-warning-foreground",
  destructive: "border-destructive/32 bg-destructive/6 text-destructive-foreground",
};

export interface InboxGroup {
  kind: InboxKind;
  items: InboxItem[];
}

export function groupsOf(items: readonly InboxItem[]): InboxGroup[] {
  return SECTION_ORDER.map((kind) => ({ kind, items: items.filter((item) => item.kind === kind) })).filter((group) => group.items.length > 0);
}

const FAILED_REASON: Readonly<Record<FailureCause, string>> = {
  stop: "Stopped",
  closed: "PR closed",
  turn_failed: "Turn failed",
  report: "Agent gave up",
  watchdog: "Given up",
  reclaim: "Given up",
};

const isFailureCause = (cause: string | null): cause is FailureCause => (FAILURE_CAUSES as readonly string[]).includes(cause ?? "");

/** The row's chip: a few words on why the item is here. The full sentence waits in the expanded row. */
export function reasonOf(item: InboxItem): string {
  const attention = item.card.attention;
  switch (item.kind) {
    case "question":
      return attention?.kind === "pr_failed" ? "No PR" : "Needs answer";
    case "review":
      return attention?.kind === "would_merge" ? "Would merge" : "Handed over";
    case "revert_failed":
      return attention?.kind === "revert_failed" && attention.retried ? "Retry failed" : "Main is red";
    case "idle":
      return "Needs a message";
    case "held_idle":
      return "Hold idle";
    case "failed":
      if (attention?.kind === "failed" && attention.setup) return "Setup failed";
      if (isFailureCause(item.card.stageCause)) return FAILED_REASON[item.card.stageCause];
      if (attention?.kind === "closed") return "PR closed";
      return attention?.kind === "failed" ? "Turn failed" : "Failed";
  }
}

/** "12s", "4m", "3h", "2d": one unit, for a dense column. */
export function shortAge(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}
