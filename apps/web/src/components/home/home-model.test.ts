import { type BoardCard, JobId, NO_JOB_SPEND, RepoFullName, type Stage } from "@factory/core";
import { expect, test } from "bun:test";
import { dayPartAt, recentTasks, shortAge } from "./home-model";

const NOW = new Date("2026-12-13T12:00:00Z");

let next = 0;
function card(stage: Stage, { age = 60_000, source = "dashboard", title }: { age?: number; source?: string; title?: string } = {}): BoardCard {
  next += 1;
  const n = String(next).padStart(12, "0");
  return {
    id: JobId.parse(`${source}:00000000-0000-4000-8000-${n}`),
    key: `d-${n}`,
    title: title ?? `Job ${next}`,
    harness: "claude",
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
    live: null,
    attention: null,
    ci: null,
    evidence: null,
    acts: { stage, attempt: 1, stopRequested: false, prState: null, decision: null, merging: null, watch: null, retryOpen: false, dismissible: null, turns: 1, live: false, pushing: false, question: false, driver: null, commandOpen: false, commandsUnpushed: 0, sandbox: "none" },
  };
}

test("recentTasks offers the newest distinct dashboard titles, at most four", () => {
  const cards = [
    card("merged", { age: 50, title: "Fix login" }),
    card("failed", { age: 40, title: "Fix login" }),
    card("queued", { age: 10, title: "From Linear", source: "linear" }),
    card("waiting", { age: 30, title: "Add health route" }),
    card("merged", { age: 20, title: "Bump deps" }),
    card("merged", { age: 60, title: "Oldest" }),
    card("merged", { age: 70, title: "Older still" }),
  ];
  expect(recentTasks(cards)).toEqual(["Bump deps", "Add health route", "Fix login", "Oldest"]);
});

test("dayPartAt splits the day at 5, 12 and 18", () => {
  expect([4, 5, 11, 12, 17, 18, 23].map(dayPartAt)).toEqual(["evening", "morning", "morning", "afternoon", "afternoon", "evening", "evening"]);
});

test("shortAge keeps one unit", () => {
  expect([shortAge(-5), shortAge(59_000), shortAge(61_000), shortAge(3 * 3_600_000 + 59 * 60_000), shortAge(50 * 3_600_000)]).toEqual(["0s", "59s", "1m", "3h", "2d"]);
});
