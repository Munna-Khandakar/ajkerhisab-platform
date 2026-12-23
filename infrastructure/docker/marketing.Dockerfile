# syntax=docker/dockerfile:1.7
# AjkerHisab marketing site (Astro static build served by unprivileged Nginx).
#   docker build -f infrastructure/docker/marketing.Dockerfile -t ajkerhisab-marketing .
ARG NODE_IMAGE=node:26.15.1-alpine3.24

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true TURBO_TELEMETRY_DISABLED=1 ASTRO_TELEMETRY_DISABLED=1
RUN npm install --global --no-fund --no-audit pnpm@12.30.1
WORKDIR /repo

FROM base AS prune
COPY . .
RUN pnpm dlx turbo@2.11.17 prune @ajkerhisab/marketing --docker

FROM base AS build
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /repo/out/full/ .
# PUBLIC_* values are embedded in the static files. Never pass secrets.
ARG PUBLIC_SITE_URL=https://www.ajkerhisab.com
ARG PUBLIC_APP_URL=https://app.ajkerhisab.com
# "true" for staging: every page noindex and robots.txt disallows everything.
ARG PUBLIC_NOINDEX=false
ENV PUBLIC_SITE_URL=${PUBLIC_SITE_URL} PUBLIC_APP_URL=${PUBLIC_APP_URL} PUBLIC_NOINDEX=${PUBLIC_NOINDEX}
RUN pnpm exec turbo run build --filter=@ajkerhisab/marketing...

FROM nginxinc/nginx-unprivileged:1.30-alpine3.24 AS runtime
COPY infrastructure/docker/marketing.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/marketing/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
