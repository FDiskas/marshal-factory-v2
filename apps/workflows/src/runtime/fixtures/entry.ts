import { task } from "../registry";
import { serve } from "../serve";

task({ name: "echo" }, (ctx, ...args: unknown[]) => ({ args, attempt: ctx.metadata.attempt, runId: ctx.metadata.taskRunId }));

task({ name: "boom" }, () => {
  throw new Error("boom");
});

await serve();
