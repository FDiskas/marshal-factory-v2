import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import * as actions from "../../jobs/actions";
import type { ActionState } from "../../jobs/actions";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class SilentEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((message: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  close() {}
}
(globalThis as { EventSource?: unknown }).EventSource = SilentEventSource;
// happy-dom's requestSubmit throws on a form whose submit button React rendered, so dispatch what a browser would.
HTMLFormElement.prototype.requestSubmit = function (this: HTMLFormElement) {
  this.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
};

// Held submits stay pending until released; other test files keep the real action.
let held: { calls: number; release: () => void; result?: ActionState } | null = null;
mock.module("../../jobs/actions", () => ({
  ...actions,
  createJob: (previous: ActionState, form: FormData) => {
    if (!held) return actions.createJob(previous, form);
    held.calls++;
    const { promise, resolve } = Promise.withResolvers<ActionState>();
    const result = held.result ?? { error: null };
    held.release = () => resolve(result);
    return promise;
  },
}));

const { act, cleanup, render } = await import("@testing-library/react");
const { NewJobForm } = await import("./new-job-form");
const { BoardProvider } = await import("../../live/board-provider");

beforeEach(() => {
  held = null;
});
afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

function Composer() {
  return (
    <BoardProvider initial={[]} readAt={0}>
      <button type="button">Elsewhere</button>
      <div role="menu">
        <button type="button" role="menuitem">
          Sign out
        </button>
      </div>
      <div role="dialog">
        <button type="button">Close</button>
      </div>
      <NewJobForm submissionId={crypto.randomUUID()} repos={[{ fullName: "acme/web", preset: { harness: "claude", model: null } }]} connected={{ claude: "api_key" }} preset={{ harness: "claude", model: null }} />
    </BoardProvider>
  );
}

const press = (key: string, target: EventTarget, init: KeyboardEventInit = {}) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
const task = () => document.querySelector<HTMLTextAreaElement>("#task")!;
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;

test("c and / focus the composer from the page", async () => {
  render(<Composer />);
  for (const key of ["c", "/"]) {
    button("Elsewhere").focus();
    await press(key, button("Elsewhere"));
    expect(document.activeElement, `${key} focuses Task`).toBe(task());
  }
});

test("c and / do nothing inside an open menu or dialog, while composing, or on a held key", async () => {
  render(<Composer />);
  const cases: [string, HTMLElement, KeyboardEventInit][] = [
    ["menu", button("Sign out"), {}],
    ["dialog", button("Close"), {}],
    ["composing", button("Elsewhere"), { isComposing: true }],
    ["repeat", button("Elsewhere"), { repeat: true }],
  ];
  for (const [why, target, init] of cases) {
    for (const key of ["c", "/"]) {
      target.focus();
      await press(key, target, init);
      expect(document.activeElement, `${key} in the ${why} case leaves focus where it was`).toBe(target);
    }
  }
});

test("Enter while a submit is pending does not submit again", async () => {
  held = { calls: 0, release: () => {} };
  render(<Composer />);
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setValue.call(task(), "Add a health route");
    task().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await press("Enter", task());
  expect(held.calls).toBe(1);
  await press("Enter", task());
  await press("Enter", task());
  await act(async () => held?.release());
  await act(async () => {});
  expect(held.calls, "the presses during the pending submit queued nothing").toBe(1);
});

test("the Enter that ends a composition does not submit, and a plain Enter after it does, whatever its keyCode", async () => {
  held = { calls: 0, release: () => {} };
  render(<Composer />);
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setValue.call(task(), "日本語のタスク");
    task().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => {
    task().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    task().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
  });
  await press("Enter", task(), { keyCode: 229 });
  expect(held.calls, "the confirming Enter right after compositionend is ignored").toBe(0);
  await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
  await press("Enter", task(), { keyCode: 229 });
  expect(held.calls, "a later Enter submits even when the soft keyboard reports keyCode 229").toBe(1);
});

test("leaving the box mid-composition does not block Enter afterwards", async () => {
  held = { calls: 0, release: () => {} };
  render(<Composer />);
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setValue.call(task(), "Add a health route");
    task().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => {
    task().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    task().dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
  await press("Enter", task());
  expect(held.calls).toBe(1);
});

test("the Enter that confirms a composition inserts no newline", async () => {
  render(<Composer />);
  await act(() => {
    task().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    task().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
  });
  const confirm = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(() => {
    task().dispatchEvent(confirm);
  });
  expect(confirm.defaultPrevented).toBe(true);
});

test("a refused submit keeps the chosen model", async () => {
  held = { calls: 0, release: () => {}, result: { error: "Pick a repository." } };
  render(<Composer />);
  const model = document.querySelector<HTMLSelectElement>("#model")!;
  const option = [...model.options].find((o) => o.value !== "")!.value;
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setValue.call(task(), "Add a health route");
    task().dispatchEvent(new Event("input", { bubbles: true }));
    model.value = option;
    model.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await press("Enter", task());
  await act(async () => held?.release());
  await act(async () => {});
  expect(document.querySelector<HTMLSelectElement>("#model")!.value).toBe(option);
  expect(task().value).toBe("Add a health route");
});
