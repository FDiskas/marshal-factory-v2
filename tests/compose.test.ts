import { expect, test } from "bun:test";

const compose = await Bun.file(new URL("../docker-compose.yml", import.meta.url)).text();
const envExample = await Bun.file(new URL("../.env.example", import.meta.url)).text();
/** Variables only Compose itself reads, to fill in the file: not settings of any factory service. */
const COMPOSE_ONLY = new Set(["POSTGRES_PASSWORD", "DOCKER_SOCKET", "DOCKER_CERT_DIR"]);
const variables = [...new Set([...compose.matchAll(/\$\{([A-Z0-9_]+)/g)].map((match) => match[1] as string))];

test("every variable the Compose file reads is documented in .env.example", () => {
  expect(variables.length).toBeGreaterThan(10);
  const undocumented = variables.filter((name) => !new RegExp(`^#? ?${name}=`, "m").test(envExample));
  expect(undocumented).toEqual([]);
});

test("the Compose file points at no one else's repo and requires each secret instead of defaulting it", () => {
  expect(compose).toContain("FACTORY_DEMO_REPO: ${FACTORY_DEMO_REPO:-}");
  for (const secret of ["FACTORY_ENCRYPTION_KEY", "BETTER_AUTH_SECRET", "GITHUB_CLIENT_SECRET", "POSTGRES_PASSWORD"]) expect(compose).toContain(`\${${secret}:?`);
  expect([...COMPOSE_ONLY].every((name) => variables.includes(name))).toBe(true);
});

test("the worker gets longer to stop than it takes to drain, so a deploy requeues attempts instead of killing the worker", async () => {
  const { WORKER_TIMINGS } = await import("../apps/workflows/src/runtime/worker");
  const grace = /workflows:[\s\S]*?stop_grace_period: (\d+)s/.exec(compose)?.[1];
  expect(Number(grace) * 1_000).toBeGreaterThan(WORKER_TIMINGS.drainMs + 5_000);
});
