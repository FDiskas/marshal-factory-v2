# Software Factory V2: Tech Stack

Status: living reference. Last verified against package.json files on 2026-12-20.

Companion to [prd.md](../prd.md) and [architecture.md](architecture.md). The baseline is V1's stack, with Neon, Vercel, Modal and T3 replaced by Docker and Postgres.

Docker runs the whole factory, deployed as one Compose app (on Dokploy, [deploy.md](deploy.md)): Docker containers and committed images for the agents' sandboxes and their snapshots, a worker draining a Postgres task queue for the pipeline, a Next.js service for the dashboard, a minute ticker for `reconcile`, and Postgres for state. [Platform](#platform) lists how the code reaches each one.

This page names version families, not pins. The `package.json` files at the root, in `apps/` and in `packages/` are the source of truth for versions. Every dependency there is pinned exactly, with no `^` or `~` range. The root `package.json` pins Bun in its `packageManager` field. `packages/sandbox/provision/base.sh` pins the tools in the sandbox base snapshot.

## Runtime and tooling

| Choice | Use | Why |
|---|---|---|
| **TypeScript 5** (strict) | Everything | Same as V1 |
| **Bun 1.x** | Package manager, workspaces, scripts, test runner, local dev | Same as V1. Fast installs and tests |
| Production runtime | **Bun** for the worker, the reconcile ticker and every script; **Node 22** runs `next build` and `next start`. One image (`Dockerfile`, `node:22-bookworm-slim` with Bun copied in, pinned with `ARG BUN_VERSION`) | Shared packages avoid Bun-only APIs (`bun:sqlite`, `Bun.serve`) except where Bun is the runtime: the worker's `Bun.spawn`. The Docker client uses Bun's `fetch` over a unix socket under Bun, and `node:http` under Node, where the dashboard's Lens reads sandboxes |
| **zod 4** | Every boundary: webhooks, events, ACP payloads, recipe, settings, env | Same as V1 |
| **ESLint 9** + `typescript-eslint` boundary rules in `eslint.config.js` | Keeps `packages/core` and `packages/events` pure, keeps the sandbox-side driver away from credentials, and stops `apps/web` from importing write paths | V1 had a lint-boundary regression; keep it |

## Web (dashboard)

| Choice | Use |
|---|---|
| **Next.js 16** (App Router) | Dashboard, server actions, route handlers for webhooks and SSE |
| **React 19** | UI |
| **Tailwind CSS 4** + **coss ui** on **Base UI** (`@base-ui/react`) | Theme tokens and primitives from the coss registry, installed with the shadcn CLI. One blue accent (`--primary`, `--ring`); stage colours are `--stage-*` tokens in `globals.css` |
| **lucide-react** | Icons |
| **motion** | Board transitions |
| **next-themes** | Dark/light |
| ASCII accents | Our own glyph primitives in `apps/web/src/components/ascii/`: a static block-letter mark and box-drawing art, and a sweeping indeterminate bar. They stay monochrome and hold a still frame under reduced motion. The asciicn registry was measured and not installed: its loader and progress bar alone added 11.6 KB gzip to `/inbox` and its engine fails our strict type check |
| Diff tab | Our own review in `apps/web/src/components/job/diff.tsx` and `apps/web/src/components/job/review/`. No diff library is installed |
| Forms | No form library is installed |
| Chat/timeline UI | Built on the coss primitives. The timeline renders *factory events*, not AI SDK messages, so we own the component |
| SSE | Native `ReadableStream` route handlers, `EventSource` in the browser |

## Auth

| Choice | Use |
|---|---|
| **Better Auth** | Sessions, GitHub OAuth, Drizzle adapter (`apps/web/src/auth.ts`) |
| `@better-auth/passkey` | Passkeys added after a GitHub sign-in, on `@simplewebauthn`. The browser client is `apps/web/src/lib/auth-client.ts` |
| Owner | One owner per deployment. `FACTORY_OWNER_GITHUB_LOGIN` names the owner, and the `owner_binding` table pins that GitHub account on first sign-in |

## Data

| Choice | Use |
|---|---|
| **Postgres 17** | All durable state and the task queue (`task_runs`). The Compose app bundles one; any Postgres `DATABASE_URL` names works |
| **Drizzle ORM** + **drizzle-kit** | Schema, migrations, queries (same as V1) |
| **pg** (node-postgres) | Driver. Pooled for web, direct for migrations |
| Postgres `LISTEN`/`NOTIFY` | Live updates. `packages/db/src/store.ts` calls `pg_notify('events', ...)`, and `apps/web/src/services.ts` holds one `LISTEN` connection per process |

No Key Value instance or Redis client is part of the stack.

## Platform

