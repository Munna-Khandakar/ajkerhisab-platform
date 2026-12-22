# Deployment (Dokploy on the existing VPS)

> **Status:** strategy only. Nothing has been deployed, and no live domain, DNS or Dokploy
> configuration has been changed. Production deployment requires explicit approval.

## Topology

| App                         | Domain                      | Image                                                                            | Container port       | Health check                                                                      |
| --------------------------- | --------------------------- | -------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------- |
| Marketing                   | `www.ajkerhisab.com`        | `infrastructure/docker/marketing.Dockerfile` (Astro static → unprivileged Nginx) | 8080                 | `GET /healthz`                                                                    |
| Web                         | `app.ajkerhisab.com`        | `infrastructure/docker/web.Dockerfile` (Next.js standalone)                      | 3001                 | `GET /healthz`                                                                    |
| API (+ MCP later at `/mcp`) | `api.ajkerhisab.com`        | `infrastructure/docker/api.Dockerfile` (NestJS)                                  | 4000                 | `GET /health/live` (liveness), `GET /health/ready` (readiness, checks PostgreSQL) |
| PostgreSQL 18               | private Docker network only | Dokploy database service                                                         | 5432 (not published) | Dokploy                                                                           |

- The apex `ajkerhisab.com` redirects (301) to the canonical public host. `www` is proposed; confirm (Q-05).
- Dokploy's Traefik terminates HTTPS (Let's Encrypt). Containers serve plain HTTP on the internal network.
- PostgreSQL is **never** published on a public port. Apps reach it via the Dokploy network hostname.
- Each environment is a separate Dokploy project, with its own database, credentials, OAuth clients and secrets:

| Environment | Hostnames (proposed)                                     | Branch                   | Deploy                            |
| ----------- | -------------------------------------------------------- | ------------------------ | --------------------------------- |
| Staging     | `staging.ajkerhisab.com`, `app.staging…`, `api.staging…` | `main`                   | automatic after CI passes         |
| Production  | as above                                                 | `production` (protected) | manual promotion, after CI passes |

## Build settings (all three apps)

- Build type: **Dockerfile**; build context: **repository root** (`.`); Dockerfile path as in the table.
- Build args: marketing `PUBLIC_SITE_URL`, `PUBLIC_APP_URL`; web `NEXT_PUBLIC_MARKETING_URL`. These are embedded in public JavaScript, so never put secrets in them.
- Runtime environment variables go in Dokploy's environment settings, never in images or Git. The authoritative list for each app is its `.env.example`. The API validates its environment at startup and refuses to start if anything is invalid.
- All images run as non-root, use exec-form `CMD` (SIGTERM reaches Node/Nginx directly) and define `HEALTHCHECK`.

### Runtime configuration added in Phase 2

| App | Variable                                   | Notes                                                                                                                                               |
| --- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| API | `WEB_ORIGIN`                               | `https://app.ajkerhisab.com`. Better Auth's base URL (emailed links, OAuth callbacks) and the trusted origin for cookies and CSRF. Must be https.   |
| API | `API_PUBLIC_URL`                           | `https://api.ajkerhisab.com`. AI applications connect to `/mcp` here; access tokens are bound to `${API_PUBLIC_URL}/mcp` (ADR-0010). Must be https. |
| API | `BETTER_AUTH_SECRET`                       | ≥ 32 random characters (`openssl rand -base64 32`), different per environment. Rotating it signs everyone out.                                      |
| API | `SMTP_URL`, `MAIL_FROM`                    | Production email provider (Q-12). The sending domain needs SPF, DKIM and DMARC.                                                                     |
| API | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. One OAuth client per environment; redirect URI `https://app.ajkerhisab.com/api/auth/callback/google`.                                     |
| API | `TRUST_PROXY`, `RATE_LIMIT_PER_MINUTE`     | Proxy hops in front of the API (default 1); `/v1` limit per client per minute.                                                                      |
| API | `CORS_ORIGINS`                             | Extra browser origins only (e.g. the marketing site if it ever calls the API). The web app needs none: it uses the same-origin proxy.               |
| Web | `API_INTERNAL_URL`                         | The API on the Dokploy network (e.g. `http://ajkerhisab-api:4000`). The browser never sees it.                                                      |

