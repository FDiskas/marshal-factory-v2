import { describe, expect, test } from "bun:test";
import { parseArgs, parseDuration } from "./args";
import type { Scenario } from "./model";

const SCENARIOS: Record<string, Scenario> = {
  cheap: { gate: "live", summary: "", steps: [] },
  crashy: { gate: "crash", summary: "", steps: [] },
};

const parse = (argv: string, env: Record<string, string> = {}) => parseArgs(argv.split(" ").filter(Boolean), env, SCENARIOS);
const refusal = (argv: string, env: Record<string, string> = {}) => {
  const args = parse(argv, env);
  return "usage" in args ? args.usage.split("\n")[0] : null;
};

describe("parseDuration", () => {
  test("reads seconds, minutes and hours", () => {
    expect(parseDuration("30s")).toBe(30_000);
    expect(parseDuration("20m")).toBe(1_200_000);
    expect(parseDuration("5h")).toBe(18_000_000);
  });

  test("rejects anything else", () => {
    for (const text of ["", "0m", "5", "1.5h", "5d", "m", "-1s"]) expect(parseDuration(text)).toBeNull();
  });
});

describe("parseArgs", () => {
  test("list", () => expect(parse("list")).toEqual({ kind: "list" }));

  test("a paid live run carries its options", () => {
    expect(parse("run cheap --i-understand-this-costs-money --deadline 2h --poll 10s")).toEqual({
      kind: "run",
      scenarios: ["cheap"],
      dryRun: false,
      local: false,
      stopAfter: null,
      deadlineMs: 7_200_000,
      pollMs: 10_000,
      paid: true,
    });
  });

  test("a dry run and a local run need no money flag", () => {
    expect(parse("run cheap --dry-run")).toMatchObject({ kind: "run", dryRun: true, paid: false });
    expect(parse("run cheap --local --stop-after 7")).toMatchObject({ kind: "run", local: true, stopAfter: 7 });
  });

  test("a live run without the money flag is refused", () => {
    expect(refusal("run cheap")).toBe("cheap: a live run spends model and sandbox money: pass --i-understand-this-costs-money");
  });

  test("a crash scenario needs the money flag and ACCEPTANCE_CRASH=1, except in a dry run", () => {
    expect(refusal("run crashy")).toContain("--i-understand-this-costs-money");
    expect(refusal("run crashy --i-understand-this-costs-money")).toContain("ACCEPTANCE_CRASH=1");
    expect(refusal("run crashy --local")).toContain("ACCEPTANCE_CRASH=1");
    expect(refusal("run crashy --i-understand-this-costs-money", { ACCEPTANCE_CRASH: "true" })).toContain("ACCEPTANCE_CRASH=1");
    expect(parse("run crashy --i-understand-this-costs-money", { ACCEPTANCE_CRASH: "1" })).toMatchObject({ kind: "run", scenarios: ["crashy"] });
    expect(parse("run crashy --dry-run")).toMatchObject({ kind: "run", dryRun: true });
  });

  test("one refused scenario refuses the whole run", () => {
    expect(refusal("run cheap crashy --i-understand-this-costs-money")).toContain("crashy:");
  });

  test("bad input is a usage error", () => {
    expect(refusal("")).toBe("name a command");
    expect(refusal("go cheap")).toBe("unknown command go");
    expect(refusal("run")).toBe("name at least one scenario");
    expect(refusal("run nope --dry-run")).toBe("unknown scenario nope; known: cheap, crashy");
    expect(refusal("run cheap --dry-run --fast")).toBe("unknown option --fast");
    expect(refusal("run cheap --dry-run --stop-after 0")).toBe('--stop-after takes a step number, not "0"');
    expect(refusal("run cheap --dry-run --stop-after")).toBe('--stop-after takes a step number, not ""');
    expect(refusal("run cheap --dry-run --deadline 3d")).toBe('--deadline takes a duration like 30s, 20m or 5h, not "3d"');
    expect(refusal("list extra")).toBe("unknown command list");
  });
});
