import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import { ActorId, RepoFullName, reportMoveId, TurnId } from "@factory/core";
import type { FeedEvent } from "@factory/db";
import * as actions from "../../jobs/actions";
import type { AnswerState } from "../../jobs/actions";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The answer action answers what each test sets; the action itself is covered by the server action tests.
let answer: AnswerState = { kind: "recorded" };
mock.module("../../jobs/actions", () => ({ ...actions, answerQuestion: async () => answer }));

const copied: string[] = [];
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void copied.push(text) }, configurable: true });

const { act, cleanup, render } = await import("@testing-library/react");
const { NextAction } = await import("./next-action");
const { MeProvider } = await import("@/components/me");
const { toastManager } = await import("@/components/ui/toast");

/**
 * The toasts the page asked for, one per id, as the toast manager keeps them: a second add with the same id updates
 * the first. Read from the manager, since what the viewport draws is coss's own component.
 */
type ToastAsk = { title: string; action: string; copy: () => void };
const asked = new Map<string, ToastAsk>();
(toastManager as unknown as { " subscribe": (listener: (event: { action: string; options: { id?: string; title?: string; actionProps?: { children?: string; onClick?: () => void } } }) => void) => void })[" subscribe"]((event) => {
  if (event.action !== "add") return;
  const { id = String(asked.size), title = "", actionProps } = event.options;
  asked.set(id, { title, action: actionProps?.children ?? "", copy: () => actionProps?.onClick?.() });
});
const { EMPTY_VIEW, foldFeed } = await import("../../live/timeline");

beforeEach(() => {
  answer = { kind: "recorded" };
  copied.length = 0;
  asked.clear();
});
afterEach(() => cleanup());
afterAll(() => GlobalRegistrator.unregister());

const ME = ActorId.parse("user:me");
const TURN = TurnId.parse("turn_a");
const JOB = "dashboard:unsent";
const TOAST = "This question was answered elsewhere. Your answer was not sent.";

let seq = 0;
const at = (event: FeedEvent["event"], stream: FeedEvent["stream"] = "attempt"): FeedEvent => {
  seq++;
  return { cursor: `100-${seq}`, at: new Date(1_700_000_000_000 + seq * 1000).toISOString(), stream, attempt: stream === "job" ? null : 1, turn: stream === "job" ? null : TURN, streamVersion: seq, source: "web", event };
};

/** A job whose agent asked a question, and the same job after someone answered it and its answer turn was queued. */
function views() {
  const claimed = at({ type: "job.claimed", payload: { key: "d-unsent", title: "Unsent", repo: RepoFullName.parse("acme/web"), harness: "claude", model: null, harness_from: null } }, "job");
  const requested = at({ type: "turn.requested", payload: { turn_id: TURN, n: 1, kind: "start", prompt: "Unsent", model: null } });
  const started = at({ type: "turn.started", payload: { turn_id: TURN, run_id: "trn-1", sandbox_id: "sbx-1" as never, deadline: new Date().toISOString() } });
  const asked = at({ type: "stage.reported", payload: { stage: "waiting", summary: "Asking.", question: { text: "Which file?", options: [] } } });
  const moved = at({ type: "job.stage_changed", payload: { from: "queued", to: "waiting", cause: "report", move_id: reportMoveId(TURN, asked.streamVersion), at: new Date().toISOString() } }, "job");
  const ended = at({ type: "turn.ended", payload: { turn_id: TURN, outcome: "done", last_seq: 4, cost_usd: null } });
  const waiting = foldFeed(EMPTY_VIEW, [claimed, requested, started, asked, moved, ended]);
  const resumed = foldFeed(waiting, [at({ type: "job.stage_changed", payload: { from: "waiting", to: "queued", cause: "resume", move_id: "resume:1", at: new Date().toISOString() } }, "job")]);
  return { waiting, resumed };
}

const { waiting, resumed } = views();

function Page({ view, panels = 1 }: { view: typeof waiting; panels?: number }) {
  return (
    <MeProvider me={{ actor: ME, role: "owner" }}>
      <>
        {Array.from({ length: panels }, (_, i) => (
          <section key={i} aria-label={`Panel ${i + 1}`}>
            <NextAction job={JOB} view={view} />
          </section>
        ))}
      </>
    </MeProvider>
  );
}

const typeAnswer = (box: HTMLTextAreaElement, text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const answerBoxes = () => [...document.querySelectorAll<HTMLTextAreaElement>("textarea[data-question-answer]")];
const submit = (box: HTMLTextAreaElement) =>
  act(async () => {
    box.closest("form")!.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
  });
const toasts = () => [...asked.values()].flatMap((toast) => [toast.title, toast.action]);
const settle = () => act(async () => {});

test("an answer typed here when the question is answered elsewhere gets one toast, whose action copies it", async () => {
  const page = render(<Page view={waiting} />);
  await typeAnswer(answerBoxes()[0]!, "Use README.md");
  page.rerender(<Page view={resumed} />);
  await settle();
  expect(toasts()).toEqual([TOAST, "Copy answer"]);
  await act(async () => [...asked.values()][0]!.copy());
  expect(copied).toEqual(["Use README.md"]);
});

test("an answer this tab recorded closes the question with no toast", async () => {
  const page = render(<Page view={waiting} />);
  await typeAnswer(answerBoxes()[0]!, "Use README.md");
  await submit(answerBoxes()[0]!);
  page.rerender(<Page view={resumed} />);
  await settle();
  expect(toasts()).toEqual([]);
});

test("a submit that failed keeps the text, and the question closing then gets the toast", async () => {
  answer = { kind: "error", message: "Could not reach the factory. Try again." };
  const page = render(<Page view={waiting} />);
  await typeAnswer(answerBoxes()[0]!, "Use README.md");
  await submit(answerBoxes()[0]!);
  expect(answerBoxes()[0]!.value, "the typed text stays after a failed submit").toBe("Use README.md");
  page.rerender(<Page view={resumed} />);
  await settle();
  expect(toasts()).toEqual([TOAST, "Copy answer"]);
});

test("a card that leaves while its question stays open says nothing, and two cards with text make one toast", async () => {
  const page = render(<Page view={waiting} panels={2} />);
  const [timeline, lead] = answerBoxes();
  await typeAnswer(timeline!, "Typed on the Timeline");
  await typeAnswer(lead!, "Typed on Files");
  page.rerender(<Page view={waiting} panels={1} />);
  await settle();
  expect(toasts(), "a tab switch is not the question closing").toEqual([]);
  page.rerender(<Page view={resumed} panels={1} />);
  await settle();
  expect(toasts(), "the card still shown reports once").toEqual([TOAST, "Copy answer"]);
});

test("two cards that both hold text when the question closes make one toast", async () => {
  const page = render(<Page view={waiting} panels={2} />);
  const [timeline, lead] = answerBoxes();
  await typeAnswer(timeline!, "Typed on the Timeline");
  await typeAnswer(lead!, "Typed on Files");
  page.rerender(<Page view={resumed} panels={2} />);
  await settle();
  expect(toasts()).toEqual([TOAST, "Copy answer"]);
});

test("leaving the page and coming back says and restores nothing", async () => {
  const first = render(<Page view={waiting} />);
  await typeAnswer(answerBoxes()[0]!, "Typed, then I left");
  first.unmount();
  const again = render(<Page view={waiting} />);
  expect(answerBoxes()[0]!.value).toBe("");
  again.rerender(<Page view={resumed} />);
  await settle();
  expect(toasts()).toEqual([]);
});
