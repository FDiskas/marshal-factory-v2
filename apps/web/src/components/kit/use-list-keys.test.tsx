import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, jest, test } from "bun:test";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { act, cleanup, render, within } = await import("@testing-library/react");
const { useListKeys } = await import("./use-list-keys");

afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

function List({ ids, onOpen, onEscape }: { ids: string[]; onOpen: (id: string) => void; onEscape?: () => void }) {
  const { getItemProps } = useListKeys({ ids, onOpen, onEscape });
  return (
    <div>
      <input aria-label="Search" />
      <ul>
        {ids.map((id) => (
          <li key={id} {...getItemProps(id)}>
            {id}
          </li>
        ))}
      </ul>
    </div>
  );
}

const press = (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
const screen = () => within(document.body);
const active = () => document.querySelector("[data-active]")?.textContent ?? null;

test("J, K and the arrows move the active item; Enter opens it; Escape escapes", async () => {
  const onOpen = jest.fn();
  const onEscape = jest.fn();
  render(<List ids={["a", "b", "c"]} onEscape={onEscape} onOpen={onOpen} />);
  expect(active()).toBeNull();

  await press("j");
  await press("ArrowDown");
  expect(active()).toBe("b");
  expect(screen().getByText("b").getAttribute("aria-current")).toBe("true");
  expect(screen().getByText("a").hasAttribute("aria-current")).toBe(false);

  await press("k");
  await press("ArrowUp");
  expect(active()).toBe("a");

  await press("Enter");
  expect(onOpen).toHaveBeenCalledWith("a");
  await press("Escape");
  expect(onEscape).toHaveBeenCalledTimes(1);
});

test("keys typed into a field or pressed with a modifier do nothing", async () => {
  const onOpen = jest.fn();
  render(<List ids={["a", "b"]} onOpen={onOpen} />);
  await press("j", screen().getByRole("textbox", { name: "Search" }));
  await press("j", document.body, { metaKey: true });
  expect(active()).toBeNull();
  await press("j");
  await press("Enter", screen().getByRole("textbox", { name: "Search" }));
  expect(onOpen).not.toHaveBeenCalled();
});

test("when the active item leaves the list, the item at its index becomes active", async () => {
  const { rerender } = render(<List ids={["a", "b", "c"]} onOpen={() => {}} />);
  await press("j");
  await press("j");
  expect(active()).toBe("b");
  rerender(<List ids={["a", "c"]} onOpen={() => {}} />);
  expect(active()).toBe("c");
});

test("a keyboard move focuses the active item, so Enter opens the highlighted row", async () => {
  const onOpen = jest.fn();
  render(<List ids={["a", "b"]} onOpen={onOpen} />);
  await press("j");
  await press("j");
  expect(document.activeElement?.textContent).toBe("b");
  await press("Enter", document.activeElement ?? document.body);
  expect(onOpen).toHaveBeenCalledWith("b");
});

test("a held Enter opens once, and arrows on an empty list keep their default", async () => {
  const onOpen = jest.fn();
  const { rerender } = render(<List ids={["a"]} onOpen={onOpen} />);
  await press("j");
  await press("Enter");
  await press("Enter", document.body, { repeat: true });
  expect(onOpen).toHaveBeenCalledTimes(1);

  rerender(<List ids={[]} onOpen={onOpen} />);
  const arrow = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
  await act(() => {
    document.body.dispatchEvent(arrow);
  });
  expect(arrow.defaultPrevented).toBe(false);
});

test("keys inside a dialog belong to the dialog", async () => {
  const onEscape = jest.fn();
  render(
    <>
      <List ids={["a", "b"]} onEscape={onEscape} onOpen={() => {}} />
      <div role="dialog">
        <button type="button">Inside</button>
      </div>
    </>,
  );
  const inside = screen().getByRole("button", { name: "Inside" });
  await press("j", inside);
  await press("Escape", inside);
  expect(active()).toBeNull();
  expect(onEscape).not.toHaveBeenCalled();
});
