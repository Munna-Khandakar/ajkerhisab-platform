# syntax=docker/dockerfile:1.7
# AjkerHisab API (NestJS). Build from the repository root:
#   docker build -f infrastructure/docker/api.Dockerfile -t ajkerhisab-api .
ARG NODE_IMAGE=node:26.15.1-alpine3.24

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true TURBO_TELEMETRY_DISABLED=1
RUN npm install --global --no-fund --no-audit pnpm@12.30.1
WORKDIR /repo

# 1. Reduce the monorepo to the API and its workspace dependencies.
FROM base AS prune
COPY . .
RUN pnpm dlx turbo@2.11.17 prune @ajkerhisab/api --docker

# 2. Install (cached by lockfile), build, then deploy production dependencies only.
FROM base AS build
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /repo/out/full/ .
RUN pnpm exec turbo run build --filter=@ajkerhisab/api...
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @ajkerhisab/api deploy --prod --legacy /prod/api

# 3. Minimal runtime: compiled code + production node_modules, non-root.
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /prod/api/package.json ./package.json
COPY --from=build --chown=node:node /prod/api/dist ./dist
COPY --from=build --chown=node:node /prod/api/node_modules ./node_modules
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Migrates (advisory lock), then starts the API in the same process: see src/cli/start.ts.
# Node receives SIGTERM directly (exec form); Nest shutdown hooks close the DB pool.
CMD ["node", "dist/cli/start.js"]
