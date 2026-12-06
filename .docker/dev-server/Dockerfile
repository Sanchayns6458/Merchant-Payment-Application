# Development images for the NestJS app in ./my-app
#
# Stages:
#   base - Node + Yarn + installed dependencies, shared by every image below
#   api  - the HTTP server (yarn dev)
#
# Build context must be the repo root (where .dockerignore and compose.yml live):
#   docker build -f .docker/dev-server/Dockerfile --target api -t role-management-api .
#   docker run --rm -it -p 3000:3000 -v "$PWD/my-app:/app" -v /app/node_modules role-management-api

# Keep in sync with my-app/.nvmrc (package.json requires node >= 26)
ARG NODE_VERSION=26.14

# ---------- base: runtime + dependencies, installed once ----------
FROM node:${NODE_VERSION}-slim AS base

ENV NODE_ENV=development

# The project uses Yarn classic (yarn.lock v1); install it if the base image doesn't ship it
RUN command -v yarn >/dev/null 2>&1 || npm install -g yarn@1.22.22

# procps provides `ps`, which `nest start --watch` needs to find and stop the
# old app process on reload; without it the old process keeps the port (EADDRINUSE)
RUN apt-get update \
    && apt-get install -y --no-install-recommends procps \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN chown node:node /app
USER node

# Only the manifests are copied here, so this layer is cached until they change
COPY --chown=node:node my-app/package.json my-app/yarn.lock my-app/.npmrc ./
RUN yarn install --frozen-lockfile

# ---------- api: HTTP server ----------
FROM base AS api

ENV PORT=3000

# Source is copied for standalone runs; in development it is normally
# overridden by a bind mount so `nest start --watch` picks up edits
COPY --chown=node:node my-app/ ./


# 3000: HTTP
EXPOSE 3000

CMD ["yarn", "dev"]

# ---------- worker: background jobs (BullMQ), no HTTP ----------
FROM base AS worker

COPY --chown=node:node my-app/ ./

CMD ["yarn", "worker:dev"]
