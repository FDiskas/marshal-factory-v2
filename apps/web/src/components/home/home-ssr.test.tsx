import { type BoardCard, JobId, NO_JOB_SPEND, NO_MODEL_SPEND, QuestionId, RepoFullName, type SpendLine, type Stage } from "@factory/core";
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { NewJobForm } from "@/app/(dashboard)/new-job-form";
import { ComputeRateProvider } from "@/components/compute-rate";
import { BoardProvider } from "../../live/board-provider";
import { HomeLists } from "./home-lists";
import { daySpendOf, HomeStats } from "./home-stats";

const READ_AT = new Date("2026-12-13T12:00:00Z").getTime();
const QUESTION = "Which base branch should the PR target, main or the release branch?";

function card(n: number, stage: Stage, extra: Partial<BoardCard> = {}): BoardCard {
  return {
    id: JobId.parse(`dashboard:00000000-0000-4000-8000-00000000000${n}`),
    key: `d-job${n}`,
    title: `Job ${n}`,
    harness: "claude",
    model: null,
    repo: RepoFullName.parse("acme/web"),
    stage,
    stageAt: new Date(READ_AT - 5 * 60_000),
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
    ...extra,
  };
}

const PRICED: SpendLine = { turns: 3, model: { ...NO_MODEL_SPEND, usd: 1.5 }, computeSeconds: 0 };
const TOKENS = { input: 1200, output: 300, cacheRead: 0, cacheWrite: 0 };

const render = (cards: BoardCard[], spend: SpendLine = PRICED) =>
  renderToString(
    <ComputeRateProvider usdPerHour={0.158}>
      <BoardProvider initial={cards} readAt={READ_AT}>
        <HomeStats spend={spend} />
        <NewJobForm submissionId="00000000-0000-4000-8000-000000000000" repos={[{ fullName: "acme/web", preset: { harness: "claude", model: null } }]} connected={{ claude: "api_key" }} preset={{ harness: "claude", model: null }} />
        <HomeLists />
      </BoardProvider>
    </ComputeRateProvider>,
  );

test("the composer keeps the names the verify checks drive", () => {
  const html = render([]);
  for (const [id, name] of [["task", "Task"], ["repo", "Repository"], ["harness", "Harness"], ["model", "Model"]]) expect(html).toMatch(new RegExp(`<label for="${id}"[^>]*>${name}</label>`));
  expect(html).toContain('aria-label="Start job"');
  expect(html, "a select keeps its id, so `select#repo` still finds it").toContain('id="repo"');
});

test("a waiting job shows under Needs you as a short chip and its age, never the question's sentence", () => {
  const asking = card(1, "waiting", { title: "Add a health route", attention: { kind: "question", id: QuestionId.parse("q:turn1:1"), text: QUESTION, options: [] } });
  const working = card(2, "implementing", { title: "Bump deps", live: { kind: "start", state: "running", since: new Date(READ_AT) } });
  const html = render([asking, working]);
  expect(html).toContain("Add a health route");
  expect(html).toContain(">Question<");
  expect(html).toContain(">5m<");
  expect(html).not.toContain(QUESTION);
  expect(html, "Needs you is accented while something waits").toContain('data-tone="accent"');
  expect(html, "the running job sits under Running with its stage").toContain("Implementing");
  expect(html, "the recent tasks offer both dashboard titles").toContain('aria-label="Recent tasks"');
});

test("an empty board says nothing needs the owner and nothing runs", () => {
  const html = render([]);
  expect(html).toContain("Nothing needs you.");
  expect(html).toContain("Nothing running.");
  expect(html).not.toContain('data-tone="accent"');
  expect(html).not.toContain("Recent tasks");
});

test("a day's spend marks a price that leaves turns out with a + and names what it left out", () => {
  expect(daySpendOf(PRICED)).toEqual({ value: "$1.50", caveats: [] });
  expect(daySpendOf({ ...PRICED, model: { ...PRICED.model, tokens: TOKENS, unpricedTokens: TOKENS, unmeteredTurns: 2 } })).toEqual({ value: "$1.50+", caveats: ["1.5k tokens with no price", "2 turns not metered"] });
  expect(daySpendOf({ turns: 0, model: NO_MODEL_SPEND, computeSeconds: 0 }).value, "no turn ended").toBe("$0.00");
  expect(daySpendOf({ turns: 2, model: { ...NO_MODEL_SPEND, tokens: TOKENS, unpricedTokens: TOKENS }, computeSeconds: 0 }).value).toBe("No price");
  expect(daySpendOf({ turns: 1, model: { ...NO_MODEL_SPEND, unmeteredTurns: 1 }, computeSeconds: 0 }).value).toBe("Not metered");
});

test("the Spend stat shows the partial price and its caveat on the page", () => {
  const html = render([], { ...PRICED, model: { ...PRICED.model, unmeteredTurns: 1 } });
  expect(html).toContain('aria-label="Factory at a glance"');
  expect(html).toContain(">$1.50+<");
  expect(html).toContain("+ 1 turn not metered");
});
