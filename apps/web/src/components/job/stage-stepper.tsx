import type { Stage } from "@factory/core";
import { CheckIcon } from "lucide-react";
import { Fragment } from "react";
import { cn } from "@/lib/utils";
import type { TimelineItem } from "../../live/timeline";

export const MAIN_PATH = ["queued", "triage", "investigating", "implementing", "verifying", "pr", "merged"] as const satisfies readonly Stage[];
type PathStage = (typeof MAIN_PATH)[number];

const onPath = (stage: Stage): stage is PathStage => (MAIN_PATH as readonly Stage[]).includes(stage);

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

const CURRENT: Record<PathStage, string> = {
  queued: "bg-stage-queued ring-stage-queued/20",
  triage: "bg-stage-triage ring-stage-triage/20",
  investigating: "bg-stage-investigating ring-stage-investigating/20",
  implementing: "bg-stage-implementing ring-stage-implementing/20",
  verifying: "bg-stage-verifying ring-stage-verifying/20",
  pr: "bg-stage-pr ring-stage-pr/20",
  merged: "bg-stage-merged ring-stage-merged/20",
};

const HALT = {
  waiting: { dot: "bg-primary ring-primary/20", text: "text-primary", label: "Needs you" },
  failed: { dot: "bg-destructive ring-destructive/20", text: "text-destructive-foreground", label: "Failed" },
} as const;

const LABEL: Record<PathStage, string> = { queued: "Queued", triage: "Triage", investigating: "Investigating", implementing: "Implementing", verifying: "Verifying", pr: "PR", merged: "Merged" };

/** The job's place on the main path: done steps carry a check, the current one its stage color, upcoming ones stay faint. */
export function StageStepper({ stage, items }: { stage: Stage; items: readonly TimelineItem[] }) {
  const { steps, halt } = stagePath(stage, items);
  const lost = halt !== null && !steps.some((s) => s.state === "current");
  return (
    <ol aria-label="Stages" className="flex min-w-0 items-center gap-1.5 text-xs whitespace-nowrap">
      {steps.map(({ stage: s, state }, i) => {
        const haltHere = state === "current" ? halt : null;
        return (
          <Fragment key={s}>
            {i > 0 ? <li aria-hidden className={cn("h-px max-w-16 min-w-2 flex-1", state === "upcoming" ? "bg-border" : "bg-success/50")} /> : null}
            <li data-state={state} aria-current={state === "current" ? "step" : undefined} title={LABEL[s]} className="flex shrink-0 items-center gap-1.5">
              {state === "done" ? (
                <span aria-hidden className="flex size-3.5 items-center justify-center rounded-full bg-success/15 text-success-foreground">
                  <CheckIcon className="size-2.5" strokeWidth={3} />
                </span>
              ) : (
                <span aria-hidden className={cn("mx-[3px] size-2 rounded-full", state === "current" ? cn("ring-4", haltHere ? HALT[haltHere].dot : CURRENT[s]) : "bg-muted-foreground/24")} />
              )}
              <span className={cn(state === "current" ? "font-medium text-foreground" : "sr-only @2xl:not-sr-only", state === "done" && "text-muted-foreground", state === "upcoming" && "text-muted-foreground/60")}>
                {LABEL[s]}
                {state !== "current" ? <span className="sr-only">{state === "done" ? ", done" : ", upcoming"}</span> : null}
              </span>
              {haltHere ? <span className={cn("font-medium", HALT[haltHere].text)}>· {HALT[haltHere].label}</span> : null}
            </li>
          </Fragment>
        );
      })}
      {lost && halt ? (
        <li className="flex shrink-0 items-center gap-1.5 ps-1">
          <span aria-hidden className={cn("size-2 rounded-full ring-4", HALT[halt].dot)} />
          <span className={cn("font-medium", HALT[halt].text)}>{HALT[halt].label}</span>
        </li>
      ) : null}
    </ol>
  );
}
