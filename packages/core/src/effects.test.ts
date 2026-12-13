import { describe, expect, test } from "bun:test";
import { EffectResult } from "./effects";

describe("source note effects", () => {
  test("a recorded GitHub comment id still parses, and a Linear comment's UUID parses too", () => {
    expect(EffectResult.parse({ kind: "commented", commentId: 4242, action: "created" })).toEqual({ kind: "commented", commentId: 4242, action: "created" });
    const uuid = "5f0c2e7a-1b3d-4c8e-9a6f-2d4b8e1c3a70";
    expect(EffectResult.parse({ kind: "commented", commentId: uuid, action: "edited" })).toEqual({ kind: "commented", commentId: uuid, action: "edited" });
    expect(EffectResult.safeParse({ kind: "commented", commentId: 0, action: "created" }).success).toBe(false);
    expect(EffectResult.safeParse({ kind: "commented", commentId: "", action: "created" }).success).toBe(false);
  });
});
