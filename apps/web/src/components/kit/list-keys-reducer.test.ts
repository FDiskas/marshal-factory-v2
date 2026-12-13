import { describe, expect, test } from "bun:test";
import { listCommandOf, type ListKeysState, listKeysReducer } from "./use-list-keys";

const at = (activeId: string | null, ids: readonly string[] = ["a", "b", "c"]): ListKeysState<string> => ({ ids, activeId });
const plain = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

describe("listCommandOf", () => {
  test("maps J, K, the arrows, Enter and Escape", () => {
    expect(["j", "J", "ArrowDown", "k", "K", "ArrowUp", "Enter", "Escape"].map((key) => listCommandOf({ ...plain, key }))).toEqual(["next", "next", "next", "previous", "previous", "previous", "open", "escape"]);
  });

  test("ignores other keys and any modifier", () => {
    expect(listCommandOf({ ...plain, key: "x" })).toBeNull();
    for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"] as const) {
      expect(listCommandOf({ ...plain, [modifier]: true, key: "j" })).toBeNull();
    }
  });
});

describe("listKeysReducer move", () => {
  test("from nothing active, either direction lands on the first item", () => {
    expect(listKeysReducer(at(null), { type: "move", by: 1 }).activeId).toBe("a");
    expect(listKeysReducer(at(null), { type: "move", by: -1 }).activeId).toBe("a");
  });

  test("steps one item and stops at both ends", () => {
    expect(listKeysReducer(at("a"), { type: "move", by: 1 }).activeId).toBe("b");
    expect(listKeysReducer(at("c"), { type: "move", by: 1 }).activeId).toBe("c");
    expect(listKeysReducer(at("b"), { type: "move", by: -1 }).activeId).toBe("a");
    expect(listKeysReducer(at("a"), { type: "move", by: -1 }).activeId).toBe("a");
  });

  test("an empty list stays empty", () => {
    expect(listKeysReducer(at(null, []), { type: "move", by: 1 })).toEqual(at(null, []));
  });
});

describe("listKeysReducer activate", () => {
  test("takes a listed id or null, and refuses an unlisted one", () => {
    expect(listKeysReducer(at("a"), { type: "activate", id: "c" }).activeId).toBe("c");
    expect(listKeysReducer(at("a"), { type: "activate", id: null }).activeId).toBeNull();
    expect(listKeysReducer(at("a"), { type: "activate", id: "z" }).activeId).toBe("a");
  });
});

describe("listKeysReducer items", () => {
  test("keeps the active id when it is still listed, wherever it moved", () => {
    expect(listKeysReducer(at("b"), { type: "items", ids: ["b", "x", "a"] })).toEqual(at("b", ["b", "x", "a"]));
  });

  test("falls to the item now at the removed item's index", () => {
    expect(listKeysReducer(at("b"), { type: "items", ids: ["a", "c"] }).activeId).toBe("c");
  });

  test("falls to the last item when the list got shorter than the old index", () => {
    expect(listKeysReducer(at("c"), { type: "items", ids: ["a"] }).activeId).toBe("a");
  });

  test("clears when the list empties, and stays clear when nothing was active", () => {
    expect(listKeysReducer(at("b"), { type: "items", ids: [] }).activeId).toBeNull();
    expect(listKeysReducer(at(null), { type: "items", ids: ["x"] }).activeId).toBeNull();
  });
});
