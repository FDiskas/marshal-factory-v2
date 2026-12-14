import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, test } from "bun:test";
import { ActorId, type CardQuestion, QuestionId, RepoFullName, TurnId } from "@factory/core";
import type { FeedEvent } from "@factory/db";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, render } = await import("@testing-library/react");
const { JobControls, QuestionCard } = await import("@/app/(dashboard)/jobs/[id]/controls");
const { MeProvider } = await import("@/components/me");
const { useAnswerHandoff } = await import("./next-action");
const { EMPTY_VIEW, foldFeed } = await import("../../live/timeline");

afterEach(() => cleanup());
afterAll(() => GlobalRegistrator.unregister());

const ME = ActorId.parse("user:me");
const TURN = TurnId.parse("turn_b");
const JOB = "dashboard:draft";
const QUESTION: CardQuestion = { id: QuestionId.parse("q:turn_a:7"), text: "Which file?", options: [] };
const NOTE = "The question was answered elsewhere. Your draft is kept here.";

let seq = 0;
const at = (event: FeedEvent["event"], stream: FeedEvent["stream"] = "attempt"): FeedEvent => {
  seq++;
  return { cursor: `100-${seq}`, at: new Date(1_700_000_000_000 + seq * 1000).toISOString(), stream, attempt: stream === "job" ? null : 1, turn: stream === "job" ? null : TURN, streamVersion: seq, source: "web", event };
};

/** The job with its answer turn running, so the message box stands where the question card stood. */
const running = foldFeed(EMPTY_VIEW, [
  at({ type: "job.claimed", payload: { key: "d-draft", title: "Draft", repo: RepoFullName.parse("acme/web"), harness: "claude", model: null, harness_from: null } }, "job"),
  at({ type: "turn.requested", payload: { turn_id: TURN, n: 1, kind: "start", prompt: "Draft", model: null } }),
  at({ type: "turn.started", payload: { turn_id: TURN, run_id: "trn-1", sandbox_id: "sbx-1" as never, deadline: new Date().toISOString() } }),
]);

/** NextAction's composition: the question card while the question is open, else the message box, joined by the hand-off. */
function Desk({ question }: { question: CardQuestion | null }) {
  const handoff = useAnswerHandoff(question?.id ?? null, question !== null);
  return (
    <MeProvider me={{ actor: ME, role: "owner" }}>
      {question ? <QuestionCard key={question.id} job={JOB} question={question} answered={undefined} onDraft={handoff.onDraft} /> : <JobControls key={handoff.carried?.question} job={JOB} view={running} carried={handoff.carried?.text ?? null} />}
    </MeProvider>
  );
}

const typeInto = (box: HTMLTextAreaElement, text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const answerBox = (view: ReturnType<typeof render>) => view.getByRole("textbox", { name: "Your answer" }) as HTMLTextAreaElement;
const messageBox = (view: ReturnType<typeof render>) => view.getByRole("textbox", { name: /Steer the agent/ }) as HTMLTextAreaElement;

test("an answer typed here moves into the message box when its question is answered in another tab", async () => {
  const view = render(<Desk question={QUESTION} />);
  await typeInto(answerBox(view), "Draft answer typed in tab B");
  view.rerender(<Desk question={null} />);
  expect(messageBox(view).value).toBe("Draft answer typed in tab B");
  expect(view.getByText(NOTE)).toBeTruthy();
});

test("an answer this tab sent never comes back as a draft", async () => {
  const view = render(<Desk question={QUESTION} />);
  await typeInto(answerBox(view), "My own answer");
  await act(async () => {
    (answerBox(view).closest("form") as HTMLFormElement).dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
  });
  view.rerender(<Desk question={null} />);
  expect(messageBox(view).value).toBe("");
  expect(view.queryByText(NOTE)).toBeNull();
});

test("an unsent steer never fills a question that opens later", async () => {
  const view = render(<Desk question={null} />);
  await typeInto(messageBox(view), "A steer I did not send");
  view.rerender(<Desk question={QUESTION} />);
  expect(answerBox(view).value).toBe("");
});

test("leaving the page and coming back restores nothing", async () => {
  const first = render(<Desk question={QUESTION} />);
  await typeInto(answerBox(first), "Typed, then I left");
  first.unmount();
  const again = render(<Desk question={QUESTION} />);
  expect(answerBox(again).value).toBe("");
  again.rerender(<Desk question={null} />);
  expect(messageBox(again).value).toBe("");
  expect(again.queryByText(NOTE)).toBeNull();
});
