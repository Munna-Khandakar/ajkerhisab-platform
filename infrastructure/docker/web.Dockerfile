# syntax=docker/dockerfile:1.7
# AjkerHisab web app (Next.js standalone). Build from the repository root:
#   docker build -f infrastructure/docker/web.Dockerfile -t ajkerhisab-web .
ARG NODE_IMAGE=node:26.15.1-alpine3.24

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --no-fund --no-audit pnpm@12.30.1
WORKDIR /repo

FROM base AS prune
COPY . .
RUN pnpm dlx turbo@2.11.17 prune @ajkerhisab/web --docker

FROM base AS build
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /repo/out/full/ .
# NEXT_PUBLIC_* values are inlined into browser JavaScript at build time. Never pass secrets.
ARG NEXT_PUBLIC_MARKETING_URL=https://www.ajkerhisab.com
ENV NEXT_PUBLIC_MARKETING_URL=${NEXT_PUBLIC_MARKETING_URL}
RUN pnpm exec turbo run build --filter=@ajkerhisab/web...

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3001
WORKDIR /app
# Standalone output mirrors the monorepo layout (outputFileTracingRoot = repo root).
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