| Choice | Use |
|---|---|
| **Docker Engine API** (no SDK: Bun's `fetch`, or `node:http` under Node) | Sandboxes: create, exec, files, snapshots (commit), network mode. `packages/sandbox/src/docker/`, reached through `DOCKER_HOST` (unix socket, or TCP with TLS) |
| **Postgres task queue** (own code, no library) | Task definitions (`task()` in `apps/workflows/src/runtime/registry.ts`), starting runs (`postgresTasks` in `packages/db/src/task-runs.ts`), the worker that runs each attempt in its own process |
| **Dockerfile** + **docker-compose.yml** | One image; Postgres, web, workflows and reconcile as Compose services. Dokploy deploys the Compose app |

## Integrations

| Choice | Use |
|---|---|
| **GitHub App** over the REST API | `packages/github` calls `api.github.com` with `fetch`. It signs the App JWT and verifies webhook HMACs with `node:crypto`. No Octokit package is installed. Installation tokens, PRs, merges, reverts, comments, webhooks and the App manifest flow live there. The App's credentials are stored in the `github_app` table |

Planned, not installed: Linear and Slack sources. Neither has a package or a dependency yet.

## Sandbox side (the base snapshot)

`packages/sandbox/provision/base.sh` provisions the base sandbox snapshot on the base image (`FACTORY_SANDBOX_IMAGE`, default `node:22-bookworm`). Its pins live in that script, not in a `package.json`.

| Choice | Use |
|---|---|
| Base snapshot | Built by `base.sh` in a running sandbox and captured as a committed image (`packages/sandbox/src/base-snapshot.ts`), not a Dockerfile build, so the same script and its hash drive every backend. The agents it installs are x86-64 builds |
| **@agentclientprotocol/sdk** (ACP TypeScript SDK) | Installed in the snapshot for the harness adapters |
| **Claude Code** via `@agentclientprotocol/claude-agent-acp` | Harness (the adapter bundles the Claude Agent SDK) |
| **Codex** via `@agentclientprotocol/codex-acp` | Harness |
| **Cursor CLI** (`agent --force --approve-mcps acp`) | Harness, from a checksummed tarball |
| **Grok Build** (`grok agent --always-approve stdio`) | Harness, from `@xai-official/grok` |
| **chrome-headless-shell** (Chrome for Testing) and **agent-browser** | The agents' headless browser, driven from the shell. The shell comes from a checksummed zip, `agent-browser` from npm ([spike 06](archive/spikes/06-agent-browser.md)) |
| **pstack** (`michael-denyer/pstack-claude`, MIT) and the factory skill | The agents' skills: `poteto-mode`, its workflow skills and its principles, fetched from GitHub by pinned commit with their licence files, plus the factory's own rules skill, which ships in the driver bundle and the driver writes each turn. Claude loads them as local plugins, Codex, Grok and Cursor from `~/.agents/skills` ([spike 07](archive/spikes/07-pstack-in-sandboxes.md)) |
| Driver bundles | `driver.mjs` and `report-mcp.mjs`, built by `bun run build:driver` and uploaded per turn. `report-mcp` is the `factory-report` MCP server, written against the protocol directly with no MCP SDK |
| git, no `gh` | The agent has no `gh` and no GitHub write token. PR actions go through `factory-report` tools |

`packages/driver/src/bin/harness.ts` holds the command and credentials for each harness.

## Testing

| Choice | Use |
|---|---|
| `bun test` | Unit and integration tests across `apps/`, `packages/` and `tests/` |
| Throwaway Postgres | `packages/testing/src/postgres.ts` starts a `postgres:17` container in Docker. Only `SKIP_DB_TESTS=1` skips those tests |
| Real Docker sandboxes | `packages/sandbox/src/docker/api.test.ts` runs the Docker backend against the local engine with `debian:bookworm-slim`, under a scope of its own |
| Fakes in `packages/testing` | GitHub (`github.ts`, `git-http.ts`), Sandbox (`sandbox.ts`, `local-sandbox.ts`) and an ACP agent (`fake-acp.ts`), so the pipeline runs with no network. There are no Linear or Slack fakes |
| Repo checks in `tests/` | Doc links, lint boundaries, version pins, and the Compose file's variables (`compose.test.ts`) |

`packages/testing/src/redis.ts` can start a throwaway Redis, but no test calls it.

## Explicitly not used

- **Neon** (Postgres, Auth, Realtime, Functions), replaced by Postgres, Better Auth, Postgres `LISTEN`/`NOTIFY` and the web service.
- **Vercel**, replaced by the web service.
- **Modal**, replaced by Docker sandboxes.
- **Render** (Sandboxes, Workflows, Web Service, Cron Job, Postgres), which V2 first ran on, replaced by Docker sandboxes, the Postgres task queue and worker, and the Compose app. `@renderinc/sdk` is no longer installed.
- **T3 Code**: the harness abstraction is ACP, threads are ACP sessions plus sandbox disk, and the UI is the dashboard.
- **The Mac runner and launchd**, replaced by the worker and the reconcile ticker.
