# One image for the three factory services; docker-compose.yml picks each one's command.
# BUN_VERSION is the Bun the services run on, and must match the pin in packages/sandbox/provision/base.sh.
ARG BUN_VERSION=1.4.5

FROM oven/bun:${BUN_VERSION} AS bun

# Node runs next build and next start; Bun runs everything else.
# docker-compose.dev.yml stops at this stage and mounts the repo over /app instead of copying it.
FROM node:22-bookworm-slim AS deps
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

COPY package.json bun.lock bunfig.toml tsconfig.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/workflows/package.json apps/workflows/package.json
COPY apps/reconcile/package.json apps/reconcile/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/driver/package.json packages/driver/package.json
COPY packages/events/package.json packages/events/package.json
COPY packages/github/package.json packages/github/package.json
COPY packages/sandbox/package.json packages/sandbox/package.json
COPY packages/sources/package.json packages/sources/package.json
COPY packages/testing/package.json packages/testing/package.json
RUN bun install --frozen-lockfile

FROM deps
COPY . .
RUN bun run build:web

ENV NODE_ENV=production
EXPOSE 3000
CMD ["bun", "run", "start:web"]
