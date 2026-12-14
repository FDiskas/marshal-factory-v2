"use client";

import { HARNESS_FROM_TEXT, harnessLabel, harnessLine, isAfter, isTerminalTurn, JOB_START, jobActions, modelLabel, parseCursor, totalTokens } from "@factory/core";
import { AnimatePresence, MotionConfig, motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { BotIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, CopyIcon, FileDiffIcon, GitPullRequestIcon, HandIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState, useTransition } from "react";
import { StopButton } from "@/app/(dashboard)/jobs/[id]/controls";
import { STAGE_META } from "@/components/board/stage-meta";
import { useMe } from "@/components/me";
import { Spend } from "@/components/spend";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { WaitingForSlot } from "@/components/waiting-for-slot";
import { cn } from "@/lib/utils";
import { CREDENTIAL_TEXT, formatDuration, modelSpendText, STATE_TEXT, turnEndText } from "../../../live/format";
import { actsOf, driverOfView, jobComputeSeconds, jobModel, type JobView, latestTurn, MAIN_PATH, stopOf, type TimelineItem } from "../../../live/timeline";
import type { FeedStatus } from "../../../live/use-event-source";
import { useNow } from "../../../live/use-now";
import { DriverBar } from "../driver-bar";
import type { JobTab } from "../job-tab";
import { NextAction } from "../next-action";
import { ActivityRow } from "./activity";
import { type Entry, entriesOf, type MarkTone, type PlanStep, planOf, type StepStatus, type Trace, traceOf } from "./model";
import { WorkingOutLoud } from "./working-out-loud";

const easeOut = [0.23, 1, 0.32, 1] as const;
const spring = { type: "spring", duration: 0.3, bounce: 0 } as const;
const enter = { duration: 0.2, ease: easeOut } as const;
const press = "transition-[transform,box-shadow,background-color] duration-150 ease-out active:scale-[0.97]";

type Tone = "info" | "primary" | "success" | "muted" | "destructive";
const toneBg: Record<Tone, string> = {
  destructive: "bg-destructive",
  info: "bg-info",
  primary: "bg-primary",
  success: "bg-success",
  muted: "bg-muted-foreground",
};

function LiveDot({ tone, live }: { tone: Tone; live: boolean }) {
  const reduce = useReducedMotion();
  return (
    <span aria-hidden className="relative inline-flex size-4 shrink-0 items-center justify-center">
      {live && !reduce && (
        <motion.span
          animate={{ scale: [1, 2.2], opacity: [0.45, 0] }}
          className={cn("absolute size-2 rounded-full", toneBg[tone])}
          key={tone}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      <span className={cn("relative size-2 rounded-full transition-colors duration-300", toneBg[tone])} />
    </span>
  );
}

function Rolling({ value, format }: { value: number; format: (n: number) => string }) {
  const reduce = useReducedMotion();
  const mv = useSpring(value, { stiffness: 120, damping: 22 });
  useEffect(() => {
    if (reduce) mv.jump(value);
    else mv.set(value);
  }, [value, reduce, mv]);
  const text = useTransform(mv, format);
  return <motion.span className="tabular-nums">{text}</motion.span>;
}

const nodeIn = { opacity: 0, scale: 0.9 };
const nodeShown = { opacity: 1, scale: 1 };

function StepNode({ status }: { status: StepStatus }) {
  const reduce = useReducedMotion();
  const solid = "flex size-5 items-center justify-center rounded-full";
  return (
    <span className="relative z-10 flex size-5 shrink-0 items-center justify-center bg-background">
      <AnimatePresence initial={false} mode="popLayout">
        {status === "done" ? (
          <motion.span animate={nodeShown} className={cn(solid, "bg-success text-white")} exit={nodeIn} initial={nodeIn} key="done" transition={enter}>
            <CheckIcon className="size-3" strokeWidth={3} />
          </motion.span>
        ) : status === "running" ? (
          <motion.span animate={nodeShown} className="relative size-5" exit={nodeIn} initial={nodeIn} key="run" transition={enter}>
            <span className="absolute inset-0 rounded-full border-2 border-info/24" />
            <svg aria-hidden className="absolute inset-0 size-5 animate-spin text-info motion-reduce:animate-none" viewBox="0 0 20 20">
              <circle cx="10" cy="10" fill="none" r="8" stroke="currentColor" strokeDasharray="14 60" strokeLinecap="round" strokeWidth="2.5" />
            </svg>
          </motion.span>
        ) : status === "waiting" ? (
          <motion.span animate={nodeShown} className={cn(solid, "relative bg-primary text-primary-foreground")} exit={nodeIn} initial={nodeIn} key="wait" transition={enter}>
            {reduce ? null : <motion.span animate={{ scale: [1, 1.8], opacity: [0.5, 0] }} className="absolute inset-0 rounded-full bg-primary" transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }} />}
            <HandIcon className="relative size-3" strokeWidth={2.5} />
          </motion.span>
        ) : status === "failed" ? (
          <motion.span animate={nodeShown} className={cn(solid, "bg-destructive text-white")} exit={nodeIn} initial={nodeIn} key="fail" transition={enter}>
            <XIcon className="size-3" strokeWidth={3} />
          </motion.span>
        ) : (
          <motion.span animate={nodeShown} className="size-5 rounded-full border-2 border-dashed border-input" exit={nodeIn} initial={nodeIn} key="pending" transition={enter} />
        )}
      </AnimatePresence>
    </span>
  );
}

const STEP_TEXT: Record<StepStatus, string> = { done: "done", running: "current", waiting: "needs you", failed: "failed", pending: "upcoming" };

function stepDetail(step: PlanStep, live: boolean): string {
  const calls = step.tools > 0 ? `${step.tools} tool call${step.tools > 1 ? "s" : ""} · ${formatDuration(step.ms)}` : step.ms > 0 ? formatDuration(step.ms) : null;
  switch (step.status) {
    case "running":
      return step.calling ? `Calling ${step.calling}` : live ? "Thinking…" : (calls ?? "In progress");
    case "waiting":
      return "Needs you";
    case "failed":
      return calls ? `Failed · ${calls}` : "Failed";
    case "done":
      return calls ?? "Done";
    case "pending":
      return calls ?? "Upcoming";
  }
}

function Plan({ steps, live, footer }: { steps: PlanStep[]; live: boolean; footer: ReactNode }) {
  const [planOpen, setPlanOpen] = useState(false);
  const doneCount = steps.filter((s) => s.status === "done").length;
  const current = steps.findIndex((s) => s.status !== "done" && s.status !== "pending");
  const activeStep = current >= 0 ? current : Math.max(steps.findLastIndex((s) => s.status === "done"), 0);
  return (
    <>
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-medium">Plan</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {doneCount} of {steps.length}
          </span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-muted">
          <motion.div animate={{ scaleX: doneCount / steps.length }} className="h-full origin-left rounded-full bg-success" initial={false} transition={spring} />
        </div>
      </div>
      <ol aria-label="Stages" className="flex flex-col">
        {steps.map((s, i) => {
          const last = i === steps.length - 1;
          const collapsed = !planOpen && i !== activeStep;
          return (
            <li
              aria-current={s.status !== "done" && s.status !== "pending" ? "step" : undefined}
              data-state={s.status}
              className={cn("relative gap-3 pb-4 last:pb-0 @3xl:flex", collapsed ? "hidden" : "flex", !planOpen && "@max-3xl:pb-0")}
              key={s.stage}
            >
              {!last && (
                <span aria-hidden className={cn("absolute top-6 bottom-1 left-[9px] w-0.5 overflow-hidden rounded-full bg-border", !planOpen && "hidden @3xl:block")}>
                  <motion.span animate={{ scaleY: s.status === "done" ? 1 : 0 }} className="block h-full origin-top bg-success" initial={false} transition={spring} />
                </span>
              )}
              <StepNode status={s.status} />
              <div className="min-w-0 flex-1">
                <div className={cn("font-medium transition-colors", s.status === "pending" && "text-muted-foreground", s.status === "failed" && "text-destructive-foreground", s.status === "waiting" && "text-primary-text")}>
                  {STAGE_META[s.stage].label}
                  <span className="sr-only">, {STEP_TEXT[s.status]}</span>
                </div>
                <div className="truncate text-xs text-muted-foreground tabular-nums">{stepDetail(s, live)}</div>
              </div>
            </li>
          );
        })}
      </ol>
      <button
        aria-expanded={planOpen}
        className="-my-2 -ms-2 flex h-8 cursor-pointer items-center gap-1 self-start rounded-md px-2 text-xs text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @3xl:hidden"
        onClick={() => setPlanOpen((o) => !o)}
        type="button"
      >
        {planOpen ? "Show current step" : `Show all ${steps.length} steps`}
        <ChevronDownIcon className={cn("size-3.5 transition-transform", planOpen && "rotate-180")} />
      </button>
      {footer}
    </>
  );
}

function Stats({ view }: { view: JobView }) {
  const model = jobModel(view);
  const tokens = model.tokens ? totalTokens(model.tokens) : null;
  const cost = modelSpendText(model, "—");
  const toolCalls = view.items.filter((item) => item.kind === "tool").length;
  const harness = harnessLine(view.harness);
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-1.5 border-t pt-3 text-xs @3xl:mt-auto @3xl:grid-cols-1">
      {[
        { label: "Tokens", node: tokens === null ? "—" : <Rolling format={(n) => Math.round(n).toLocaleString("en-US")} value={tokens} />, title: undefined },
        { label: "Cost", node: cost.text, title: cost.title ?? undefined },
        { label: "Tool calls", node: <Rolling format={(n) => String(Math.round(n))} value={toolCalls} />, title: undefined },
        { label: "Model", node: <span className="font-mono text-[11px]">{view.harness.model === null ? "Default" : modelLabel(view.harness.model)}</span>, title: harness },
      ].map((s) => (
        <div className={cn("flex min-w-0 flex-col gap-0.5 @3xl:flex-row @3xl:justify-between", s.label === "Model" && "hidden @3xl:flex")} key={s.label}>
          <dt className="text-muted-foreground">{s.label}</dt>
          <dd className="truncate font-medium tabular-nums" title={s.title}>
            {s.node}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const MARK: Record<MarkTone, string> = { primary: "bg-primary", success: "bg-success", destructive: "bg-destructive", muted: "bg-muted-foreground/56" };

/** devl's trace strip as the attempt's turns: each turn's stretch at a stage in that stage's color, idle stretches shrunk to a gap, and what people and the factory did as dots. */
function TraceStrip({ trace }: { trace: Trace }) {
  const summary = trace.turns === 0 ? "No turns yet" : `${trace.turns} ${trace.turns === 1 ? "turn" : "turns"} · ${formatDuration(trace.ms)}`;
  return (
    <div className="flex items-center gap-3 border-b px-4 py-2.5">
      <span className="hidden w-14 shrink-0 text-xs font-medium text-muted-foreground @md:block">Timeline</span>
      <div role="img" aria-label={`Timeline of this attempt: ${summary}`} className="relative h-5 min-w-0 flex-1">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
        {trace.turns > 0 ? <div className="absolute inset-y-0 left-0 rounded-sm bg-foreground/[0.04] dark:bg-foreground/[0.06]" style={{ width: `${(trace.head ?? 1) * 100}%` }} /> : null}
        {trace.bars.map((bar) => (
          <motion.span
            animate={{ opacity: 1, scaleY: 1 }}
            className={cn("absolute top-1/2 h-2.5 -translate-y-1/2 rounded-[calc(var(--radius)*0.3)]", STAGE_META[bar.stage].dot, bar.live && "animate-pulse motion-reduce:animate-none")}
            initial={{ opacity: 0, scaleY: 0.4 }}
            key={bar.key}
            style={{ left: `calc(${bar.from * 100}% + 1px)`, width: `max(3px, calc(${(bar.to - bar.from) * 100}% - 2px))` }}
            title={`Turn ${bar.turn} · ${STAGE_META[bar.stage].label} · ${formatDuration(bar.ms)}`}
            transition={enter}
          />
        ))}
        {trace.marks.map((mark) => (
          <span className={cn("absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background", MARK[mark.tone])} key={mark.key} style={{ left: `${mark.at * 100}%` }} title={mark.label} />
        ))}
        {trace.head !== null ? (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-foreground/48" style={{ left: `${trace.head * 100}%` }} />
        ) : null}
      </div>
      <span className="shrink-0 text-right font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">{summary}</span>
    </div>
  );
}

const STATUS_TEXT: Record<FeedStatus, string> = { connecting: "Connecting", live: "Live", reconnecting: "Reconnecting", signed_out: "Signed out" };

/**
 * Empty and visually hidden while live: the footer already says Live, and on a settled job a second Live reads as
 * running. The live region stays mounted, so a later drop to Reconnecting is announced as a change.
 */
function Connection({ status }: { status: FeedStatus }) {
  const live = status === "live";
  return (
    <span className={cn("flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground", live && "sr-only")} aria-live="polite" data-feed-status={status}>
      {live ? null : (
        <>
          <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground/40" />
          {STATUS_TEXT[status]}
        </>
      )}
    </span>
  );
}

function statusOf(view: JobView): { label: string; tone: Tone; live: boolean } {
  const turn = latestTurn(view);
  if (turn && !isTerminalTurn(turn.state) && stopOf(view) === null) return { label: `Turn ${turn.n} ${STATE_TEXT[turn.state].toLowerCase()}`, tone: "info", live: true };
  if (view.stage === "waiting") return { label: "Needs you", tone: "primary", live: true };
  if (view.stage === "failed") return { label: "Failed", tone: "destructive", live: false };
  if (view.stage === "merged") return { label: "Merged", tone: "success", live: false };
  return { label: STAGE_META[view.stage].label, tone: "muted", live: false };
}


/** When the turn under way was requested, for the header's clock and the working header's. */
function liveSinceOf(view: JobView): number | null {
  const turn = latestTurn(view);
  if (!turn || isTerminalTurn(turn.state)) return null;
  const requested = view.items.findLast((item) => item.kind === "turn" && item.turn === turn.id && item.mark.phase === "requested");
  return requested ? Date.parse(requested.at) : null;
}

/** devl's run replay top bar as the job's header: the title and repository, a meta line, the status pill with the running turn's clock, and the job's own Take over and Stop. It sits above the tab bar, which stays one mounted instance across tabs. */
export function ReplayHeader({ job, view, status, readAt }: { job: string; view: JobView; status: FeedStatus; readAt: number }) {
  return (
    <MotionConfig reducedMotion="user">
      <Header job={job} view={view} status={status} now={useNow() ?? readAt} liveSince={liveSinceOf(view)} />
    </MotionConfig>
  );
}

function Header({ job, view, status, now, liveSince }: { job: string; view: JobView; status: FeedStatus; now: number; liveSince: number | null }) {
  const turn = latestTurn(view);
  const total = jobModel(view);
  const can = jobActions(actsOf(view), useMe());
  const state = statusOf(view);
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-card text-foreground shadow-xs/5">
        <BotIcon aria-hidden className="size-4" />
      </span>
      <div className="min-w-48 flex-1">
        <div className="flex items-center gap-2">
          <h1 className="truncate font-medium" title={view.title ?? undefined}>
            {view.title}
          </h1>
          {view.repo ? <span className="hidden truncate rounded-md bg-muted px-1.5 font-mono text-[11px] text-muted-foreground @md:inline">{view.repo}</span> : null}
        </div>
        <p className="flex min-w-0 items-center gap-x-2 overflow-hidden text-xs whitespace-nowrap text-muted-foreground [&>*]:shrink-0 [&>*+*]:before:me-2 [&>*+*]:before:text-muted-foreground/50 [&>*+*]:before:content-['·']">
          <span data-credential={turn?.credential ?? undefined}>
            {harnessLabel(view.harness.harness)}
            {view.harnessFrom ? ` · ${HARNESS_FROM_TEXT[view.harnessFrom]}` : null}
            {turn?.credential ? ` · ${CREDENTIAL_TEXT[turn.credential]}` : null}
          </span>
          <span className="tabular-nums">Attempt {view.attempt}</span>
          {!turn && view.stage === "queued" ? (
            <WaitingForSlot />
          ) : turn && isTerminalTurn(turn.state) ? (
            <span className={cn(turn.state === "failed" && "text-destructive-foreground")}>
              {turn.outcome ? turnEndText(turn.n, turn.outcome, view.repo) : `Turn ${turn.n} ${STATE_TEXT[turn.state].toLowerCase()}`}
            </span>
          ) : null}
          <Spend model={total} computeSeconds={jobComputeSeconds(view, now)} suffix={view.attempt > 1 && total.usd !== null ? " in total" : undefined} />
          {view.repo ? <span className="font-mono @md:hidden">{view.repo}</span> : null}
          {view.pr ? (
            <a href={view.pr.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
              <GitPullRequestIcon aria-hidden className="size-3.5" />
              PR #{view.pr.number}
            </a>
          ) : null}
          <Connection status={status} />
        </p>
      </div>
      <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
        <span className="inline-flex h-7 items-center gap-1.5 rounded-full border bg-card ps-2 pe-2.5 text-xs font-medium">
          <LiveDot live={state.live} tone={state.tone} />
          <AnimatePresence initial={false} mode="wait">
            <motion.span animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} initial={{ opacity: 0, y: 6 }} key={state.label} transition={enter}>
              {state.label}
            </motion.span>
          </AnimatePresence>
        </span>
        {liveSince !== null ? <time className="min-w-10 text-center text-xs text-muted-foreground tabular-nums">{formatDuration(now - liveSince)}</time> : null}
        {driverOfView(view) === null ? <DriverBar job={job} view={view} /> : null}
        {can.stop === true ? <StopButton job={job} pr={view.pr !== null} /> : null}
      </div>
    </header>
  );
}

function prBadge(view: JobView, items: readonly TimelineItem[]): { label: string; variant: "info" | "success" | "secondary" | "error" | "warning" } {
  const pr = latestTurn(view)?.pr;
  if (view.merge.prState === "merged" || view.stage === "merged") return { label: "Merged", variant: "success" };
  if (view.merge.prState === "closed") return { label: "Closed", variant: "secondary" };
  if (view.pr) return { label: "Open", variant: "info" };
  if (pr?.result?.kind === "failed") return { label: "Not opened", variant: "error" };
  if (pr && pr.dispatches > pr.failures) return { label: "Opening", variant: "warning" };
  if (items.some((item) => item.kind === "pr")) return { label: "Requested", variant: "secondary" };
  return { label: "No PR yet", variant: "secondary" };
}

/** devl's output card as what the job has produced: its PR and the agent's latest message. */
function JobOutput({ view, live, onTab }: { view: JobView; live: boolean; onTab: (tab: JobTab) => void }) {
  const request = view.items.findLast((item) => item.kind === "pr");
  const message = view.items.findLast((item) => item.kind === "message" && item.role === "assistant");
  const text = message?.kind === "message" ? message.text : null;
  const badge = prBadge(view, view.items);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center gap-3 border-b p-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-stage-pr/12 text-stage-pr">
          <GitPullRequestIcon aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            {view.pr ? (
              <a href={view.pr.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                PR #{view.pr.number}
              </a>
            ) : (
              "PR"
            )}
          </div>
          <div className="truncate text-xs text-muted-foreground">{request?.kind === "pr" && request.request ? request.request.title : "The agent has not asked for one yet"}</div>
        </div>
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} initial={{ scale: 0.95, opacity: 0 }} key={badge.label} transition={enter}>
            <Badge variant={badge.variant}>{badge.label}</Badge>
          </motion.span>
        </AnimatePresence>
      </div>
      <div className="p-4">
        <h3 className="mb-2 text-xs font-medium text-muted-foreground">Latest from the agent</h3>
        <div className="max-h-72 min-h-16 overflow-y-auto rounded-xl border p-3 text-sm/6 break-words whitespace-pre-wrap">
          {text ? (
            text
          ) : live ? (
            <div className="flex flex-col gap-2 pt-1">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-11/12" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">No message yet.</span>
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <Button
            disabled={!text}
            onClick={() => {
              if (text) navigator.clipboard?.writeText(text).catch(() => {});
              setCopied(true);
            }}
            className={cn(press, "min-w-22")}
            size="sm"
            variant="outline"
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button className={press} onClick={() => onTab("diff")} size="sm" variant="ghost">
            <FileDiffIcon />
            Open diff
          </Button>
        </div>
      </div>
    </div>
  );
}

function ShowEarlier({ loadOlder }: { loadOlder: () => Promise<void> }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button type="button" variant="ghost" size="sm" disabled={pending} className="press mb-2 self-center" onClick={() => startTransition(loadOlder)}>
      {pending ? <Spinner /> : <ChevronUpIcon />}
      Show earlier
    </Button>
  );
}

const WORKING_TEXT = { pending: "Starting the sandbox", running: "Agent working" } as const;

function workingText(view: JobView, status: FeedStatus): string | null {
  const state = latestTurn(view)?.state;
  if (status !== "live" || stopOf(view) !== null) return null;
  return state === "pending" || state === "running" ? WORKING_TEXT[state] : null;
}

const arrivedLive = (key: string, lastInitialKey: string | null) => lastInitialKey !== null && isAfter(parseCursor(key) ?? JOB_START, parseCursor(lastInitialKey) ?? JOB_START);

function GroupHead({ entry, first }: { entry: Entry; first: boolean }) {
  return (
    <div className={cn("flex items-center gap-2 px-2 pb-1 text-xs text-muted-foreground", first ? "pt-0" : "pt-4")}>
      <span className="flex size-4 items-center justify-center rounded bg-muted text-[10px] font-medium tabular-nums">{MAIN_PATH.indexOf(entry.stage) + 1}</span>
      <span className="truncate font-medium">{STAGE_META[entry.stage].label}</span>
    </div>
  );
}

export interface RunReplayProps {
  job: string;
  view: JobView;
  status: FeedStatus;
  lastInitialKey: string | null;
  loadOlder: () => Promise<void>;
  onTab: (tab: JobTab) => void;
  readAt: number;
  /** Prompt, checks, earlier attempts and the message box, under the output. */
  details: ReactNode;
}

/**
 * devl's run replay as a job's Timeline under its header and the tab bar: the attempt's trace, the stages as the plan,
 * every timeline item in the activity log, and the next action with the job's output on the right. Below the widest
 * layout only the next action and the details move above the activity, so the next action stays first and the live
 * tail stays near the top: the PR shows in the header and the activity, the latest message in the activity.
 */
export function RunReplay({ job, view, status, lastInitialKey, loadOlder, onTab, readAt, details }: RunReplayProps) {
  const now = Math.max(useNow() ?? readAt, ...view.items.slice(-1).map((item) => Date.parse(item.at)));
  const entries = useMemo(() => entriesOf(view.items, now, view.windowStage), [view.items, now, view.windowStage]);
  const steps = useMemo(() => planOf(view.stage, view.items, entries, now), [view.stage, view.items, entries, now]);
  const trace = useMemo(() => traceOf(entries, now), [entries, now]);
  const working = workingText(view, status);
  const liveSince = liveSinceOf(view);
  const current = steps.find((s) => s.status !== "done" && s.status !== "pending");
  const step = current ? `${STAGE_META[current.stage].label}${current.calling ? ` · ${current.calling}` : ""}` : null;
  return (
    <MotionConfig reducedMotion="user">
      <div className="@container relative isolate flex w-full flex-col bg-background text-sm text-foreground">
        <TraceStrip trace={trace} />
        <div className="grid grid-cols-[minmax(0,1fr)] [grid-template-areas:'rail'_'output'_'activity'] @3xl:grid-cols-[17.5rem_minmax(0,1fr)] @3xl:grid-rows-[auto_1fr] @3xl:[grid-template-areas:'rail_output'_'rail_activity'] @6xl:grid-cols-[17.5rem_minmax(0,1fr)_minmax(0,26rem)] @6xl:grid-rows-1 @6xl:[grid-template-areas:'rail_activity_output']">
          <aside aria-label="Plan" className="border-b [grid-area:rail] @3xl:border-e @3xl:border-b-0">
            <div className="flex flex-col gap-4 p-4 @3xl:sticky @3xl:top-11 @3xl:h-full @3xl:max-h-[calc(100svh-5.25rem)] @3xl:overflow-y-auto">
              <Plan steps={steps} live={working !== null} footer={<Stats view={view} />} />
            </div>
          </aside>
          <section aria-label="Output" className="border-b p-4 [grid-area:output] @max-6xl:[&:not(:has([data-above-activity]:not(:empty)))]:hidden @6xl:border-s @6xl:border-b-0">
            <div className="flex flex-col gap-4 @6xl:sticky @6xl:top-15 @6xl:max-h-[calc(100svh-6.25rem)] @6xl:overflow-y-auto">
              <h2 className="-mb-2 hidden font-medium @6xl:block">Output</h2>
              <div data-above-activity className="contents">
                <NextAction job={job} view={view} />
              </div>
              <div className="hidden @6xl:block">
                <JobOutput view={view} live={working !== null} onTab={onTab} />
              </div>
              <div data-above-activity className="contents">
                {details}
              </div>
            </div>
          </section>
          <section aria-label="Run activity" className="flex min-w-0 flex-col p-4 [grid-area:activity]">
            <h2 className="mb-2 font-medium">Activity</h2>
            {view.hasOlder ? <ShowEarlier loadOlder={loadOlder} /> : null}
            <ol className="flex flex-col" aria-label="Timeline" data-events={view.events}>
              {entries.map((entry, i) => (
                <li key={entry.item.key} data-key={entry.item.key} className={arrivedLive(entry.item.key, lastInitialKey) ? "timeline-enter" : undefined}>
                  {entry.heads && entry.item.kind !== "attempt" ? <GroupHead entry={entry} first={i === 0} /> : null}
                  <ActivityRow entry={entry} job={job} />
                </li>
              ))}
            </ol>
            <div role="status" className="px-2 pt-2 empty:absolute empty:p-0">
              {working ? <WorkingOutLoud title={working} step={step} since={liveSince} /> : null}
            </div>
          </section>
        </div>
      </div>
    </MotionConfig>
  );
}
