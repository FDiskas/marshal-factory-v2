import type { Stage } from "@factory/core";
import { MAIN_PATH, onPath, type PathStage, type TimelineItem } from "../../live/timeline";


export type StepState = "done" | "current" | "upcoming";
/** `waiting` and `failed` are not steps: they are what happened at the step the job stood on. */
export type Halt = "waiting" | "failed" | null;
export interface Step {
  stage: PathStage;
  state: StepState;
}
export interface StagePath {
  steps: Step[];
  halt: Halt;
}

/**
 * The main-path stage a waiting or failed job stood on, read from the newest loaded stage move or agent stage report.
 * Moves the agent caused reach the timeline only as reports, so both count. Null when neither is loaded.
 */
function lastPathStage(items: readonly TimelineItem[]): PathStage | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!;
    if (item.kind === "report" && onPath(item.report.stage)) return item.report.stage;
    if (item.kind !== "stage") continue;
    if (onPath(item.to)) return item.to;
    if (onPath(item.from)) return item.from;
  }
  return null;
}

export function stagePath(stage: Stage, items: readonly TimelineItem[]): StagePath {
  const halt: Halt = stage === "waiting" || stage === "failed" ? stage : null;
  const at = onPath(stage) ? stage : lastPathStage(items);
  const index = at === null ? -1 : MAIN_PATH.indexOf(at);
  const merged = stage === "merged";
  return {
    halt,
    steps: MAIN_PATH.map((s, i) => ({ stage: s, state: merged || i < index ? "done" : i === index ? "current" : "upcoming" })),
  };
}
