import { type BoardCard, JobId, NO_JOB_SPEND, RepoFullName, type Stage } from "@factory/core";
import { describe, expect, test } from "bun:test";
import { AWAY_MS, baselineFor, digestOf, isNews, sinceCaption, type Visit, visitOf } from "./away";
import { digestRows } from "./away-digest";

const NOW = new Date("2026-12-14T15:00:00Z").getTime();
const HOUR = 3_600_000;

function card(n: number, stage: Stage, stageAt: number, extra: Partial<BoardCard> = {}): BoardCard {
  return {
    id: JobId.parse(`dashboard:00000000-0000-4000-8000-00000000000${n}`),
    key: `d-job${n}`,
    title: `Job ${n}`,
    harness: "claude",
    model: null,
    repo: RepoFullName.parse("acme/web"),
    stage,
    stageAt: new Date(stageAt),
    stageCause: null,
    stageEventId: null,
    dismissedItem: null,
    driver: null,
    attempt: 1,
    spend: NO_JOB_SPEND,
    pr: null,
    live: null,
    attention: null,
    ci: null,
    evidence: null,
    acts: { stage, attempt: 1, stopRequested: false, prState: null, decision: null, merging: null, watch: null, retryOpen: false, dismissible: null, turns: 1, live: false, pushing: false, question: false, driver: null, commandOpen: false, commandsUnpushed: 0, sandbox: "none" },
    ...extra,
  };
}

const priced = (usd: number) => ({ ...NO_JOB_SPEND, model: { ...NO_JOB_SPEND.model, usd } });
const pr = { number: 7, url: "https://github.com/acme/web/pull/7" };

describe("baselineFor", () => {
  const visit = (at: number): Visit => ({ at, needsYou: 0, openPrs: 0, jobs: {} });

  test("a first visit compares against the board as it is, so nothing reads as news", () => {
    expect(baselineFor(null, visit(NOW))).toEqual({ baseline: visit(NOW), left: visit(NOW) });
  });

  test("coming back within the away window keeps the visit's baseline, so a reload does not wipe the digest", () => {
    const stored = { baseline: visit(NOW - 5 * HOUR), left: visit(NOW - AWAY_MS + 1) };
    expect(baselineFor(stored, visit(NOW)).baseline).toEqual(visit(NOW - 5 * HOUR));
  });

  test("coming back after the away window compares against the board as it was when the owner left", () => {
    const stored = { baseline: visit(NOW - 5 * HOUR), left: visit(NOW - AWAY_MS) };
    expect(baselineFor(stored, visit(NOW))).toEqual({ baseline: visit(NOW - AWAY_MS), left: visit(NOW) });
  });
});

describe("digestOf", () => {
  const baselineCards = [card(1, "merged", NOW - 10 * HOUR), card(2, "waiting", NOW - 5 * HOUR, { pr }), card(3, "implementing", NOW - 5 * HOUR, { spend: priced(1) })];
  const baseline = visitOf(baselineCards, 1, NOW - 3 * HOUR);
  const cards = [
    card(1, "merged", NOW - 10 * HOUR),
    card(2, "merged", NOW - HOUR, { pr }),
    card(3, "waiting", NOW - 2 * HOUR, { pr, spend: priced(1.5) }),
    card(4, "failed", NOW - 30 * 60_000, { spend: priced(0.25) }),
  ];

  test("counts the moves after the baseline, the PRs opened since and the spend added, beside the board's totals", () => {
    const digest = digestOf(baseline, cards, 3, NOW);
    expect(digest.merged).toMatchObject({ now: 2, since: 1 });
    expect(digest.failed).toMatchObject({ now: 1, since: 1 });
    expect(digest.prs).toEqual({ then: 1, open: 1, opened: 1 });
    expect(digest.needsYou).toEqual({ then: 1, now: 3 });
    expect(digest.usd?.now).toBeCloseTo(1.75);
    expect(digest.usd?.added).toBeCloseTo(0.75);
  });

  test("the merged line starts at the baseline's count and ends at the board's", () => {
    const { series } = digestOf(baseline, cards, 3, NOW).merged;
    expect([series[0], series.at(-1)]).toEqual([1, 2]);
  });

  test("the open PR line starts at the baseline's open count, even when PRs opened since have already merged", () => {
    const before = [card(1, "waiting", NOW - 5 * HOUR, { pr }), card(2, "implementing", NOW - 5 * HOUR), card(3, "implementing", NOW - 5 * HOUR)];
    const after = [card(1, "waiting", NOW - 5 * HOUR, { pr }), card(2, "merged", NOW - HOUR, { pr }), card(3, "merged", NOW - HOUR, { pr })];
    const digest = digestOf(visitOf(before, 0, NOW - 3 * HOUR), after, 0, NOW);
    expect(digest.prs).toEqual({ then: 1, open: 1, opened: 2 });
    expect(digestRows(digest).find((row) => row.id === "prs")?.series).toEqual([1, 1]);
  });

  test("leaves spend out while no card carries a price", () => {
    expect(digestOf(baseline, [card(1, "merged", NOW - HOUR)], 1, NOW).usd).toBeNull();
  });

  test("spend alone is not news; a merge is", () => {
    const quiet = visitOf(baselineCards, 1, NOW);
    expect(isNews(digestOf(quiet, baselineCards.map((c) => ({ ...c, spend: priced(9) })), 1, NOW))).toBe(false);
    expect(isNews(digestOf(baseline, cards, 1, NOW))).toBe(true);
  });

  test("the rows hold only what moved, each linking where the owner acts on it", () => {
    const rows = digestRows(digestOf(baseline, cards, 1, NOW));
    expect(rows.map((row) => [row.id, row.href, row.deltaText])).toEqual([
      ["merged", "/jobs?stage=merged", "+1"],
      ["failed", "/jobs?stage=failed", "+1"],
      ["prs", "/jobs", "+1"],
      ["spend", "/spend", "+$0.75"],
    ]);
  });
});

test("sinceCaption names the time within a day and the weekday before that", () => {
  expect(sinceCaption(NOW - 3 * HOUR, NOW)).toMatch(/^Since \d{1,2}:\d{2}\s?[AP]M, 3 hours ago$/);
  expect(sinceCaption(NOW - 72 * HOUR, NOW)).toMatch(/^Since \w+day, 3 days ago$/);
});
