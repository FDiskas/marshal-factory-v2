import type { BoardCard } from "@factory/core";
import { z } from "zod";

/** What the board looked like at one moment, kept in localStorage so the next visit can say what moved. */
export const Visit = z.object({
  at: z.number(),
  needsYou: z.number(),
  openPrs: z.number(),
  jobs: z.record(z.string(), z.object({ pr: z.boolean(), usd: z.number() })),
});
export type Visit = z.infer<typeof Visit>;

/** `left` is the board when a tab last went out of sight; `baseline` is the board the current visit compares against. */
export const Visits = z.object({ baseline: Visit, left: Visit });
export type Visits = z.infer<typeof Visits>;

export const VISITS_KEY = "factory:visits";

/** A gap this long out of sight counts as being away, so a reload or a tab switch does not wipe the digest. */
export const AWAY_MS = 30 * 60_000;

const FINISHED = new Set<BoardCard["stage"]>(["merged", "failed"]);

const openPrsOf = (cards: readonly BoardCard[]) => cards.filter((card) => card.pr !== null && !FINISHED.has(card.stage)).length;

export function visitOf(cards: readonly BoardCard[], needsYou: number, at: number): Visit {
  return { at, needsYou, openPrs: openPrsOf(cards), jobs: Object.fromEntries(cards.map((card) => [card.id, { pr: card.pr !== null, usd: card.spend.model.usd ?? 0 }])) };
}

/** The baseline a visit opening at `now` compares against. With nothing stored there is no last visit, so the board itself is the baseline. */
export function baselineFor(stored: Visits | null, now: Visit): Visits {
  if (stored === null) return { baseline: now, left: now };
  const away = now.at - stored.left.at >= AWAY_MS;
  return { baseline: away ? stored.left : stored.baseline, left: now };
}

export interface Digest {
  since: number;
  at: number;
  merged: { now: number; since: number; series: number[] };
  failed: { now: number; since: number; series: number[] };
  /** `then` is the open count at the baseline; `opened` counts PRs gained since, some of which may have closed or merged by now. */
  prs: { then: number; open: number; opened: number };
  needsYou: { then: number; now: number };
  /** Model spend added since the baseline; null while no card on the board carries a price. */
  usd: { now: number; added: number } | null;
}

const SERIES_POINTS = 8;

/** Cards in `stage` over the away window, by when each reached it, so the line rises where the work landed. */
function stageSeries(cards: readonly BoardCard[], since: number, at: number): number[] {
  const times = cards.map((card) => card.stageAt.getTime());
  return Array.from({ length: SERIES_POINTS }, (_, i) => {
    const t = since + ((at - since) * i) / (SERIES_POINTS - 1);
    return times.filter((time) => time <= t).length;
  });
}

export function digestOf(baseline: Visit, cards: readonly BoardCard[], needsYou: number, at: number): Digest {
  const inStage = (stage: BoardCard["stage"]) => cards.filter((card) => card.stage === stage);
  const movedSince = (list: readonly BoardCard[]) => list.filter((card) => card.stageAt.getTime() > baseline.at).length;
  const merged = inStage("merged");
  const failed = inStage("failed");
  const priced = cards.some((card) => card.spend.model.usd !== null);
  return {
    since: baseline.at,
    at,
    merged: { now: merged.length, since: movedSince(merged), series: stageSeries(merged, baseline.at, at) },
    failed: { now: failed.length, since: movedSince(failed), series: stageSeries(failed, baseline.at, at) },
    prs: {
      then: baseline.openPrs,
      open: openPrsOf(cards),
      opened: cards.filter((card) => card.pr !== null && !baseline.jobs[card.id]?.pr).length,
    },
    needsYou: { then: baseline.needsYou, now: needsYou },
    usd: priced
      ? {
          now: cards.reduce((sum, card) => sum + (card.spend.model.usd ?? 0), 0),
          added: cards.reduce((sum, card) => sum + Math.max(0, (card.spend.model.usd ?? 0) - (baseline.jobs[card.id]?.usd ?? 0)), 0),
        }
      : null,
  };
}

/** Spend alone moves whenever a turn runs, so it never makes the digest news on its own. */
export const isNews = (digest: Digest): boolean => digest.merged.since + digest.failed.since + digest.prs.opened > 0 || digest.needsYou.now !== digest.needsYou.then;

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

/** "Since 2:14 PM, 3 hours ago" within a day, "Since Tuesday, 2 days ago" before that. */
export function sinceCaption(since: number, now: number, locale = "en-US"): string {
  const then = new Date(since);
  const when = now - since < DAY ? then.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }) : then.toLocaleDateString(locale, { weekday: "long" });
  const minutes = Math.max(0, Math.round((now - since) / MINUTE));
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const ago = minutes < 60 ? relative.format(-minutes, "minute") : minutes < 48 * 60 ? relative.format(-Math.round(minutes / 60), "hour") : relative.format(-Math.round(minutes / 1440), "day");
  return `Since ${when}, ${ago}`;
}
