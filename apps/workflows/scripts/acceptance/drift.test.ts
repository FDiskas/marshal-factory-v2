import { expect, test } from "bun:test";
import { SmokeCommandInput } from "../../src/ops/smoke-command";
import { ControlOpsInput } from "../../src/ops/question";
import { SmokeInput } from "../../src/ops/smoke";
import { SmokeTakeoverInput } from "../../src/ops/smoke-takeover";
import { JOB } from "./fixtures.test-support";
import type { Step } from "./model";
import { inputs } from "./runner";
import { SCENARIO_NAMES, SCENARIOS } from "./scenarios";

const REPO = "ski043/marshal-factory-demo";

function parseStep(step: Exclude<Step, { do: "expect" }>) {
  switch (step.do) {
    case "start":
      return SmokeInput.safeParse(inputs.start(step, REPO));
    case "control":
      return ControlOpsInput.safeParse(inputs.control(step, JOB));
    case "takeover":
      return SmokeTakeoverInput.safeParse(inputs.takeover(step, JOB));
    case "command":
      return SmokeCommandInput.safeParse(inputs.command(step, JOB));
  }
}

test.each(SCENARIO_NAMES)("every ops call in %s parses through the task's real input schema", (name) => {
  const steps = SCENARIOS[name].steps.filter((s): s is Exclude<Step, { do: "expect" }> => s.do !== "expect");
  expect(steps.length).toBeGreaterThan(0);
  for (const step of steps) expect(parseStep(step).error).toBeUndefined();
});
