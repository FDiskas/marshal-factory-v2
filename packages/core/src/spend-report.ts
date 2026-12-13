import type { HarnessId } from "./harness";
import type { RepoFullName } from "./ids";
import { addModelSpend, type AwakeWindow, awakeSeconds, computeUsd, type ModelSpend, modelSpendOf, NO_MODEL_SPEND, type TurnMetering } from "./usage";

export interface SpendSubject {
  harness: HarnessId;
  model: string | null;
  repo: RepoFullName;
}

export interface SpendTurn extends SpendSubject {
  metering: TurnMetering;
  endedAt: number;
}

export interface SpendCompute extends SpendSubject {
  awake: readonly AwakeWindow[];
}

/** Epoch milliseconds. `until` is the period's end, or now when the period has not ended yet. */
export interface SpendWindow {
  from: number;
  until: number;
}

export interface SpendLine {
  model: ModelSpend;
  computeSeconds: number;
  turns: number;
}

export const NO_SPEND_LINE: SpendLine = { model: NO_MODEL_SPEND, computeSeconds: 0, turns: 0 };

export interface SpendSummary {
  total: SpendLine;
  byHarness: { harness: HarnessId; line: SpendLine }[];
  byModel: { harness: HarnessId; model: string | null; line: SpendLine }[];
  byRepo: { repo: RepoFullName; line: SpendLine }[];
  /** Every UTC day the window touches, oldest first, including days with nothing in them. `day` is the day's UTC midnight in epoch milliseconds. */
  byDay: { day: number; line: SpendLine }[];
}

const DAY_MS = 86_400_000;

const utcDay = (at: number) => Math.floor(at / DAY_MS) * DAY_MS;

const addLine = (a: SpendLine, b: SpendLine): SpendLine => ({ model: addModelSpend(a.model, b.model), computeSeconds: a.computeSeconds + b.computeSeconds, turns: a.turns + b.turns });

const lineOfTurn = (turn: SpendTurn): SpendLine => ({ model: modelSpendOf([{ metering: turn.metering, ran: true }]), computeSeconds: 0, turns: 1 });


function breakdown<K>(lines: readonly { subject: SpendSubject; line: SpendLine }[], usdPerHour: number, keyOf: (s: SpendSubject) => K, idOf: (k: K) => string): { key: K; line: SpendLine }[] {
  const knownUsd = (line: SpendLine) => (line.model.usd ?? 0) + computeUsd(line.computeSeconds, usdPerHour);
  const groups = new Map<string, { key: K; line: SpendLine }>();
  for (const { subject, line } of lines) {
    const key = keyOf(subject);
    const id = idOf(key);
    const group = groups.get(id);
    groups.set(id, { key, line: group ? addLine(group.line, line) : line });
  }
  return [...groups.entries()].sort(([a, x], [b, y]) => knownUsd(y.line) - knownUsd(x.line) || y.line.turns - x.line.turns || a.localeCompare(b)).map(([, group]) => group);
}

function byDay(turns: readonly SpendTurn[], computes: readonly SpendCompute[], { from, until }: SpendWindow): { day: number; line: SpendLine }[] {
  const days = new Map<number, { line: SpendLine; awakeMs: number }>();
  for (let day = utcDay(from); day < until; day += DAY_MS) days.set(day, { line: NO_SPEND_LINE, awakeMs: 0 });
  for (const turn of turns) {
    const bucket = days.get(utcDay(turn.endedAt));
    if (bucket) bucket.line = addLine(bucket.line, lineOfTurn(turn));
  }
  for (const window of computes.flatMap((c) => c.awake)) {
    const end = Math.min(window.to ?? until, until);
    for (let start = Math.max(window.from, from); start < end; start = utcDay(start) + DAY_MS) {
      const bucket = days.get(utcDay(start));
      if (bucket) bucket.awakeMs += Math.min(end, utcDay(start) + DAY_MS) - start;
    }
  }
  return [...days].map(([day, { line, awakeMs }]) => ({ day, line: { ...line, computeSeconds: Math.round(awakeMs / 1000) } }));
}

export function summarizeSpend(turns: readonly SpendTurn[], computes: readonly SpendCompute[], window: SpendWindow, usdPerHour: number): SpendSummary {
  const awake = computes.map((c) => ({ subject: c, line: { ...NO_SPEND_LINE, computeSeconds: awakeSeconds(c.awake, window.until, window.from) } }));
  const lines = [...turns.map((t) => ({ subject: t, line: lineOfTurn(t) })), ...awake.filter(({ line }) => line.computeSeconds > 0)];
  return {
    total: lines.reduce((total, { line }) => addLine(total, line), NO_SPEND_LINE),
    byHarness: breakdown(lines, usdPerHour, (s) => s.harness, (h) => h).map(({ key, line }) => ({ harness: key, line })),
    byModel: breakdown(lines, usdPerHour, (s) => ({ harness: s.harness, model: s.model }), (k) => `${k.harness}\n${k.model ?? ""}`).map(({ key, line }) => ({ ...key, line })),
    byRepo: breakdown(lines, usdPerHour, (s) => s.repo, (r) => r).map(({ key, line }) => ({ repo: key, line })),
    byDay: byDay(turns, computes, window),
  };
}
