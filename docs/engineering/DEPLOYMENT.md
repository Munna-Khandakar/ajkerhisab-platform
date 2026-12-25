# Deployment (Dokploy on the existing VPS)

> **Status:** staging runs (P7-10, [STAGING-RUNBOOK.md](STAGING-RUNBOOK.md)). Production is not
> deployed; the owner deploys it by following [PRODUCTION-RUNBOOK.md](PRODUCTION-RUNBOOK.md)
> once its go/no-go list is done.

## Topology

| App                  | Domain                      | Image                                                                            | Container port       | Health check                                                                      |
| -------------------- | --------------------------- | -------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------- |
| Marketing            | `ajkerhisab.com` ¹          | `infrastructure/docker/marketing.Dockerfile` (Astro static → unprivileged Nginx) | 8080                 | `GET /healthz`                                                                    |
| Web                  | `app.ajkerhisab.com`        | `infrastructure/docker/web.Dockerfile` (Next.js standalone)                      | 3001                 | `GET /healthz`                                                                    |
| API and MCP (`/mcp`) | `api.ajkerhisab.com`        | `infrastructure/docker/api.Dockerfile` (NestJS)                                  | 4000                 | `GET /health/live` (liveness), `GET /health/ready` (readiness, checks PostgreSQL) |
| PostgreSQL 18        | private Docker network only | Dokploy database service                                                         | 5432 (not published) | Dokploy                                                                           |

¹ The apex is the canonical host (decided 2026-12-23). `www.ajkerhisab.com` gets a permanent
(301) redirect to `https://ajkerhisab.com`, keeping the path, set on the marketing app in
Dokploy (Domains: add `www.ajkerhisab.com`; Advanced → Redirects: the "Redirect to non-www"
preset, permanent; if your Dokploy version has no preset, regex `^https?://www\.ajkerhisab\.com/(.*)`
→ `https://ajkerhisab.com/${1}`, permanent). The DNS needs records for both the apex and `www`.

- Dokploy's Traefik terminates HTTPS (Let's Encrypt). Containers serve plain HTTP on the internal network.
- PostgreSQL is **never** published on a public port. Apps reach it via the Dokploy network hostname.
- Each environment is a separate Dokploy project, with its own database, credentials, OAuth clients and secrets:

| Environment | Hostnames (decided 2026-12-23)                                                  | Branch    | Deploy                                                        |
| ----------- | ------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------- |
| Staging     | `staging.ajkerhisab.com`, `app-staging…`, `api-staging…`, `mail-staging…`       | `develop` | automatic when a pull request is merged into `develop`        |
| Production  | `ajkerhisab.com` (`www.` redirects), `app.ajkerhisab.com`, `api.ajkerhisab.com` | `main`    | automatic when the release pull request is merged into `main` |

## Build settings (all three apps)

- Build type: **Dockerfile**; build context: **repository root** (`.`); Dockerfile path as in the table.
- Build args (Dokploy: Environment → Build Time Arguments): marketing `PUBLIC_SITE_URL`, `PUBLIC_APP_URL`, `PUBLIC_NOINDEX` (`true` on staging only: every page noindex, robots.txt disallows all); web `NEXT_PUBLIC_MARKETING_URL`. These are embedded in public files, so never put secrets in them.
- Runtime environment variables go in Dokploy's environment settings, never in images or Git. The authoritative list for each app is its `.env.example`. The API validates its environment at startup and refuses to start if anything is invalid.
- All images run as non-root, use exec-form `CMD` (SIGTERM reaches Node/Nginx directly) and define `HEALTHCHECK`.

### Runtime configuration added in Phase 2

