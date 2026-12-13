import type { HarnessId, Stage } from "@factory/core";

export type JobAlias = string;

export type Duration = `${number}${"s" | "m" | "h"}`;

export type Expect =
  | { kind: "stage"; is: Stage }
  | { kind: "turnLive" }
  | { kind: "turnsIdle" }
  | { kind: "questionOpen" }
  | { kind: "steerApplied" }
  | { kind: "driver"; held: boolean }
  | { kind: "commandSucceeded" }
  | { kind: "merged" }
  | { kind: "reverted" }
  | { kind: "noDuplicates" }
  | { kind: "resumed" }
  | { kind: "file"; path: string; present: boolean; because?: string };

export type ExpectKind = Expect["kind"];

export type Step =
  | { do: "start"; as: JobAlias; prompt: string; harness?: HarnessId; model?: string }
  | { do: "expect"; job?: JobAlias; that: readonly Expect[]; within?: Duration }
  | { do: "control"; job: JobAlias; action: "message"; text: string }
  | { do: "control"; job: JobAlias; action: "interrupt" | "stop" }
  | { do: "takeover"; job: JobAlias; action: "take_over" }
  | { do: "takeover"; job: JobAlias; action: "hand_back"; note?: string }
  | { do: "command"; job: JobAlias; text: string }
  | { do: "park"; for: Duration }
  | { do: "answer"; job: JobAlias; option: number; text?: string }
  | { do: "answer"; job: JobAlias; text: string };

export type Gate = "live" | "crash";

export interface Scenario {
  gate: Gate;
  summary: string;
  steps: readonly Step[];
}

export interface Failure {
  step: number;
  job: JobAlias | null;
  stage: Stage | null;
  message: string;
}
