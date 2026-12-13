import { type BoardCard, JobId, NO_JOB_SPEND, QuestionId, RepoFullName, type Stage } from "@factory/core";
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { NewJobForm } from "@/app/(dashboard)/new-job-form";
import { BoardProvider } from "../../live/board-provider";
import { NeedsYouLink } from "./needs-you-link";

const READ_AT = new Date("2026-12-13T12:00:00Z").getTime();
const QUESTION = "Which base branch should the PR target, main or the release branch?";

function card(n: number, stage: Stage, extra: Partial<BoardCard> = {}): BoardCard {
  return {
    id: JobId.parse(`dashboard:00000000-0000-4000-8000-00000000000${n}`),
    key: `d-job${n}`,
    title: `Job ${n}`,
    harness: "claude",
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

const render = (cards: BoardCard[]) =>
  renderToString(
    <BoardProvider initial={cards} readAt={READ_AT}>
      <NeedsYouLink />
      <NewJobForm submissionId="00000000-0000-4000-8000-000000000000" login="octocat" repos={[{ fullName: "acme/web", preset: { harness: "claude", model: null } }, { fullName: "acme/api", preset: { harness: "claude", model: null } }]} connected={{ claude: "api_key" }} preset={{ harness: "claude", model: null }} />
    </BoardProvider>,
  );

test("the composer keeps the names the verify checks drive", () => {
  const html = render([]);
  expect(html).toMatch(/<label for="task"[^>]*>Task<\/label>/);
  expect(html).toMatch(/role="radiogroup"[^>]*aria-label="Harness"/);
  expect(html, "the repository group is named by its visible label").toMatch(/<span id="repo-label"[^>]*>Repository<\/span>/);
  expect(html).toMatch(/aria-labelledby="repo-label"/);
  expect(html).toContain('aria-label="Model"');
  expect(html).toContain('aria-label="Start job"');
});

test("only a connected harness can be picked, and two repositories leave the choice to the owner", () => {
  const html = render([]);
  const radio = (name: string) => html.match(new RegExp(`<span[^>]*role="radio"[^>]*>${name}</span>`))?.[0] ?? "";
  expect(radio("Claude Code")).toContain('aria-checked="true"');
  expect(radio("Codex")).toContain('aria-disabled="true"');
  expect(html.match(/role="radio"[^>]*aria-checked="true"/g)?.length, "no repository is preselected").toBe(1);
});

test("the greeting names the owner and says Hello until the browser knows its clock", () => {
  expect(render([])).toMatch(/Hello(<!-- -->)?, (<!-- -->)?octocat/);
});

test("Recent tasks offers up to four dashboard titles as pills, and is absent on an empty board", () => {
  const cards = [1, 2, 3, 4, 5].map((n) => card(n, "merged", { title: `Task ${n}`, stageAt: new Date(READ_AT - n * 60_000) }));
  const html = render(cards);
  expect(html).toContain('aria-label="Recent tasks"');
  for (const n of [1, 2, 3, 4]) expect(html).toContain(`>Task ${n}<`);
  expect(html, "the fifth newest stays out").not.toContain(">Task 5<");
  expect(render([])).not.toContain("Recent tasks");
});

test("Home points at the Inbox in blue only while something needs a person", () => {
  const asking = card(1, "waiting", { attention: { kind: "question", id: QuestionId.parse("q:turn1:1"), text: QUESTION, options: [] } });
  const link = (html: string) => html.match(/<a data-needs-you[^>]*>.*?<\/a>/)?.[0] ?? "";
  const waiting = render([asking]);
  expect(link(waiting)).toContain('data-needs-you="1"');
  expect(link(waiting)).toContain("1 needs you");
  expect(link(waiting)).toContain("bg-primary/8");
  expect(waiting, "the question's sentence stays in the Inbox").not.toContain(QUESTION);
  const clear = render([card(2, "implementing")]);
  expect(link(clear)).toContain('data-needs-you="0"');
  expect(link(clear)).toContain("Inbox clear");
  expect(link(clear)).not.toContain("bg-primary/8");
});
