import type { Gate, Scenario } from "./model";

export const USAGE = `usage:
  bun apps/workflows/scripts/acceptance/cli.ts list
  bun apps/workflows/scripts/acceptance/cli.ts run <scenario>... [--dry-run] [--local] [--stop-after N]
      [--deadline 5h] [--poll 30s] [--i-understand-this-costs-money]`;

const DEFAULT_DEADLINE_MS = 5 * 3_600_000;
const DEFAULT_POLL_MS = 30_000;
const UNIT_MS = { s: 1_000, m: 60_000, h: 3_600_000 } as const;

export type Args =
  | { kind: "list" }
  | { kind: "run"; scenarios: string[]; dryRun: boolean; local: boolean; stopAfter: number | null; deadlineMs: number; pollMs: number; paid: boolean }
  | { usage: string };

type Run = Extract<Args, { kind: "run" }>;
type Env = Record<string, string | undefined>;

export function parseDuration(text: string): number | null {
  const match = /^(\d+)([smh])$/.exec(text);
  if (!match) return null;
  const amount = Number(match[1]);
  return amount > 0 ? amount * UNIT_MS[match[2] as keyof typeof UNIT_MS] : null;
}

const GATES: Record<Gate, (run: Run, env: Env) => string | null> = {
  live: (run) => (run.dryRun || run.local || run.paid ? null : "a live run spends model and sandbox money: pass --i-understand-this-costs-money"),
  crash: (run, env) => GATES.live(run, env) ?? (run.dryRun || env.ACCEPTANCE_CRASH === "1" ? null : "a crash scenario kills deployed services: also set ACCEPTANCE_CRASH=1"),
};

const usage = (why: string) => ({ usage: `${why}\n${USAGE}` });

export function parseArgs(argv: readonly string[], env: Env, scenarios: Readonly<Record<string, Scenario>>): Args {
  const [command, ...rest] = argv;
  if (command === "list" && rest.length === 0) return { kind: "list" };
  if (command !== "run") return usage(command ? `unknown command ${command}` : "name a command");

  const run: Run = { kind: "run", scenarios: [], dryRun: false, local: false, stopAfter: null, deadlineMs: DEFAULT_DEADLINE_MS, pollMs: DEFAULT_POLL_MS, paid: false };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    const value = () => rest[++i] ?? "";
    switch (arg) {
      case "--dry-run":
        run.dryRun = true;
        break;
      case "--local":
        run.local = true;
        break;
      case "--i-understand-this-costs-money":
        run.paid = true;
        break;
      case "--stop-after": {
        const raw = value();
        const n = /^\d+$/.test(raw) ? Number(raw) : 0;
        if (n < 1) return usage(`--stop-after takes a step number, not "${raw}"`);
        run.stopAfter = n;
        break;
      }
      case "--deadline":
      case "--poll": {
        const raw = value();
        const ms = parseDuration(raw);
        if (ms === null) return usage(`${arg} takes a duration like 30s, 20m or 5h, not "${raw}"`);
        if (arg === "--deadline") run.deadlineMs = ms;
        else run.pollMs = ms;
        break;
      }
      default:
        if (arg.startsWith("--")) return usage(`unknown option ${arg}`);
        if (!(arg in scenarios)) return usage(`unknown scenario ${arg}; known: ${Object.keys(scenarios).join(", ")}`);
        run.scenarios.push(arg);
    }
  }
  if (run.scenarios.length === 0) return usage("name at least one scenario");
  for (const name of run.scenarios) {
    const refused = GATES[(scenarios[name] as Scenario).gate](run, env);
    if (refused) return usage(`${name}: ${refused}`);
  }
  return run;
}
