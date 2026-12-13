import { type Attention, type BoardCard, JobId, NO_JOB_SPEND, QuestionId, RepoFullName, type Stage } from "@factory/core";
import { describe, expect, test } from "bun:test";
import { homeOf, MERGED_WINDOW_MS, recentTasks, shortAge } from "./home-model";

const NOW = new Date("2026-12-13T12:00:00Z");

let next = 0;
function card(stage: Stage, { age = 60_000, attention = null, live = false, source = "dashboard", title }: { age?: number; attention?: Attention | null; live?: boolean; source?: string; title?: string } = {}): BoardCard {
  next += 1;
  const n = String(next).padStart(12, "0");
  return {
    id: JobId.parse(`${source}:00000000-0000-4000-8000-${n}`),
    key: `d-${n}`,
    title: title ?? `Job ${next}`,
    harness: "claude",
    model: null,
    repo: RepoFullName.parse("acme/web"),
    stage,
    stageAt: new Date(NOW.getTime() - age),
    stageCause: null,
    stageEventId: `move:${n}`,
    dismissedItem: null,
    driver: null,
    attempt: 1,
    spend: NO_JOB_SPEND,
    pr: null,
    live: live ? { kind: "start", state: "running", since: NOW } : null,
    attention,
    ci: null,
    evidence: null,
    acts: { stage, attempt: 1, stopRequested: false, prState: null, decision: null, merging: null, watch: null, retryOpen: false, dismissible: null, turns: 1, live, pushing: false, question: false, driver: null, commandOpen: false, commandsUnpushed: 0, sandbox: "none" },
  };
}

const question: Attention = { kind: "question", id: QuestionId.parse("q:turn1:1"), text: "Which base branch?", options: [] };

describe("homeOf", () => {
  test("a job that needs the owner is listed once, under Needs you, even while its stage is active", () => {
    const asking = card("implementing", { attention: question });
    const working = card("verifying", { live: true });
    const view = homeOf([asking, working], NOW);
    expect(view.needsYou.map((item) => [item.card.id, item.kind])).toEqual([[asking.id, "question"]]);
    expect(view.running.map((c) => c.id)).toEqual([working.id]);
    expect(view.live).toBe(1);
  });

  test("running holds only active stages, newest stage change first", () => {
    const old = card("queued", { age: 3_600_000 });
    const fresh = card("pr", { age: 1_000 });
    const view = homeOf([old, card("merged"), card("waiting"), fresh], NOW);
    expect(view.running.map((c) => c.id)).toEqual([fresh.id, old.id]);
  });

  test("merged this week counts merges inside seven days and none older", () => {
    const view = homeOf([card("merged", { age: MERGED_WINDOW_MS }), card("merged", { age: MERGED_WINDOW_MS + 1 }), card("merged", { age: 5_000 })], NOW);
    expect(view.mergedThisWeek).toBe(2);
  });
});

test("recentTasks offers the newest distinct dashboard titles, at most three", () => {
  const cards = [
    card("merged", { age: 50, title: "Fix login" }),
    card("failed", { age: 40, title: "Fix login" }),
    card("queued", { age: 10, title: "From Linear", source: "linear" }),
    card("waiting", { age: 30, title: "Add health route" }),
    card("merged", { age: 20, title: "Bump deps" }),
    card("merged", { age: 60, title: "Oldest" }),
  ];
  expect(recentTasks(cards)).toEqual(["Bump deps", "Add health route", "Fix login"]);
});

test("shortAge keeps one unit", () => {
  expect([shortAge(-5), shortAge(59_000), shortAge(61_000), shortAge(3 * 3_600_000 + 59 * 60_000), shortAge(50 * 3_600_000)]).toEqual(["0s", "59s", "1m", "3h", "2d"]);
});
