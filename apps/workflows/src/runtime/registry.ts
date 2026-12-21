import type { RetryPolicy } from "@factory/core";

/** What a task's handler is told about the attempt it runs in. */
export interface TaskContext {
  metadata: { taskRunId?: string; attempt: number };
}

export interface TaskOptions {
  name: string;
  /** Each attempt is killed after this long. Defaults to the worker's default timeout. */
  timeoutSeconds?: number;
  /** No policy means a single attempt. */
  retry?: RetryPolicy;
}

export interface TaskDefinition extends TaskOptions {
  run: (ctx: TaskContext, ...args: unknown[]) => unknown;
}

export type TaskRegistry = ReadonlyMap<string, TaskDefinition>;

const registered = new Map<string, TaskDefinition>();

/** Registers a task for this process; the entry script registers every task before it calls `serve`. */
export function task<A extends unknown[]>(options: TaskOptions, run: (ctx: TaskContext, ...args: A) => unknown): void {
  if (registered.has(options.name)) throw new Error(`task ${options.name} is registered twice`);
  registered.set(options.name, { ...options, run: run as TaskDefinition["run"] });
}

export const registeredTasks = (): TaskRegistry => registered;