Run **one API replica** until Better Auth's rate-limit storage moves to the database or Redis
(ADR-0008).

## Watch paths (independent deployments)

Configure each Dokploy application's **Watch Paths** so a push redeploys only the affected apps.
These lists are generated from workspace dependencies (direct and transitive, including dev
dependencies used at build time):

```bash
node infrastructure/docker/watch-paths.mjs          # print
node infrastructure/docker/watch-paths.mjs --check  # CI: fails when this file is stale
```

**Marketing:**
`apps/marketing/**`, `packages/calculators/**`, `packages/config/**`, `packages/contracts/**`, `packages/i18n/**`, `packages/money/**`, `packages/ui/**`, `infrastructure/docker/marketing.Dockerfile`, `infrastructure/docker/marketing.nginx.conf`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `.dockerignore`

**Web:**
`apps/web/**`, `packages/calculators/**`, `packages/config/**`, `packages/contracts/**`, `packages/i18n/**`, `packages/money/**`, `packages/ui/**`, `infrastructure/docker/web.Dockerfile`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `.dockerignore`

**API:**
`apps/api/**`, `packages/config/**`, `packages/contracts/**`, `packages/db/**`, `packages/i18n/**`, `packages/money/**`, `infrastructure/docker/api.Dockerfile`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `.dockerignore`

When you add or remove a workspace dependency, run the script, update this section and the Dokploy
settings in the same pull request. CI fails until this file matches. Changes to root build files
(lockfile, workspace, turbo, Node version) intentionally redeploy every app.

## Database migrations

- Migrations are SQL files generated by Drizzle Kit and committed under `packages/db/migrations`.
- They are applied by a **single one-off step per release**, before the new API version starts:
  `node dist/cli/migrate.js` inside the API image (Dokploy pre-deploy command or a one-off
  container with the API's `DATABASE_URL`). The API never migrates on boot, so replicas never race.
  A PostgreSQL advisory lock also serializes accidental concurrent runs. The same step upserts
  reference data (the feature catalog), so a new environment never starts with an empty catalog.
- **Expand → migrate → contract.** Write backward-compatible migrations: add nullable columns or
  new tables, deploy code that writes both, backfill, then remove the old shape in a later release.
  The currently running API version must keep working on the new schema.
- **Rollback limitations:** Drizzle migrations are forward-only. Rolling back the code is safe only
  if the schema change was backward compatible. Otherwise restore from backup or ship a
  corrective migration. Destructive changes (drop or rename) need a backup taken just before, and
  explicit approval.

## Release flow

1. Pull request → CI (lint, typecheck, unit, integration, e2e, build, audit, Docker builds) must pass. Branch protection blocks merging on failure.
2. Merge to `main` → Dokploy staging rebuilds only the apps whose watch paths changed → migrate → deploy.
3. QA on staging.
4. Promote by fast-forwarding `production` (protected: required checks and approval). Dokploy production deploys the same way.

Production deployments must not bypass required checks. Configure the Dokploy production
applications to deploy only from the protected `production` branch.

## Production operations checklist (Phase 7)

| Area                         | Plan                                                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| HTTPS / proxy                | Dokploy Traefik with Let's Encrypt. The web app already sends HSTS (production builds); a nonce-based CSP is pending.       |
| Logging                      | API logs structured JSON to stdout (Nest `ConsoleLogger` with `json: true`). No secrets, tokens or financial notes in logs. |
| Error reporting / monitoring | Tool to be decided (Q-13); must scrub PII. Use Dokploy resource monitoring for CPU, memory and disk.                        |
| Rate limiting                | Traefik middleware per host. Application limits exist since Phase 2 (Better Auth + `/v1` throttler); MCP limits in Phase 6. |
| Backups                      | Scheduled `pg_dump` (Dokploy backups), encrypted and stored off-site (target: Q-06), with tested retention                  |
| Restore                      | A documented restore drill into staging every release cycle; it must pass before launch                                     |
| Volumes                      | PostgreSQL data on a persistent volume. App containers are stateless.                                                       |

## Open items

Dokploy access, VPS capacity, DNS ownership and backup target: see questions Q-04, Q-05 and Q-06 in
[IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).
