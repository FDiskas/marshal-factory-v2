import type { Stage, TurnOutcome } from "@factory/core";
import { MAIN_PATH, type PathStage, pathStageAfter, type TimelineItem } from "../../../live/timeline";
import { stagePath } from "../stage-path";
import { turnEndLine } from "../../../live/format";

export type { PathStage };

const time = (iso: string) => Date.parse(iso);

/** One row of the activity log. Entries at one main-path stage in a row form a group, which the first of them heads. */
export interface Entry {
  item: TimelineItem;
  stage: PathStage;
  heads: boolean;
  /** Milliseconds since the group's first entry. */
  offset: number;
  /** The group's length in milliseconds: the scale of a tool's waterfall. */
  span: number;
  /** How long a finished tool call took. */
  ms: number | null;
}

const endOf = (item: TimelineItem, now: number): number => (item.kind === "tool" ? (item.endedAt ? time(item.endedAt) : now) : time(item.at));

/** `windowStage` is the main-path stage the first row started from, which the fold walks through every row its window dropped. */
export function entriesOf(items: readonly TimelineItem[], now: number, windowStage: PathStage): Entry[] {
  const entries: Entry[] = [];
  let stage = windowStage;
  let start = 0;
  let head = 0;
  items.forEach((item, i) => {
    const next = pathStageAfter(stage, item);
    const heads = i === 0 || next !== stage || item.kind === "attempt";
    stage = next;
    if (heads) {
      start = time(item.at);
      head = entries.length;
    }
    const ms = item.kind === "tool" && item.endedAt ? Math.max(time(item.endedAt) - time(item.at), 0) : null;
    entries.push({ item, stage, heads, offset: time(item.at) - start, span: 0, ms });
    const span = Math.max(endOf(item, now) - start, 1);
    for (let g = head; g < entries.length; g++) entries[g]!.span = Math.max(entries[g]!.span, span);
  });
  return entries;
}

/** A turn from its request to its end, or to now while it runs. */
export interface TurnSpan {
  n: number;
  start: number;
  end: number;
  live: boolean;
  outcome: TurnOutcome | null;
}

export function turnSpansOf(items: readonly TimelineItem[], now: number): TurnSpan[] {
  const spans = new Map<string, TurnSpan>();
  const windowStart = items[0] ? time(items[0].at) : now;
  for (const item of items) {
    if (item.kind !== "turn") continue;
    const at = time(item.at);
    const span = spans.get(item.turn) ?? { n: item.n, start: item.mark.phase === "requested" ? at : windowStart, end: now, live: true, outcome: null };
    if (item.mark.phase === "ended") Object.assign(span, { end: at, live: false, outcome: item.mark.outcome });
    spans.set(item.turn, span);
  }
  return [...spans.values()];
}

/** Milliseconds of [from, to] that a turn covered: how long the agent worked in that window. */
const turnTime = (spans: readonly TurnSpan[], from: number, to: number) => spans.reduce((ms, s) => ms + Math.max(0, Math.min(to, s.end) - Math.max(from, s.start)), 0);

/** A run of entries at one stage, from its first entry to the next group's, or to now for the last one. */
interface Segment {
  stage: PathStage;
  from: number;
  to: number;
}

function segmentsOf(entries: readonly Entry[], now: number): Segment[] {
  const heads = entries.filter((e) => e.heads);
  return heads.map((e, i) => ({ stage: e.stage, from: time(e.item.at), to: heads[i + 1] ? time(heads[i + 1]!.item.at) : now }));
}

/** The entries since the newest attempt began: what the plan and the trace describe. */
function currentAttempt(entries: readonly Entry[]): Entry[] {
  const at = entries.findLastIndex((e) => e.item.kind === "attempt");
  return at < 0 ? [...entries] : entries.slice(at);
}

export type StepStatus = "done" | "skipped" | "running" | "waiting" | "failed" | "pending";

export interface PlanStep {
  stage: PathStage;
  status: StepStatus;
  tools: number;
  /** Turn time spent at this stage. */
  ms: number;
  /** The tool call the agent is in at the current stage. */
  calling: string | null;
}

/** Whether the attempt's agent has begun: its turn started, or it already did something. The job has then left the queue. */
const begun = (attempt: readonly Entry[]) => attempt.some((e) => (e.item.kind === "turn" && e.item.mark.phase === "started") || e.item.kind === "tool" || e.item.kind === "message" || e.item.kind === "report");

/**
 * The main path as the attempt walked it. A stage counts from the furthest one the attempt reached, so a resume turn,
 * which moves the job back to Queued until the agent reports again, keeps its progress, and its work counts at that stage.
 * Stages the attempt passed over without doing anything there are skipped, not done.
 */
export function planOf(stage: Stage, items: readonly TimelineItem[], entries: readonly Entry[], now: number): PlanStep[] {
  const { steps, halt } = stagePath(stage, items);
  let furthest = 0;
  const attempt = currentAttempt(entries).map((e) => {
    furthest = Math.max(furthest, MAIN_PATH.indexOf(e.stage));
    return { ...e, stage: MAIN_PATH[furthest]! };
  });
  const spans = turnSpansOf(
    attempt.map((e) => e.item),
    now,
  );
  const segments = segmentsOf(attempt, now);
  const merged = stage === "merged";
  const reached = Math.max(furthest, steps.findIndex((s) => s.state === "current"));
  const left = begun(attempt);
  return steps.map(({ stage: s }, i) => {
    const tools = attempt.filter((e) => e.stage === s && e.item.kind === "tool");
    const visited = i === 0 || attempt.some((e) => e.stage === s);
    const running = tools.findLast((e) => e.item.kind === "tool" && e.item.status === "running");
    const status: StepStatus =
      merged || i < reached
        ? visited
          ? "done"
          : "skipped"
        : i > reached
          ? "pending"
          : halt === "waiting"
            ? "waiting"
            : halt === "failed"
              ? "failed"
              : i === 0 && left
                ? "done"
                : "running";
    return {
      stage: s,
      status,
      tools: tools.length,
      ms: segments.filter((g) => g.stage === s).reduce((ms, g) => ms + turnTime(spans, g.from, g.to), 0),
      calling: running?.item.kind === "tool" ? running.item.title : null,
    };
  });
}

