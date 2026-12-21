import { SandboxId } from "@factory/core";
import { cancelTaskRun, type Queryable, readTaskRun } from "@factory/db";
import { DockerEngine, dockerEndpoint, type SandboxClient } from "@factory/sandbox";

export interface Faults {
  cancelRun(runId: string): Promise<void>;
  restartWeb(): Promise<void>;
  terminateSandbox(sandboxId: string): Promise<void>;
  runAttempts(runId: string): Promise<number>;
  runStatus(runId: string): Promise<string>;
  sandboxStatus(sandboxId: string): Promise<string>;
}

export interface RunControl {
  cancelTaskRun(runId: string): Promise<void>;
  getTaskRun(runId: string): Promise<{ attempts: number; status: string }>;
}

type Env = Record<string, string | undefined>;

/** The factory's own task queue: a cancel there is the one the reactor makes, and a run counts its attempts. */
export const queueRunControl = (db: Queryable): RunControl => ({
  cancelTaskRun: async (runId) => void (await cancelTaskRun(db, runId)),
  async getTaskRun(runId) {
    const run = await readTaskRun(db, runId);
    if (!run) throw new Error(`no task run ${runId}`);
    return { attempts: run.attempt, status: run.status };
  },
});

const runFaults = (runs: RunControl) => ({
  cancelRun: (runId: string) => runs.cancelTaskRun(runId),
  runAttempts: async (runId: string) => (await runs.getTaskRun(runId)).attempts,
  runStatus: async (runId: string) => (await runs.getTaskRun(runId)).status,
});

export interface LiveFaultsDeps {
  env: Env;
  runs: RunControl;
  sandboxes: () => Promise<SandboxClient>;
  fetchFn?: typeof fetch;
}

/** A deployed factory: the dashboard is the Docker container ACCEPTANCE_WEB_CONTAINER names, on the Docker host DOCKER_HOST names. */
export function liveFaults({ env, runs, sandboxes, fetchFn = fetch }: LiveFaultsDeps): Faults {
  return {
    ...runFaults(runs),
    async restartWeb() {
      const container = env.ACCEPTANCE_WEB_CONTAINER;
      if (!container) throw new Error("restartWeb needs ACCEPTANCE_WEB_CONTAINER, the name or id of the dashboard's container");
      await new DockerEngine(dockerEndpoint(env), fetchFn).call("POST", `/containers/${encodeURIComponent(container)}/restart`);
    },
    terminateSandbox: async (sandboxId) => (await sandboxes()).terminate(SandboxId.parse(sandboxId)),
    sandboxStatus: async (sandboxId) => (await (await sandboxes()).get(SandboxId.parse(sandboxId))).status,
  };
}

const notLocal = (what: string) => () => Promise.reject(new Error(`${what} needs a live run; the local factory's dashboard and sandboxes are not containers to hit`));

/** The local factory answers run reads and cancels; its dashboard and sandboxes are processes and directories on this machine. */
export const localFaults = (runs: RunControl): Faults => ({
  ...runFaults(runs),
  restartWeb: notLocal("restartWeb"),
  terminateSandbox: notLocal("terminateSandbox"),
  sandboxStatus: notLocal("sandboxStatus"),
});
