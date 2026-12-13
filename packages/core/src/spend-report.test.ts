import { describe, expect, test } from "bun:test";
import { RepoFullName } from "./ids";
import { type SpendCompute, type SpendTurn, type SpendWindow, summarizeSpend as summarizeIn } from "./spend-report";
import { SANDBOX_USD_PER_HOUR as RATE } from "./usage";

const web = RepoFullName.parse("acme/web");
const api = RepoFullName.parse("acme/api");
const tokens = { input: 100, output: 20, cacheRead: 0, cacheWrite: 0 };

const DAY = 86_400_000;
const day1 = Date.UTC(2026, 5, 10);
const PERIOD: SpendWindow = { from: day1, until: day1 + DAY };
const summarizeSpend = (turns: SpendTurn[], computes: SpendCompute[], rate: number) => summarizeIn(turns, computes, PERIOD, rate);
const at = (ms: number) => day1 + ms;

const priced = (usd: number, over: Partial<SpendTurn> = {}): SpendTurn => ({ harness: "claude", model: null, repo: web, metering: { kind: "cost", usd, tokens }, endedAt: at(1000), ...over });
const counted = (over: Partial<SpendTurn> = {}): SpendTurn => ({ harness: "codex", model: "gpt-6.2-sol", repo: api, metering: { kind: "tokens", tokens }, endedAt: at(1000), ...over });
const unmetered = (over: Partial<SpendTurn> = {}): SpendTurn => ({ harness: "cursor", model: null, repo: api, metering: { kind: "not_metered" }, endedAt: at(1000), ...over });
const awake = (seconds: number, over: Partial<SpendCompute> = {}): SpendCompute => ({ harness: "claude", model: null, repo: web, awake: [{ from: at(0), to: at(seconds * 1000) }], ...over });

describe("summarizeSpend", () => {
  test("the total adds every turn's model spend, tokens and turn count, and the awake time", () => {
    const { total } = summarizeSpend([priced(0.5), priced(0.25), counted(), unmetered()], [awake(600), awake(60, { harness: "codex", repo: api })], RATE);
    expect(total).toEqual({ model: { usd: 0.75, tokens: { input: 300, output: 60, cacheRead: 0, cacheWrite: 0 }, unpricedTokens: tokens, unmeteredTurns: 1 }, computeSeconds: 660, turns: 4 });
  });

  test("each breakdown splits the same lines by harness, by harness and model, and by repo", () => {
    const summary = summarizeSpend([priced(0.5), priced(0.25, { model: "claude-opus-5-5" }), counted(), unmetered()], [awake(600), awake(60, { harness: "codex", model: "gpt-6.2-sol", repo: api })], RATE);
    expect(summary.byHarness.map((g) => [g.harness, g.line.turns, g.line.computeSeconds])).toEqual([
      ["claude", 2, 600],
      ["codex", 1, 60],
      ["cursor", 1, 0],
    ]);
    expect(summary.byModel.map((g) => [g.harness, g.model, g.line.model.usd])).toEqual([
      ["claude", null, 0.5],
      ["claude", "claude-opus-5-5", 0.25],
      ["codex", "gpt-6.2-sol", null],
      ["cursor", null, null],
    ]);
    expect(summary.byRepo.map((g) => [g.repo, g.line.turns, g.line.model.unmeteredTurns])).toEqual([
      [web, 2, 0],
      [api, 2, 1],
    ]);
    for (const lines of [summary.byHarness, summary.byModel, summary.byRepo]) {
      expect(lines.reduce((n, g) => n + g.line.turns, 0), "a breakdown loses no turn").toBe(summary.total.turns);
      expect(lines.reduce((n, g) => n + g.line.computeSeconds, 0), "a breakdown loses no compute").toBe(summary.total.computeSeconds);
    }
  });

  test("a line with only compute ranks by its estimated price, and an idle sandbox adds no line", () => {
    const summary = summarizeSpend([priced(RATE / 2)], [awake(3600, { repo: api }), awake(0, { harness: "grok" })], RATE);
    expect(summary.byRepo.map((g) => g.repo)).toEqual([api, web]);
    expect(summary.byHarness.map((g) => g.harness)).toEqual(["claude"]);
  });

  test("the compute rate decides how a line with only compute ranks against a priced one", () => {
    const rank = (usdPerHour: number) => summarizeSpend([priced(0.1)], [awake(3600, { repo: api })], usdPerHour).byRepo.map((g) => g.repo);
    expect(rank(0.2), "an hour at $0.20 outranks $0.10 of model spend").toEqual([api, web]);
    expect(rank(0.05), "an hour at $0.05 does not").toEqual([web, api]);
  });

  test("nothing in the period is an empty summary with an unknown price, and one empty day", () => {
    const empty = { model: { usd: null, tokens: null, unpricedTokens: null, unmeteredTurns: 0 }, computeSeconds: 0, turns: 0 };
    expect(summarizeSpend([], [], RATE)).toEqual({ total: empty, byHarness: [], byModel: [], byRepo: [], byDay: [{ day: day1, line: empty }] });
  });

  test("compute counts only the awake time inside the period, and a window still open runs to the period's end", () => {
    const window = { from: day1 + 6 * 3_600_000, until: day1 + 8 * 3_600_000 };
    const summary = summarizeIn([], [awake(0, { awake: [{ from: day1, to: day1 + 7 * 3_600_000 }, { from: day1 + 7.5 * 3_600_000, to: null }] })], window, RATE);
    expect(summary.total.computeSeconds).toBe(3600 + 1800);
  });
});

describe("summarizeSpend by day", () => {
  const window: SpendWindow = { from: day1 + 12 * 3_600_000, until: day1 + 2 * DAY + 3_600_000 };

  test("every UTC day the period touches gets a line, empty days included, oldest first", () => {
    const { byDay } = summarizeIn([], [], window, RATE);
    expect(byDay.map((d) => new Date(d.day).toISOString())).toEqual(["2026-06-10T00:00:00.000Z", "2026-06-11T00:00:00.000Z", "2026-06-12T00:00:00.000Z"]);
    expect(byDay.every((d) => d.line.turns === 0 && d.line.model.usd === null && d.line.computeSeconds === 0)).toBe(true);
  });

  test("a turn counts on the UTC day it ended, and awake time splits at UTC midnight", () => {
    const evening = day1 + 23 * 3_600_000;
    const summary = summarizeIn(
      [priced(0.5, { endedAt: day1 + 20 * 3_600_000 }), priced(0.25, { endedAt: day1 + DAY + 1000 }), counted({ endedAt: day1 + DAY + 2000 })],
      [awake(0, { awake: [{ from: evening, to: evening + 2 * 3_600_000 }] }), awake(0, { repo: api, awake: [{ from: day1 + 2 * DAY, to: null }] })],
      window,
      RATE,
    );
    expect(summary.byDay.map((d) => [d.line.turns, d.line.model.usd, d.line.computeSeconds])).toEqual([
      [1, 0.5, 3600],
      [2, 0.25, 3600],
      [0, null, 3600],
    ]);
    expect(summary.byDay.reduce((n, d) => n + d.line.turns, 0), "the days lose no turn").toBe(summary.total.turns);
    expect(summary.byDay.reduce((n, d) => n + d.line.computeSeconds, 0), "the days lose no compute").toBe(summary.total.computeSeconds);
  });
});
