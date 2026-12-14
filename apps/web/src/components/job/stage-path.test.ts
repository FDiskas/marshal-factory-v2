import type { Stage } from "@factory/core";
import { describe, expect, test } from "bun:test";
import type { TimelineItem } from "../../live/timeline";
import { stagePath } from "./stage-stepper";

const move = (from: Stage, to: Stage, n: number): TimelineItem => ({ key: `100-${n}`, at: new Date(1_700_000_000_000 + n).toISOString(), kind: "stage", from, to, cause: "report" });
const states = (stage: Stage, items: TimelineItem[] = []) => Object.fromEntries(stagePath(stage, items).steps.map((s) => [s.stage, s.state]));

describe("the stage path", () => {
  test("stages before the current one are done and those after it are upcoming, read from the order alone", () => {
    expect(states("implementing")).toEqual({ queued: "done", triage: "done", investigating: "done", implementing: "current", verifying: "upcoming", pr: "upcoming", merged: "upcoming" });
    expect(stagePath("implementing", []).halt).toBeNull();
  });

  test("a waiting job halts on the stage it moved from, and a failure after the wait still points there", () => {
    const waiting = [move("queued", "implementing", 1), move("implementing", "waiting", 2)];
    expect(states("waiting", waiting).implementing).toBe("current");
    expect(stagePath("waiting", waiting).halt).toBe("waiting");
    const failed = [...waiting, move("waiting", "failed", 3)];
    expect(states("failed", failed).implementing).toBe("current");
    expect(stagePath("failed", failed).halt).toBe("failed");
  });

  test("a failed job whose moves are not loaded has no current step, only the halt", () => {
    const path = stagePath("failed", []);
    expect(path.steps.every((s) => s.state === "upcoming")).toBe(true);
    expect(path.halt).toBe("failed");
  });

  test("moves the agent caused count through its stage reports, so a stopped job points at its last reported stage", () => {
    const report = (stage: "implementing" | "verifying", n: number): TimelineItem => ({ key: `200-${n}`, at: new Date(1_700_000_000_000 + n).toISOString(), kind: "report", turn: "t1" as never, report: { stage, summary: "" } });
    const items = [move("queued", "queued", 0), report("implementing", 1), report("verifying", 2), move("waiting", "failed", 3)];
    expect(states("failed", items).verifying).toBe("current");
    expect(states("failed", items).queued).toBe("done");
  });

  test("a merged job has every step done", () => {
    expect(Object.values(states("merged")).every((s) => s === "done")).toBe(true);
  });
});
