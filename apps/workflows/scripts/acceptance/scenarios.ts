import { HARNESS_IDS, type HarnessId } from "@factory/core";
import type { Duration, Expect, Scenario, Step } from "./model";

export const FIXTURE_WORKFLOW = ".github/workflows/acceptance-main-guard.yml";
export const BREAK_MAIN = "ACCEPTANCE_BREAK_MAIN";

export const harnessPrompt = (harness: HarnessId) =>
  `Append one line to acceptance/${harness}.md (create the file and its folder if missing) that says the ${harness} harness passed an acceptance run. Change nothing else.`;

export const TAKEOVER_PROMPT = "Append one line to acceptance/takeover.md (create the file and its folder if missing) that says a takeover acceptance run passed. Change nothing else.";
export const STEER_TEXT = "Also keep the line under 80 characters.";
export const BREAK_MAIN_PROMPT = `Create the file ${BREAK_MAIN} at the repo root with the single line "acceptance revert check". Change nothing else.`;

const expect = (job: string, that: Expect[], within?: Duration): Step => ({ do: "expect", job, that, ...(within ? { within } : {}) });

export const SCENARIOS = {
  harnesses: {
    gate: "live",
    summary: "One job per harness, each to a merged PR, with no duplicate PRs, comments or merges.",
    steps: [
      ...HARNESS_IDS.map((h): Step => ({ do: "start", as: h, harness: h, prompt: harnessPrompt(h) })),
      ...HARNESS_IDS.map((h) => expect(h, [{ kind: "merged" }], "90m")),
      ...HARNESS_IDS.map((h) => expect(h, [{ kind: "noDuplicates" }])),
    ],
  },
  takeover: {
    gate: "live",
    summary: "Steer a live turn, take over, run a command, hand back, and the job still merges once.",
    steps: [
      { do: "start", as: "job", prompt: TAKEOVER_PROMPT },
      expect("job", [{ kind: "turnLive" }], "20m"),
      { do: "control", job: "job", action: "message", text: STEER_TEXT },
      expect("job", [{ kind: "steerApplied" }], "15m"),
      { do: "takeover", job: "job", action: "take_over" },
      expect("job", [{ kind: "driver", held: true }]),
      expect("job", [{ kind: "turnsIdle" }], "15m"),
      { do: "command", job: "job", text: "git status --short" },
      expect("job", [{ kind: "commandSucceeded" }]),
      { do: "takeover", job: "job", action: "hand_back" },
      expect("job", [{ kind: "driver", held: false }]),
      expect("job", [{ kind: "merged" }], "90m"),
      expect("job", [{ kind: "noDuplicates" }]),
    ],
  },
  revert: {
    gate: "live",
    summary: "A merge that breaks main is reverted once by the factory's own revert PR.",
    steps: [
      {
        do: "expect",
        that: [
          { kind: "file", path: FIXTURE_WORKFLOW, present: true, because: 'Add the fixture workflow as docs/acceptance.md "Demo repo preconditions" describes.' },
          { kind: "file", path: BREAK_MAIN, present: false, because: 'An earlier run left it, so main is already red and no revert can open. Remove it as docs/acceptance.md "§9.6 Revert" describes.' },
        ],
      },
      { do: "start", as: "job", prompt: BREAK_MAIN_PROMPT },
      expect("job", [{ kind: "merged" }], "90m"),
      expect("job", [{ kind: "reverted" }], "75m"),
      { do: "expect", that: [{ kind: "file", path: BREAK_MAIN, present: false }], within: "5m" },
      expect("job", [{ kind: "noDuplicates" }]),
    ],
  },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof SCENARIOS;
export const SCENARIO_NAMES = Object.keys(SCENARIOS) as ScenarioName[];
