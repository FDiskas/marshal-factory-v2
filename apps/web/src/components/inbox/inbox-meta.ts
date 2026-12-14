import { FAILURE_CAUSES, type FailureCause, type InboxItem, type InboxKind, type JobActions } from "@factory/core";
import { CircleAlertIcon, GitPullRequestIcon, HandIcon, type LucideIcon, MessageCircleQuestionIcon, PauseIcon, TriangleAlertIcon } from "lucide-react";

export type Tone = "neutral" | "primary" | "info" | "warning" | "destructive";

/** What each kind is called on the card, and the tone its age pill and reason badge take. */
export const KIND: Readonly<Record<InboxKind, { label: string; icon: LucideIcon; tone: Tone }>> = {
  question: { label: "Question", icon: MessageCircleQuestionIcon, tone: "primary" },
  revert_failed: { label: "Revert failed", icon: TriangleAlertIcon, tone: "destructive" },
  review: { label: "Review", icon: GitPullRequestIcon, tone: "info" },
  idle: { label: "Interrupted", icon: PauseIcon, tone: "neutral" },
  held_idle: { label: "Idle hold", icon: HandIcon, tone: "warning" },
  failed: { label: "Failed", icon: CircleAlertIcon, tone: "destructive" },
};

/** devl's risk tint, carried by the age pill: how urgent the kind is, at a glance. */
export const TONE_TINT: Readonly<Record<Tone, string>> = {
  neutral: "bg-muted text-muted-foreground",
  primary: "bg-primary/8 text-primary-text dark:bg-primary/16",
  info: "bg-info/12 text-info-foreground",
  warning: "bg-warning/14 text-warning-foreground",
  destructive: "bg-destructive/12 text-destructive-foreground",
};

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

export interface Shortcuts {
  Y?: string;
  N?: string;
}

/** What Y and N press on the item's card, as the footer hint words it. Only offered actions get a key, and every offered Dismiss gets N. */
export function shortcutsOf(item: InboxItem, can: Pick<JobActions, "dismiss" | "merge" | "retryJob" | "retryRevert">): Shortcuts {
  const dismiss = typeof can.dismiss === "string" ? "dismiss" : undefined;
  switch (item.kind) {
    case "failed":
      return { Y: can.retryJob === true && !item.card.acts.retryOpen ? "retry" : undefined, N: dismiss };
    case "revert_failed":
      return { Y: can.retryRevert === true ? "retry revert" : undefined, N: dismiss };
    case "review":
      return { Y: "no" in can.merge ? undefined : "merge", N: dismiss };
    case "held_idle":
    case "idle":
      return { N: dismiss };
    case "question":
      return {};
  }
}