/** A turn's stretch at one stage on the trace, placed in 0..1 of its width. */
export interface TraceBar {
  key: string;
  stage: PathStage;
  turn: number;
  from: number;
  to: number;
  ms: number;
  live: boolean;
}

export type MarkTone = "primary" | "success" | "destructive" | "muted";

export interface TraceMark {
  key: string;
  at: number;
  tone: MarkTone;
  label: string;
}

export interface Trace {
  bars: TraceBar[];
  marks: TraceMark[];
  /** Turn time in the attempt. */
  ms: number;
  turns: number;
  live: boolean;
  /** Where now sits while a turn runs, short of the end so the trace shows room ahead. */
  head: number | null;
}

/** How much of the trace a running turn leaves ahead of now. */
const HEADROOM = 1.25;

/** The share of the trace each idle gap between turns takes, so a day of waiting reads as a break, not as the whole bar. */
const GAP_SHARE = 0.04;

function markOf(item: TimelineItem): Omit<TraceMark, "key" | "at"> | null {
  switch (item.kind) {
    case "answer":
      return { tone: "primary", label: "Answered" };
    case "control":
      return { tone: "primary", label: item.control.kind === "steer" ? "Message" : item.control.kind === "interrupt" ? "Interrupt" : "Stop" };
    case "driver":
      return { tone: "primary", label: item.driver === null ? "Handed back" : "Taken over" };
    case "pr_opened":
      return { tone: "success", label: `PR #${item.number} opened` };
    case "pr_failed":
      return { tone: "destructive", label: "PR failed" };
    case "stage":
      return item.to === "failed" ? { tone: "destructive", label: "Failed" } : item.to === "merged" ? { tone: "success", label: "Merged" } : null;
    case "report":
      return item.report.stage === "waiting" ? { tone: "primary", label: "Asked a question" } : { tone: "muted", label: "Stage report" };
    case "turn":
      return item.mark.phase === "ended" && item.mark.outcome !== "done" ? { tone: item.mark.outcome === "cancelled" || item.mark.outcome === "interrupted" ? "muted" : "destructive", label: turnEndLine(item.n, item.mark.text) } : null;
    default:
      return null;
  }
}

/**
 * The attempt on one axis: turn time runs to scale and each idle stretch between turns shrinks to a fixed gap,
 * so the trace shows where the agent worked and where it waited.
 */
export function traceOf(entries: readonly Entry[], now: number): Trace {
  const attempt = currentAttempt(entries);
  const spans = turnSpansOf(
    attempt.map((e) => e.item),
    now,
  ).sort((a, b) => a.start - b.start);
  const ms = spans.reduce((total, s) => total + (s.end - s.start), 0);
  const first = attempt[0] ? time(attempt[0].item.at) : now;
  const last = attempt.reduce((t, e) => Math.max(t, time(e.item.at)), first);
  const gap = Math.max(ms * GAP_SHARE, 1);
  const leading = spans.length > 0 && first < spans[0]!.start;
  const trailing = spans.length > 0 && last > spans.at(-1)!.end;
  const gaps = Math.max(spans.length - 1, 0) + (leading ? 1 : 0) + (trailing ? 1 : 0);
  const live = spans.some((s) => s.live);
  const length = (ms + gap * gaps || 1) * (live ? HEADROOM : 1);
  const x = (t: number): number => {
    let pos = leading ? gap : 0;
    if (spans.length === 0) return last > first ? (t - first) / (last - first) : 0;
    if (t < spans[0]!.start) return leading ? (gap * (t - first)) / Math.max(spans[0]!.start - first, 1) / length : 0;
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i]!;
      if (t <= s.end) return (pos + Math.max(t - s.start, 0)) / length;
      pos += s.end - s.start;
      const next = spans[i + 1];
      const until = next ? next.start : last;
      if (t < until || !next) return Math.min((pos + (gap * (t - s.end)) / Math.max(until - s.end, 1)) / length, 1);
      pos += gap;
    }
    return 1;
  };
  const bars = segmentsOf(attempt, now).flatMap((g) =>
    spans
      .filter((s) => Math.min(g.to, s.end) > Math.max(g.from, s.start))
      .map((s) => {
        const from = Math.max(g.from, s.start);
        const to = Math.min(g.to, s.end);
        return { key: `${s.n}:${g.stage}:${from}`, stage: g.stage, turn: s.n, from: x(from), to: x(to), ms: to - from, live: s.live && to === s.end };
      }),
  );
  const marks = attempt.flatMap((e) => {
    const mark = markOf(e.item);
    return mark ? [{ key: e.item.key, at: x(time(e.item.at)), ...mark }] : [];
  });
  return { bars, marks, ms, turns: spans.length, live, head: live ? x(now) : null };
}

