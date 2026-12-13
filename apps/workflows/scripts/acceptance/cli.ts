import { workflowSlug } from "@factory/sandbox";
import { parseArgs } from "./args";
import { systemClock } from "./clock";
import { repoReader } from "./github";
import type { Scenario } from "./model";
import { opsClient, renderRunTask } from "./ops";
import { plan } from "./plan";
import { type Outcome, type Ports, run } from "./runner";
import { SCENARIOS } from "./scenarios";

type Env = Record<string, string | undefined>;

export const DEFAULT_REPO = "ski043/marshal-factory-demo";

export interface Io {
  print(line: string): void;
  connect(env: Env, local: boolean): Promise<Ports>;
}

export const EXIT = { passed: 0, failed: 1, refused: 2 } as const;
type Exit = (typeof EXIT)[keyof typeof EXIT];

export async function main(argv: readonly string[], env: Env, io: Io, scenarios: Readonly<Record<string, Scenario>> = SCENARIOS): Promise<Exit> {
  const args = parseArgs(argv, env, scenarios);
  if ("usage" in args) {
    io.print(args.usage);
    return EXIT.refused;
  }
  if (args.kind === "list") {
    for (const [name, s] of Object.entries(scenarios)) io.print(`${name.padEnd(12)} ${s.gate.padEnd(6)} ${s.summary}`);
    return EXIT.passed;
  }
  if (args.dryRun) {
    for (const name of args.scenarios) io.print(plan(name, scenarios[name] as Scenario).join("\n"));
    return EXIT.passed;
  }
  let ports: Ports;
  try {
    ports = await io.connect(env, args.local);
  } catch (error) {
    io.print(error instanceof Error ? error.message : String(error));
    return EXIT.refused;
  }
  const runDeadline = ports.clock.now() + args.deadlineMs;
  const outcomes: [string, Outcome][] = [];
  for (const name of args.scenarios) {
    const options = { repo: env.ACCEPTANCE_REPO || DEFAULT_REPO, runDeadline, pollMs: args.pollMs, stopAfter: args.stopAfter };
    outcomes.push([name, await run(name, scenarios[name] as Scenario, ports, options)]);
  }
  io.print("");
  for (const [name, outcome] of outcomes) {
    if (outcome.kind === "passed") io.print(`PASS  ${name}${args.stopAfter ? ` (steps 1-${args.stopAfter})` : ""}`);
    else for (const f of outcome.failures) io.print(`FAIL  ${name}  step ${f.step}${f.job ? `  job ${f.job}` : ""}${f.stage ? `  stage ${f.stage}` : ""}  ${f.message}`);
  }
  return outcomes.every(([, o]) => o.kind === "passed") ? EXIT.passed : EXIT.failed;
}

async function connect(env: Env, local: boolean): Promise<Ports> {
  const repo = repoReader(env.ACCEPTANCE_REPO || DEFAULT_REPO, env.ACCEPTANCE_GITHUB_TOKEN || null);
  const log = (line: string) => console.log(line);
  if (local) {
    if (!env.RENDER_LOCAL_DEV_URL) throw new Error("--local needs RENDER_LOCAL_DEV_URL; load .verify/current/env");
    return { ops: opsClient(renderRunTask({ token: "local-dev", localDevUrl: env.RENDER_LOCAL_DEV_URL }), "local"), repo, clock: systemClock, log };
  }
  const token = env.RENDER_API_KEY;
  if (!token) throw new Error("a live run needs RENDER_API_KEY");
  return { ops: opsClient(renderRunTask({ token }), await workflowSlug(token, env)), repo, clock: systemClock, log };
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2), process.env, { print: (line) => console.log(line), connect }));
