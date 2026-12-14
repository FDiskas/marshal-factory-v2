import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, test } from "bun:test";

GlobalRegistrator.register();
const { rememberedRow, rememberRow } = await import("./activity-list");

afterAll(() => GlobalRegistrator.unregister());

test("the opened row lives on its own history entry: Back to it restores the row, a fresh visit starts at the top", () => {
  window.history.replaceState({ __next: "tree" }, "", "/activity");
  expect(rememberedRow()).toBeNull();
  rememberRow("42");
  expect(window.history.state, "Next's own keys stay").toMatchObject({ __next: "tree", activityRow: "42" });
  expect(rememberedRow()).toBe("42");
  window.history.pushState({ __next: "job" }, "", "/jobs/x");
  window.history.pushState({ __next: "tree" }, "", "/activity");
  expect(rememberedRow(), "a later visit is a new entry with no mark").toBeNull();
});
