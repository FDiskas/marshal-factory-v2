import { expect, test } from "bun:test";
import { SmokeCommandInput } from "../../src/ops/smoke-command";
import { QuestionId } from "@factory/core";
import { AnswerInput, ControlOpsInput } from "../../src/ops/question";
import { SmokeInput } from "../../src/ops/smoke";
import { SmokeTakeoverInput } from "../../src/ops/smoke-takeover";
import { JOB } from "./fixtures.test-support";
import type { Step } from "./model";
import { inputs } from "./runner";
import { SCENARIO_NAMES, SCENARIOS } from "./scenarios";

const REPO = "ski043/marshal-factory-demo";
const QUESTION = QuestionId.parse("q:turn_1:0");
const REQUEST = "5b0c3f4e-8d7a-4f1e-9c2b-6a3d1e0f7b8c";

type OpsStep = Exclude<Step, { do: "expect" | "park" }>;

function parseStep(step: OpsStep) {
  switch (step.do) {
    case "start":
      return SmokeInput.safeParse(inputs.start(step, REPO));
    case "control":
      return ControlOpsInput.safeParse(inputs.control(step, JOB));
    case "takeover":
      return SmokeTakeoverInput.safeParse(inputs.takeover(step, JOB));
    case "command":
      return SmokeCommandInput.safeParse(inputs.command(step, JOB));
    case "answer":
      return AnswerInput.safeParse(inputs.answer(step, JOB, QUESTION, REQUEST));
  }
}

test.each(SCENARIO_NAMES)("every ops call in %s parses through the task's real input schema", (name) => {
  const steps = (SCENARIOS[name].steps as readonly Step[]).filter((s): s is OpsStep => s.do !== "expect" && s.do !== "park");
  expect(steps.length).toBeGreaterThan(0);
  for (const step of steps) expect(parseStep(step).error).toBeUndefined();
});

test("smokeAnswer takes an option, a text, or both, and keeps both", () => {
  expect(AnswerInput.safeParse(inputs.answer({ do: "answer", job: "a", option: 0 }, JOB, QUESTION, REQUEST)).error).toBeUndefined();
  expect(AnswerInput.safeParse(inputs.answer({ do: "answer", job: "a", text: "alpha" }, JOB, QUESTION, REQUEST)).error).toBeUndefined();
  expect(AnswerInput.safeParse(inputs.answer({ do: "answer", job: "a", option: 1, text: "beta" }, JOB, QUESTION, REQUEST)).data).toMatchObject({ option: 1, text: "beta" });
});
