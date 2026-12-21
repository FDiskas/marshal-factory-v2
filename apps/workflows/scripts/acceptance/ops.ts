import { JobId, Stage, TurnKind, TurnOutcome } from "@factory/core";
import { type Queryable, readTaskRun, startTaskRun } from "@factory/db";
import { z } from "zod";
import type { AnswerInput, ControlOpsInput, JobStateInput } from "../../src/ops/question";
import type { SmokeInput } from "../../src/ops/smoke";
import type { SmokeCommandInput } from "../../src/ops/smoke-command";
import type { SmokeRetryInput } from "../../src/ops/smoke-retry";
import type { SmokeTakeoverInput } from "../../src/ops/smoke-takeover";

export type OpsInputs = {
  smokeTurn: [z.input<typeof SmokeInput>];
  jobState: [z.input<typeof JobStateInput>];
  smokeAnswer: [z.input<typeof AnswerInput>];
  smokeControl: [z.input<typeof ControlOpsInput>];
  smokeTakeover: [z.input<typeof SmokeTakeoverInput>];
  smokeCommand: [z.input<typeof SmokeCommandInput>];
  smokeRetry: [z.input<typeof SmokeRetryInput>];
  auditTurn: [turn: string, opts?: { terminate?: boolean }];
};

const Intent = { ok: z.boolean() };

const Turn = z.looseObject({
  id: z.string(),
  attempt: z.number().int(),
  n: z.number().int(),
  kind: TurnKind,
  state: z.string(),
  outcome: TurnOutcome.nullable(),
  sessionId: z.string().nullable(),
  resumed: z.boolean().nullable(),
  runId: z.string().nullable(),
  sandboxId: z.string().nullable(),
  generation: z.number().int().nullable(),
});

const Control = z.looseObject({ id: z.string(), kind: z.string(), steerApplied: z.boolean().nullable() });

const CommandState = z.looseObject({
  state: z.enum(["requested", "running", "ended", "unknown"]),
  ended: z.looseObject({ outcome: z.string(), exit_code: z.number().int().nullable() }).nullable(),
});

export const OPS = {
  smokeTurn: z.looseObject({ job: JobId, attempt: z.number().int(), turn: z.string().nullable(), runId: z.string().nullable() }),
  jobState: z.looseObject({
    job: JobId,
    stage: Stage,
    attempt: z.number().int(),
    question: z.looseObject({ id: z.string() }).nullable(),
    pr: z.looseObject({ number: z.number().int().nullable(), state: z.string(), head: z.string().nullable() }),
    turns: z.array(Turn),
    controls: z.array(Control),
  }),
  smokeAnswer: z.looseObject({ job: JobId, ...Intent, refusal: z.string().optional(), answer: z.looseObject({ questionId: z.string(), option: z.number().int().nullable(), text: z.string() }).optional() }),
  smokeControl: z.looseObject({ job: JobId, ...Intent }),
  smokeTakeover: z.looseObject({ job: JobId, ...Intent, driver: z.unknown().nullable() }),
  smokeCommand: z.looseObject({ job: JobId, id: z.string(), ok: z.boolean().optional(), command: CommandState }),
  smokeRetry: z.looseObject({ job: JobId, ...Intent }),
  auditTurn: z.looseObject({ pass: z.boolean(), failures: z.array(z.string()) }),
} satisfies { [T in keyof OpsInputs]: z.ZodType };

export type OpsTask = keyof OpsInputs;
export type OpsOutput<T extends OpsTask> = z.output<(typeof OPS)[T]>;
export type JobView = OpsOutput<"jobState">;
export type CommandView = OpsOutput<"smokeCommand">;
export type TakeoverView = OpsOutput<"smokeTakeover">;
export type TurnView = JobView["turns"][number];

export type RunTask = (task: string, args: unknown[]) => Promise<{ status: string; results?: unknown; error?: string }>;

export interface Ops {
  run<T extends OpsTask>(task: T, ...args: OpsInputs[T]): Promise<OpsOutput<T>>;
}

export class OpsError extends Error {
  constructor(
    readonly task: OpsTask,
    readonly status: string,
    readonly detail: string,
  ) {
    super(`${task} ${status}: ${detail}`);
    this.name = "OpsError";
  }
}

export function opsClient(runTask: RunTask): Ops {
  return {
    async run(task, ...args) {
      const run = await runTask(task, args);
      if (run.status !== "succeeded") throw new OpsError(task, run.status, run.error ?? "no error reported");
      const parsed = OPS[task].safeParse(run.results);
      if (!parsed.success) throw new OpsError(task, "malformed", z.prettifyError(parsed.error));
      return parsed.data as OpsOutput<typeof task>;
    },
  };
}

const OVER: ReadonlySet<string> = new Set(["succeeded", "failed", "canceled"]);

type Wait = { pollMs?: number; timeoutMs?: number };

/** Waits for a run on the factory's queue to end, and answers how it ended. */
export async function awaitTaskRun(db: Queryable, runId: string, { pollMs = 500, timeoutMs = 20 * 60_000 }: Wait = {}): ReturnType<RunTask> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const run = await readTaskRun(db, runId);
    if (!run) return { status: "failed", error: `run ${runId} disappeared` };
    if (OVER.has(run.status)) return { status: run.status, results: run.result, ...(run.error ? { error: run.error } : {}) };
    if (Date.now() > deadline) return { status: "timed_out", error: `run ${runId} of ${run.task} was still ${run.status} after ${timeoutMs / 1_000} s` };
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/** Starts an ops task on the factory's queue and waits for its run to end, as a person running it by hand would. */
export const queueRunTask =
  (db: Queryable, wait: Wait = {}): RunTask =>
  async (task, args) =>
    awaitTaskRun(db, (await startTaskRun(db, task, args, null)).runId, wait);
