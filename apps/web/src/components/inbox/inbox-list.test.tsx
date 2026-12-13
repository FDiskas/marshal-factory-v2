import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { ActorId, type BoardCard, JobId, NO_JOB_SPEND, QuestionId, RepoFullName } from "@factory/core";
import type { BoardFrame } from "../../live/board-stream";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// The board feed never opens in a test; frames reach the list only through `feed`.
class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static open = new Set<FakeEventSource>();
  readyState = 0;
  onmessage: ((message: { data: string }) => void) | null = null;
  constructor() {
    FakeEventSource.open.add(this);
  }
  close() {
    FakeEventSource.open.delete(this);
  }
}
(globalThis as { EventSource?: unknown }).EventSource = FakeEventSource;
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
  model: null,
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
const feed = (frame: BoardFrame) =>
  act(() => {
    for (const source of FakeEventSource.open) source.onmessage?.({ data: JSON.stringify(frame) });
  });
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

  test("Escape with focus inside the open panel hands focus to the active row, and J moves on from there", async () => {
    mount([failed, asking]);
    await press("j");
    await press("Enter");
    const send = within(row("Asking job")).getByRole("button", { name: "Send answer" });
    await act(() => send.focus());
    await press("Escape");
    await waitFor(() => expect(screen().queryByRole("region", { name: "Question" })).toBeNull());
    expect(document.activeElement).toBe(row("Asking job"));
    await press("j");
    expect(row("Failed job").getAttribute("aria-current")).toBe("true");
    expect(document.activeElement).toBe(row("Failed job"));
  });

  test("a half-written answer survives collapsing the row and expanding another, and the hidden panel is inert", async () => {
    mount([failed, asking]);
    await act(() => fireEvent.click(within(row("Asking job")).getByRole("button", { name: /^Details/ })));
    const answer = within(row("Asking job")).getByRole("textbox", { name: "Your answer" }) as HTMLTextAreaElement;
    await act(() => fireEvent.change(answer, { target: { value: "Use main" } }));
    await act(() => fireEvent.click(within(row("Failed job")).getByRole("button", { name: /^Details/ })));
    await waitFor(() => expect(screen().queryByRole("region", { name: "Question" })).toBeNull());
    expect(answer.isConnected).toBe(true);
    expect(answer.closest("[inert]"), "a collapsed panel is out of the tab order").not.toBeNull();
    await act(() => fireEvent.click(within(row("Asking job")).getByRole("button", { name: /^Details/ })));
    const again = within(row("Asking job")).getByRole("textbox", { name: "Your answer" }) as HTMLTextAreaElement;
    expect(again.value).toBe("Use main");
    expect(again.closest("[inert]")).toBeNull();
  });

  test("an expanded item that leaves the inbox and comes back returns collapsed", async () => {
    mount([failed, asking]);
    await act(() => fireEvent.click(within(row("Asking job")).getByRole("button", { name: /^Details/ })));
    expect(screen().getByRole("region", { name: "Question" })).toBeTruthy();
    await feed({ type: "remove", ids: [asking.id] });
    expect(screen().queryByRole("link", { name: "Asking job" })).toBeNull();
    await feed({ type: "upsert", cards: [asking] });
    await waitFor(() => expect(within(row("Asking job")).getByRole("button", { name: /^Details/ }).getAttribute("aria-expanded")).toBe("false"));
    expect(screen().queryByRole("region", { name: "Question" })).toBeNull();
  });

  test("Enter on the focused row button expands a collapsed row, and opens the job once it is expanded", async () => {
    mount([failed, asking]);
    let opened = 0;
    screen()
      .getByRole("link", { name: "Asking job" })
      .addEventListener("click", (event) => {
        event.preventDefault();
        opened++;
      });
    const details = within(row("Asking job")).getByRole("button", { name: /^Details/ });
    expect(fireEvent.keyDown(details, { key: "Enter" }), "collapsed: the browser clicks the button").toBe(true);
    expect(opened).toBe(0);
    await act(() => fireEvent.click(details));
    expect(details.getAttribute("aria-expanded")).toBe("true");
    expect(fireEvent.keyDown(details, { key: "Enter", repeat: true }), "a held Enter's repeats are swallowed").toBe(false);
    expect(opened, "the repeat of the Enter that expanded the row opens nothing").toBe(0);
    expect(fireEvent.keyDown(details, { key: "Enter" }), "expanded: Enter is taken over").toBe(false);
    await waitFor(() => expect(opened).toBe(1));
  });

  test("an empty inbox reads Inbox zero", () => {
    mount([]);
    expect(screen().getByRole("region", { name: "Inbox items" }).textContent).toContain("Nothing needs you");
  });
});
