# Deploy on Dokploy

Status: living reference. Last verified against the code on 2026-12-20.

The factory deploys as one Docker Compose app: [`docker-compose.yml`](../docker-compose.yml) at the repo root, built from the [`Dockerfile`](../Dockerfile). Any Docker Compose host runs it. This guide uses [Dokploy](https://dokploy.com), which builds the app from Git, keeps its environment and gives the dashboard a domain with HTTPS.

## What runs

| Service | Command | What it does |
|---|---|---|
| `db` | `postgres:17` | The event log, its projections and the task queue. Its data is in the `factory-db` volume. |
| `web` | `bun run db:migrate`, then `next start` | The dashboard, the webhooks and the model proxy, on port 3000. It migrates the database before it serves. |
| `workflows` | `bun apps/workflows/src/index.ts` | The worker. It drains the `task_runs` queue and runs each attempt of a task in its own process. |
| `reconcile` | `bun apps/reconcile/src/index.ts` | Each minute, starts the `reconcile` task when something is due. |

Sandboxes are containers on a Docker host that `web` and `workflows` reach through `DOCKER_HOST`. By default that is the Dokploy server itself, through its Docker socket. [Where sandboxes run](#where-sandboxes-run) explains why a separate host is better.

## Before you start

- A Dokploy server on **x86-64 (amd64)** Linux. The agents the base snapshot installs are x86-64 builds. Give it at least 4 CPUs, 8 GB of memory and 60 GB of disk for three concurrent jobs. The base snapshot alone is several GB.
- A domain name for the dashboard, pointed at the server.
- A GitHub account that can install apps on your repositories.
- A credential for at least one agent: an Anthropic, OpenAI, Cursor or xAI key, or a subscription login.

## Steps

1. **Create a GitHub OAuth app** for sign-in at [GitHub developer settings](https://github.com/settings/applications/new). Set the Homepage URL to `https://<your domain>` and the Authorization callback URL to `https://<your domain>/api/auth/callback/github`. Copy its client ID and a new client secret.

2. **Create the app in Dokploy.** In a project, choose **Create Service › Compose**. Point it at this repository (or your fork) and its `main` branch, with **Compose Path** `./docker-compose.yml`.

3. **Set the environment.** In the app's **Environment** tab, set the variables below. Dokploy writes them to `.env` beside the Compose file. [`.env.example`](../.env.example) documents every variable, the optional ones included.

   | Variable | Value |
   |---|---|
   | `POSTGRES_PASSWORD` | A long random string. |
   | `FACTORY_ENCRYPTION_KEY` | At least 32 random characters, such as the output of `openssl rand -base64 48`. Store a copy outside the server (step 8). |
   | `BETTER_AUTH_SECRET` | A long random string. |
   | `FACTORY_PUBLIC_URL` | `https://<your domain>`, the dashboard's public URL. Sandboxes reach the model proxy through it, so it must be reachable from them. |
   | `GITHUB_CLIENT_ID` | The OAuth app's client ID. |
   | `GITHUB_CLIENT_SECRET` | The OAuth app's client secret. |
   | `FACTORY_OWNER_GITHUB_LOGIN` | Your GitHub login. Only this account can sign in as the owner. |
   | `ANTHROPIC_API_KEY` | Optional. Leave it empty if you use only Codex, Cursor or Grok, or a Claude subscription login. |

   Compose refuses to start while a required variable is missing, and names it.

4. **Give the dashboard its domain.** In the **Domains** tab, add your domain for service `web`, port `3000`, with HTTPS. Dokploy adds the Traefik labels for it at the next deploy. If the domain answers 404 or a gateway error after deploying, check the generated Compose file in Dokploy: `web` must be on the external `dokploy-network` with a `traefik.docker.network=dokploy-network` label. Add both to `docker-compose.yml` if your Dokploy version does not.

5. **Deploy.** The first build takes several minutes. `web` is ready when its health check passes; the `workflows` log then shows `worker started`.

6. **Sign in and open Setup.** Open `https://<your domain>` and sign in with GitHub as the owner. The `/setup` page walks you through the rest and ticks each step off: a passkey, backing up the encryption key, the GitHub App, a harness, the base snapshot and your first repository.

7. **Wait for the base snapshot.** Within a minute, reconcile starts the base snapshot build: a container from `node:22-bookworm` runs [`base.sh`](../packages/sandbox/provision/base.sh) and is committed as an image. **Health › Snapshots** shows it **Ready** when the build ends, which can take ten minutes or more. Every job sandbox starts from it.

8. **Back up the encryption key.** Copy `FACTORY_ENCRYPTION_KEY` into a password manager, then confirm it on **Setup › Encryption key**. Every sealed credential (provider logins, the GitHub App's key, repository secrets) is lost with it.

## Where sandboxes run

Agents run code you did not write, in sandboxes. With the defaults, sandboxes are plain containers on the Dokploy server, and `web` and `workflows` reach its Docker through the mounted socket. Docker socket access is root on that host, and plain containers share its kernel. Pick one of these, strongest first.

### A separate Docker host (recommended)

Run sandboxes on a second amd64 server that holds nothing else.

1. Install Docker and [gVisor](https://gvisor.dev/docs/user_guide/install/) on it, and register `runsc` as a Docker runtime.
2. Expose its Docker Engine over TLS on port 2376, with client certificate verification (`dockerd --tlsverify --tlscacert … --tlscert … --tlskey … -H tcp://0.0.0.0:2376`). Allow port 2376 only from the Dokploy server.
3. In the Dokploy app's **Advanced › Mounts**, add file mounts `docker-certs/ca.pem`, `docker-certs/cert.pem` and `docker-certs/key.pem` holding the client certificate. Dokploy puts them under `../files/`.
4. Set `DOCKER_HOST=tcp://<sandbox host>:2376`, `DOCKER_TLS_VERIFY=1`, `DOCKER_CERT_PATH=/run/docker-certs`, `DOCKER_CERT_DIR=../files/docker-certs` and `FACTORY_SANDBOX_RUNTIME=runsc`, then redeploy.

The sandbox host must reach `FACTORY_PUBLIC_URL`, GitHub and npm. Nothing needs to reach it but the factory.

### gVisor on the Dokploy server

Install gVisor on the Dokploy server, register `runsc`, and set `FACTORY_SANDBOX_RUNTIME=runsc`. Agents then run under gVisor's kernel, but the factory still holds the host's Docker socket.

### Plain containers on the Dokploy server

The default. Use it only for a trial with repositories and people you trust.

### Limits for every sandbox

On Docker's default `bridge` network, containers can reach each other, so one job's agent could reach another job's sandbox. Give sandboxes their own network with inter-container traffic off, on the host they run on:

```sh
docker network create -o com.docker.network.bridge.enable_icc=false factory-sandboxes
```

Then set `FACTORY_SANDBOX_NETWORK=factory-sandboxes`.

`FACTORY_SANDBOX_MEMORY_MB`, `FACTORY_SANDBOX_CPUS` and `FACTORY_SANDBOX_PIDS_LIMIT` cap each sandbox. `FACTORY_SANDBOX_LIMIT` is the count **Health** judges the live sandboxes against. The number of jobs that run at once is set on **Settings**.

## What differs from the hosted sandboxes the factory was built on

- **Allow-list egress is not enforced.** Job sandboxes ask for an allow-list (the model proxy, GitHub and npm), but a Docker sandbox joins `FACTORY_SANDBOX_NETWORK` (default `bridge`) with open egress, and the attempt that creates it logs a warning. Use a separate sandbox host whose firewall limits egress if that matters to you.
- **Idle sandboxes are not suspended.** A sandbox waiting for an answer stays a running container. With no agent running it holds little memory. A stopped job keeps its sandbox for `FACTORY_KEPT_SANDBOX_MS` (3 days by default), and reconcile sweeps sandboxes no job owns.
- **A deploy interrupts running tasks.** On a stop, the worker lets running attempts finish for 20 seconds, then kills the rest and puts them back in the queue. A turn reattaches to its agent, which kept running in the sandbox.

## Operating it

- **Updating.** Push to the branch, then deploy (or turn on Dokploy's auto deploy). `web` migrates before it serves; the worker waits for the schema it expects.
- **More capacity.** Raise `FACTORY_WORKER_CONCURRENCY` (16 by default). Each attempt is a process of about 100 MB, and each running turn holds one for hours, so keep it well above the running jobs. More than one `workflows` replica is safe: workers claim runs with row locks and leases.
- **Logs.** Each service's log is in Dokploy. Task attempts log JSON lines to the `workflows` log, with the run's id.
- **Running a task by hand.** From a machine that reaches the database, `DATABASE_URL=… bun apps/workflows/scripts/start-task.ts <task> '[…]' --wait` queues a run and prints how it ended.
- **Backups.** Back up the `factory-db` volume (or point `DATABASE_URL` at a Dokploy-managed Postgres with backups) and keep the encryption key.
- **Health.** **Health** shows whether webhooks arrive, harnesses are connected, reconcile runs each minute, sandboxes have room, and how the snapshots built.

## Local development

`bun run dev` runs the same Compose app on your machine with hot reload. It layers [`docker-compose.dev.yml`](../docker-compose.dev.yml) on `docker-compose.yml` and reads the same `.env`. Set `FACTORY_PUBLIC_URL` to `http://localhost:3000` there.

| Service | Command | What reloads it |
|---|---|---|
| `deps` | `bun install`, then `bun run build:driver`, then exits | Each start. The other services wait for it. |
| `driver` | `bun run watch:driver` | A `.ts` file under `packages/` changes. It rebuilds `packages/driver/dist`, and the next task attempt uploads the new bundle to its sandbox. |
| `web` | `bun run db:migrate`, then `next dev` on port 3000 | A change in `apps/web` or a package it imports. |
| `workflows` | `bun --watch apps/workflows/src/index.ts` | A change in any file the worker imports. A restart drops running attempts, and their runs are requeued when their leases expire. |
| `reconcile` | `bun --watch apps/reconcile/src/index.ts` | A change in any file the ticker imports. |

- The image stops at the Dockerfile's `deps` stage. The repo is mounted over `/app`, and Linux packages live in the `node-modules` volume, so a code change needs no image build. Rebuild with `--build` only after a change to the `Dockerfile`.
- The containers must see file change events from the host. Docker Desktop sends them. Colima sends them only with `mountInotify: true` in `~/.colima/default/colima.yaml`, then `colima restart`.
- `docker compose -f docker-compose.yml -f docker-compose.dev.yml down` stops it. The database volume `factory-db` is the same one the production-like `docker compose up` uses.
