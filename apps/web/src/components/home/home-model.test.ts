import { expect, test } from "bun:test";
import { dayPartAt, placeholderRange, STARTERS } from "./home-model";

test("every starter has a bracketed placeholder for the composer to select", () => {
  for (const starter of STARTERS) {
    const range = placeholderRange(starter.text);
    expect(range, starter.label).not.toBeNull();
    expect(starter.text.slice(range![0], range![1])).toMatch(/^\[.+\]$/);
  }
  expect(placeholderRange("no brackets")).toBeNull();
});

test("dayPartAt splits the day at 5, 12 and 18, and calls the small hours night", () => {
  expect([0, 4, 5, 11, 12, 17, 18, 23].map(dayPartAt)).toEqual(["night", "night", "morning", "morning", "afternoon", "afternoon", "evening", "evening"]);
});
