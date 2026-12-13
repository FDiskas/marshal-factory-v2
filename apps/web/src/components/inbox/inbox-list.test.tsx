import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { ActorId, type BoardCard, JobId, NO_JOB_SPEND, QuestionId, RepoFullName } from "@factory/core";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// The board feed never opens in a test; a silent source keeps the initial cards.
class SilentEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  readyState = 0;
  close() {}
}
(globalThis as { EventSource?: unknown }).EventSource = SilentEventSource;
const { act, cleanup, fireEvent, render, waitFor, within } = await import("@testing-library/react");
const { BoardProvider } = await import("../../live/board-provider");
const { MeProvider } = await import("@/components/me");
const { ActorNamesProvider } = await import("@/components/activity/actor-names");
const { InboxList } = await import("./inbox-list");
const { MotionGlobalConfig } = await import("motion/react");
MotionGlobalConfig.skipAnimations = true;

afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

const READ_AT = Date.now();
const acts: BoardCard["acts"] = { stage: "waiting", attempt: 1, stopRequested: false, prState: null, decision: null, merging: null, watch: null, retryOpen: false, dismissible: null, turns: 1, live: false, pushing: false, question: true, driver: null, commandOpen: false, commandsUnpushed: 0, sandbox: "none" };
const base = (n: number, over: Partial<BoardCard>): BoardCard => ({
  id: JobId.parse(`dashboard:00000000-0000-4000-8000-00000000000${n}`),
  key: `d-job${n}`,
  title: `Job ${n}`,
  harness: "claude",
  repo: RepoFullName.parse("acme/web"),
  stage: "waiting",
  stageAt: new Date(READ_AT - n * 60_000),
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
  acts,
  ...over,
});
const failed = base(1, { title: "Failed job", stage: "failed", stageCause: "stop", stageEventId: "stop:job1#1", acts: { ...acts, stage: "failed", question: false } });
const asking = base(2, { title: "Asking job", attention: { kind: "question", id: QuestionId.parse("q:t-1:1"), text: "Which branch?", options: [] } });

const mount = (cards: BoardCard[]) =>
  render(
    <BoardProvider initial={cards} readAt={READ_AT}>
      <MeProvider me={{ actor: ActorId.parse("user:me"), role: "owner" }}>
        <ActorNamesProvider names={{}}>
          <InboxList />
        </ActorNamesProvider>
      </MeProvider>
    </BoardProvider>,
  );
const press = (key: string) =>
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
const screen = () => within(document.body);
const row = (title: string) => screen().getByRole("link", { name: title }).closest("li") as HTMLElement;

describe("the inbox list", () => {
  test("groups items under counted section headers, questions before failures, with a terse reason and no actions until a row expands", () => {
    mount([failed, asking]);
    expect(screen().getAllByRole("heading").map((h) => h.textContent)).toEqual(["Questions1", "Failed1"]);
    expect(row("Failed job").textContent).toContain("Stopped");
    expect(row("Failed job").textContent).not.toContain("Stopped.");
    expect(screen().queryByRole("region", { name: "Question" })).toBeNull();
    expect(screen().queryByRole("form", { name: "Retry job" })).toBeNull();
  });

  test("J moves the cursor, Enter expands the active row, Escape collapses it", async () => {
    mount([failed, asking]);
    await press("j");
    expect(row("Asking job").getAttribute("aria-current")).toBe("true");
    await press("Enter");
    expect(within(row("Asking job")).getByRole("region", { name: "Question" }).textContent).toContain("Which branch?");
    await press("j");
    expect(row("Failed job").getAttribute("aria-current")).toBe("true");
    expect(within(row("Asking job")).queryByRole("region", { name: "Question" }), "moving does not collapse").not.toBeNull();
    await press("Escape");
    await waitFor(() => expect(screen().queryByRole("region", { name: "Question" })).toBeNull());
  });

  test("expanding one row collapses the other and shows the full reason in a banner", async () => {
    mount([failed, asking]);
    await act(() => fireEvent.click(within(row("Asking job")).getByRole("button", { name: /^Details/ })));
    expect(screen().getByRole("region", { name: "Question" })).toBeTruthy();
    await act(() => fireEvent.click(within(row("Failed job")).getByRole("button", { name: /^Details/ })));
    await waitFor(() => expect(screen().queryByRole("region", { name: "Question" })).toBeNull());
    expect(row("Failed job").textContent).toContain("Stopped.");
    expect(within(row("Failed job")).getByRole("form", { name: "Retry job" })).toBeTruthy();
    expect(row("Failed job").getAttribute("aria-current")).toBe("true");
  });

  test("an empty inbox reads Inbox zero", () => {
    mount([]);
    expect(screen().getByRole("region", { name: "Inbox items" }).textContent).toContain("Nothing needs you");
  });
});
