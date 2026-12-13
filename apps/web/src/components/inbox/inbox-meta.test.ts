import { type BoardCard, type InboxItem, ItemKey } from "@factory/core";
import { describe, expect, test } from "bun:test";
import { reasonOf, shortAge } from "./inbox-meta";

const failedItem = (card: Partial<BoardCard>): InboxItem => ({ key: ItemKey.parse("failed:x"), kind: "failed", since: new Date(0), card: { attention: null, stageCause: null, ...card } as BoardCard });

describe("the row's reason chip", () => {
  test("a failed setup names the setup, a stop whose last turn was interrupted reads Stopped, a bare failed turn reads Turn failed", () => {
    expect(reasonOf(failedItem({ stageCause: "turn_failed", attention: { kind: "failed", outcome: "failed_setup", setup: { step: "bun install", exitCode: 1 } } }))).toBe("Setup failed");
    expect(reasonOf(failedItem({ stageCause: "stop", attention: { kind: "failed", outcome: "interrupted", setup: null } }))).toBe("Stopped");
    expect(reasonOf(failedItem({ stageCause: null, attention: { kind: "failed", outcome: "failed_agent", setup: null } }))).toBe("Turn failed");
  });
});

test("ages read in one unit", () => {
  expect([shortAge(-5), shortAge(59_000), shortAge(61_000), shortAge(2 * 3_600_000 + 59 * 60_000), shortAge(50 * 3_600_000)]).toEqual(["0s", "59s", "1m", "2h", "2d"]);
});
