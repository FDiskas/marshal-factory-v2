---
name: dashboard-runs-on-node
description: The web service runs Next under Node, so Bun-only APIs in shared packages (fetch `unix`/`tls`, Bun.*) fail in the dashboard
keywords: [node, bun, fetch, unix socket, docker, lens, diff tab, fetch failed, ENOTFOUND, next start]
updated: 2026-12-21
---

### Rule / Fact
`bun run start:web` runs `next start`, whose `node` shebang Bun honours, so the dashboard process is Node 22, not Bun. Any shared package code the dashboard imports must work under Node. The workflows and reconcile services run under Bun.

### Why
Node's `fetch` silently ignores Bun's `unix` and `tls` options. The Docker client in `packages/sandbox/src/docker/engine.ts` used Bun's `fetch` to `http://docker` over the socket, so under Node it resolved the host `docker` and failed with `fetch failed` (ENOTFOUND). The Lens showed "Could not read the sandbox" on the Diff and Files tabs, while the Bun worker worked. The fix is `engineFetch`: Bun's `fetch` under Bun, `nodeFetch` (`node:http`) under Node.

### How to apply
- Before using a Bun-only API in a package the dashboard imports, check whether `apps/web` reaches that code.
- Reproduce runtime gaps in the web container: `docker exec <web> node -e "..."` against `bun -e "..."`.
- Bun's own tests do not catch this; check under real Node (`node --experimental-strip-types`).