| App | Variable                                   | Notes                                                                                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API | `WEB_ORIGIN`                               | `https://app.ajkerhisab.com`. Better Auth's base URL (emailed links, OAuth callbacks) and the trusted origin for cookies and CSRF. Must be https.                                                                                                                                                                                 |
| API | `API_PUBLIC_URL`                           | `https://api.ajkerhisab.com`. AI applications connect to `/mcp` here; access tokens are bound to `${API_PUBLIC_URL}/mcp` (ADR-0010). Must be https.                                                                                                                                                                               |
| API | `BETTER_AUTH_SECRET`                       | ≥ 32 random characters (`openssl rand -base64 32`), different per environment. Rotating it signs everyone out.                                                                                                                                                                                                                    |
| API | `SMTP_URL`, `MAIL_FROM`                    | Staging: a password-protected Mailpit inbox (`smtp://<mailpit>:1025`). Production: Resend (Q-12): `smtps://resend:<API key>@smtp.resend.com:465` (2465 if 465 is blocked), `MAIL_FROM=AjkerHisab <no-reply@ajkerhisab.com>` (main domain since 2026-12-24); SPF, DKIM and DMARC on `ajkerhisab.com`. One API key per environment. |
| API | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. One OAuth client per environment; redirect URI `https://app.ajkerhisab.com/api/auth/callback/google`.                                                                                                                                                                                                                   |
| API | `TRUST_PROXY`, `RATE_LIMIT_PER_MINUTE`     | Proxy hops in front of the API (default 1); `/v1` limit per client per minute.                                                                                                                                                                                                                                                    |
| API | `CORS_ORIGINS`                             | Extra browser origins only (e.g. the marketing site if it ever calls the API). The web app needs none: it uses the same-origin proxy.                                                                                                                                                                                             |
| API | `DEMO_SEED_ALLOWED`                        | Staging only, never production: `true` lets `node dist/cli/seed.js --staging` load the synthetic demo users (it also requires a staging `WEB_ORIGIN`).                                                                                                                                                                            |
| Web | `API_INTERNAL_URL`                         | The API on the Dokploy network (e.g. `http://ajkerhisab-api:4000`). The browser never sees it.                                                                                                                                                                                                                                    |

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
- **The API container migrates as it starts** (`node dist/cli/start.js`, the image's `CMD`;
  decided 2026-12-23 because Dokploy has no step that runs before a new version takes traffic).
  It applies pending migrations and upserts reference data (the feature catalog) under a
  PostgreSQL advisory lock, so two containers never migrate at once, then starts the server in
  the same process. If a migration fails, the container exits before listening and, with the
  `start-first` update order, the old version keeps serving. `node dist/cli/migrate.js` still
  migrates alone (by hand, e.g. for a restore drill).
- **Expand → migrate → contract.** Write backward-compatible migrations: add nullable columns or
  new tables, deploy code that writes both, backfill, then remove the old shape in a later release.
  The currently running API version must keep working on the new schema.
- **Rollback limitations:** Drizzle migrations are forward-only. Rolling back the code is safe only
  if the schema change was backward compatible. Otherwise restore from backup or ship a
  corrective migration. Destructive changes (drop or rename) need a backup taken just before, and
  explicit approval.

## Release flow

Decided 2026-12-23: `develop` feeds staging and `main` feeds production (replacing the earlier
plan for a separate `production` branch).

1. Work happens on a short-lived branch from `develop` (e.g. `feat/goal-sharing`), opened as a
   pull request into `develop`. CI must pass.
2. Merge into `develop` → Dokploy staging rebuilds only the apps whose watch paths changed → the
   new API container migrates, then serves.
3. QA on staging.
4. Release: a pull request from `develop` into `main`. CI and the branch-policy check must pass.
   Dokploy production deploys from `main` the same way.

Production deployments must not bypass required checks. Configure the Dokploy production
applications to deploy only from `main`.

## Branches and protection

Only the owner has write access (no collaborators), so nobody else can push or merge: outside
contributors fork and open pull requests, which only the owner can merge. Branch rules make the
owner follow the same path. Set them in GitHub → repository **Settings → Rules → Rulesets →
New ruleset → New branch ruleset** (one ruleset per branch):

