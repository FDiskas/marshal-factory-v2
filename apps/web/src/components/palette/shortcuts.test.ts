import { expect, test } from "bun:test";
import { layerKeyOf } from "./shortcuts";

const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

test("the palette opens on Command+K on a Mac and Control+K elsewhere, never the other way round", () => {
  expect(layerKeyOf(key("k", { metaKey: true }), false, "mac")).toBe("palette");
  expect(layerKeyOf(key("k", { ctrlKey: true }), true, "mac"), "Control+K on a Mac stays delete-to-end-of-line").toBeNull();
  expect(layerKeyOf(key("k", { ctrlKey: true }), true, "other")).toBe("palette");
  expect(layerKeyOf(key("k", { metaKey: true }), false, "other")).toBeNull();
});

test("? opens the shortcuts only outside a field", () => {
  expect(layerKeyOf(key("?", { shiftKey: true }), false, "mac")).toBe("shortcuts");
  expect(layerKeyOf(key("?", { shiftKey: true }), true, "mac")).toBeNull();
});
