import { describe, expect, test } from "bun:test";
import { RepoFullName } from "./ids";
import { type SpendCompute, type SpendTurn, summarizeSpend } from "./spend-report";
import { SANDBOX_USD_PER_HOUR as RATE } from "./usage";

const web = RepoFullName.parse("acme/web");
const api = RepoFullName.parse("acme/api");
const tokens = { input: 100, output: 20, cacheRead: 0, cacheWrite: 0 };

const priced = (usd: number, over: Partial<SpendTurn> = {}): SpendTurn => ({ harness: "claude", model: null, repo: web, metering: { kind: "cost", usd, tokens }, ...over });
const counted = (over: Partial<SpendTurn> = {}): SpendTurn => ({ harness: "codex", model: "gpt-6.2-sol", repo: api, metering: { kind: "tokens", tokens }, ...over });
const unmetered = (over: Partial<SpendTurn> = {}): SpendTurn => ({ harness: "cursor", model: null, repo: api, metering: { kind: "not_metered" }, ...over });
const awake = (secondsInPeriod: number, over: Partial<SpendCompute> = {}): SpendCompute => ({ harness: "claude", model: null, repo: web, secondsInPeriod, ...over });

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

  test("nothing in the period is an empty summary with an unknown price", () => {
    expect(summarizeSpend([], [], RATE)).toEqual({ total: { model: { usd: null, tokens: null, unpricedTokens: null, unmeteredTurns: 0 }, computeSeconds: 0, turns: 0 }, byHarness: [], byModel: [], byRepo: [] });
  });
});