| Setting                           | `develop` ruleset                                         | `main` ruleset                                     |
| --------------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| Enforcement status                | Active                                                    | Active                                             |
| Bypass list                       | Empty (the owner follows the rules too)                   | Empty                                              |
| Target branches                   | Include by pattern: `develop`                             | Include default branch (`main`)                    |
| Restrict deletions                | On                                                        | On                                                 |
| Block force pushes                | On                                                        | On                                                 |
| Require a pull request            | On, required approvals **0** (you can't approve your own) | Same                                               |
| Require status checks to pass     | On, "Require branches to be up to date" on                | On, "Require branches to be up to date" **off** ¹  |
| Required checks (type, then pick) | the CI checks below                                       | the CI checks below **plus** the branch-policy one |

¹ Every release merge adds a merge commit to `main` that `develop` never gets, so "up to date"
on `main` would block each release until `main` is merged back into `develop`. `develop` itself
was already tested, so leave it off on `main`.

CI checks (they appear in the picker after they have run once on a pull request):
`Lint, typecheck, unit tests, build`, `Integration tests (PostgreSQL, Mailpit)`,
`End-to-end tests (Playwright)`, `Dependency and security checks`, `Docker image (marketing)`,
`Docker image (web)`, `Docker image (api)`. Branch policy (main only):
`Pull request into main comes from develop` (`.github/workflows/branch-policy.yml`; it fails any
pull request into `main` whose source isn't this repository's `develop`).

Also: **Settings → General → Pull Requests**, allow merge commits for `develop` → `main` (squash
would rewrite `develop`'s history on `main` and make the next release conflict); squash or merge
for feature branches into `develop` is a free choice. Keep **Settings → Actions → General →
Fork pull request workflows** at "Require approval for first-time contributors" (or stricter).

## Production operations checklist (Phase 7)

| Area                         | Plan                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTPS / proxy                | Dokploy Traefik with Let's Encrypt. The web app already sends HSTS (production builds); a nonce-based CSP is pending.                          |
| Logging                      | API logs structured JSON to stdout (Nest `ConsoleLogger` with `json: true`). No secrets, tokens or financial notes in logs.                    |
| Error reporting / monitoring | Tool to be decided (Q-13); must scrub PII. Use Dokploy resource monitoring for CPU, memory and disk.                                           |
| Rate limiting                | Traefik middleware per host. Application limits exist since Phase 2 (Better Auth + `/v1` throttler); MCP limits in Phase 6.                    |
| Backups                      | Scheduled `pg_dump` (Dokploy backups), encrypted and stored off-site (target: Q-06), with tested retention                                     |
| Restore                      | A restore drill into a throwaway database (never into staging) every release cycle; it must pass before launch. Steps in PRODUCTION-RUNBOOK.md |
| Volumes                      | PostgreSQL data on a persistent volume. App containers are stateless.                                                                          |

## Open items

### OpenAI plugin domain verification

For a challenge on the API host, set `OPENAI_APPS_CHALLENGE` in the Dokploy API runtime
environment to the single public token issued by the Plugins dashboard. Keep it out of
build arguments. Never use an API key, OAuth secret or password here. After an approved
deployment, check the URL shown by the portal, normally:

```sh
curl -i https://api.ajkerhisab.com/.well-known/openai-apps-challenge
```

Expect HTTP 200, `text/plain`, and the token alone. Select Verify in the portal.
If the portal specifies a different hostname, this API route alone will not serve that host.
An unset or empty variable returns 404. Whitespace in a token fails startup validation.

### Optional reviewer account

The owner approved password access for the fixed `demo@ajkerhisab.com` account only
([ADR-0011](../adr/0011-reviewer-account.md)). `REVIEWER_LOGIN_ENABLED` defaults to false on
the API; enable it only when the provisioned review account is needed. For automatic setup, supply
`REVIEWER_PASSWORD` privately at API runtime. Changing it rotates the reviewer password on restart,
ends reviewer sessions and revokes AI grants. Keep replicas and rollback settings consistent.
The alternative CLI requires temporary `REVIEWER_PROVISION_ALLOWED=true`. Neither the
development seed nor a local process may be connected to production. No new database
migration is required. See [REVIEWER-ACCOUNT.md](REVIEWER-ACCOUNT.md) for fixture, password
rotation, and exact production commands. Deployment and production provisioning still
require explicit approval; do not add a password to the normal environment examples or ZIP.

Dokploy access, VPS capacity, DNS ownership and backup target: see questions Q-04, Q-05 and Q-06 in
[IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).
