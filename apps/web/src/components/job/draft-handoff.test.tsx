import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, test } from "bun:test";
import { ActorId, type CardQuestion, QuestionId, RepoFullName, TurnId } from "@factory/core";
import type { FeedEvent } from "@factory/db";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, render } = await import("@testing-library/react");
const { JobControls, QuestionCard } = await import("@/app/(dashboard)/jobs/[id]/controls");
const { MeProvider } = await import("@/components/me");
const { EMPTY_VIEW, foldFeed } = await import("../../live/timeline");

afterEach(() => cleanup());
afterAll(() => GlobalRegistrator.unregister());

const ME = ActorId.parse("user:me");
const TURN = TurnId.parse("turn_b");
const JOB = "dashboard:draft";
const QUESTION: CardQuestion = { id: QuestionId.parse("q:turn_a:7"), text: "Which file?", options: [] };

let seq = 0;
const at = (event: FeedEvent["event"], stream: FeedEvent["stream"] = "attempt"): FeedEvent => {
  seq++;
  return { cursor: `100-${seq}`, at: new Date(1_700_000_000_000 + seq * 1000).toISOString(), stream, attempt: stream === "job" ? null : 1, turn: stream === "job" ? null : TURN, streamVersion: seq, source: "web", event };
};

/** The job after another tab answered: its answer turn runs, so the message box takes the question card's place. */
const answeredElsewhere = foldFeed(EMPTY_VIEW, [
  at({ type: "job.claimed", payload: { key: "d-draft", title: "Draft", repo: RepoFullName.parse("acme/web"), harness: "claude", model: null, harness_from: null } }, "job"),
  at({ type: "turn.requested", payload: { turn_id: TURN, n: 1, kind: "start", prompt: "Draft", model: null } }),
  at({ type: "turn.started", payload: { turn_id: TURN, run_id: "trn-1", sandbox_id: "sbx-1" as never, deadline: new Date().toISOString() } }),
]);

function Desk({ waiting }: { waiting: boolean }) {
  return <MeProvider me={{ actor: ME, role: "owner" }}>{waiting ? <QuestionCard job={JOB} question={QUESTION} answered={undefined} /> : <JobControls job={JOB} view={answeredElsewhere} />}</MeProvider>;
}

const typeInto = (box: HTMLTextAreaElement, text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });

test("an answer typed here survives its question being answered in another tab, in the message box that replaces it", async () => {
  const view = render(<Desk waiting />);
  await typeInto(view.getByRole("textbox", { name: "Your answer" }) as HTMLTextAreaElement, "Draft answer typed in tab B");
  view.rerender(<Desk waiting={false} />);
  await act(async () => {});
  const message = view.getByRole("textbox", { name: /Steer the agent/ }) as HTMLTextAreaElement;
  expect(message.value).toBe("Draft answer typed in tab B");
  expect(view.getByText("The question was answered elsewhere. Your draft is kept here.")).toBeTruthy();
});
