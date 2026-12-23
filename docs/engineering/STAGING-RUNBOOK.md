# Staging runbook (Dokploy)

Step by step, for the first staging deployment (P7-10). The person with Dokploy and DNS access
does the clicking; nothing here contains a secret, and none should ever be added (this
repository is public). Background and rules: [DEPLOYMENT.md](DEPLOYMENT.md).

Decided 2026-12-23: staging first; flat hostnames below, DNS only; sign-in emails go to a
password-protected Mailpit inbox on staging (Resend comes before production, see the end);
email sign-in only (Google later, by environment variables); the API migrates as it starts.

| Service   | Dokploy name (suggested) | Public host                   | Container port                 |
| --------- | ------------------------ | ----------------------------- | ------------------------------ |
| Marketing | `marketing`              | `staging.ajkerhisab.com`      | 8080                           |
| Web       | `web`                    | `app-staging.ajkerhisab.com`  | 3001                           |
| API + MCP | `api`                    | `api-staging.ajkerhisab.com`  | 4000                           |
| Database  | `db` (PostgreSQL 18)     | none, internal only           | 5432                           |
| Mailpit   | `mailpit`                | `mail-staging.ajkerhisab.com` | 8025 (SMTP 1025 internal only) |

Dokploy field names below follow its documentation (December 2026). Where the UI differs, the
intent is what matters.

## 0. Before you start

- [ ] CI is green on the `develop` commit you are deploying (staging deploys from `develop`
      since 2026-12-23; `main` is for production).
- [ ] Dokploy is connected to GitHub (Settings → Git → GitHub) and the app can see
      `Munna-Khandakar/ajkerhisab-platform`. With the GitHub provider, watch paths work without
      extra setup.
- [ ] The VPS firewall allows only 22 (SSH), 80 and 443 in, plus however you reach the Dokploy
      dashboard. Never 5432.
- [ ] A password manager entry for "AjkerHisab staging" to hold the secrets you generate below.

## 1. DNS

At the DNS provider for `ajkerhisab.com`, add (TTL 300 is fine):

| Type | Name           | Value      |
| ---- | -------------- | ---------- |
| A    | `staging`      | the VPS IP |
| A    | `app-staging`  | the VPS IP |
| A    | `api-staging`  | the VPS IP |
| A    | `mail-staging` | the VPS IP |

Add AAAA records too only if the VPS has IPv6 and Dokploy listens on it. If the DNS provider is
Cloudflare, set all three to **DNS only** (grey cloud): the API counts exactly one proxy hop
(`TRUST_PROXY=1`, Traefik), and Traefik's Let's Encrypt certificates are served directly.
The names are flat (`app-staging`, not `app.staging`; decided 2026-12-23) so they stay one
level below `ajkerhisab.com`, which wildcard certificates such as Cloudflare's cover.

Check before going on (each should print the VPS IP):

```bash
dig +short staging.ajkerhisab.com app-staging.ajkerhisab.com api-staging.ajkerhisab.com mail-staging.ajkerhisab.com
```

## 2. Project and database

1. Dokploy → Create Project: `ajkerhisab-staging`.
2. Generate the database password, hex so it needs no URL escaping:
   `openssl rand -hex 24`.
3. Create Service → Database → **Postgres**:
   - Name `db`; Database Name `ajkerhisab`; Database User `ajkerhisab`; the password above.
   - Docker image `postgres:18.7-alpine` (the version local development and CI use). If the
     create form has no image field, set it under the database's Advanced → Custom Docker
     Image before the first deploy.
   - Leave the external port **empty** (never published).
4. Deploy it. On its page, copy the **internal** connection URL (host is the service's internal
   name). It looks like `postgresql://ajkerhisab:<password>@<internal-host>:5432/ajkerhisab`.
   This is `DATABASE_URL`.

## 3. Mailpit (staging inbox for sign-in emails)

Every sign-in link lands in this inbox, so whoever can open it can sign in as any staging user:
it **must** have a password, and its SMTP port is never given a domain.

1. Create Service → Application: name `mailpit`, source **Docker image**
   `axllent/mailpit:v1.35.1` (the version local development uses).
2. Environment (generate the password with `openssl rand -hex 16`, keep it in the password
   manager):

   ```dotenv
   MP_UI_AUTH=staging:<password>
   ```

3. Domains → Add Domain: Host `mail-staging.ajkerhisab.com`, Container Port `8025` (the inbox
   page), HTTPS on, Let's Encrypt. No domain for port 1025.
4. Deploy. Opening `https://mail-staging.ajkerhisab.com` asks for the user `staging` and the
   password.
5. Note its internal name (see 4.9 for where to find it): the API sends to
   `smtp://<mailpit internal name>:1025`.

Messages are kept in memory, so the inbox empties when Mailpit restarts.

## 4. API

1. Create Service → Application: name `api`.
2. Source: provider GitHub, repository `ajkerhisab-platform`, branch `develop`, build path `/`.
3. Build Type **Dockerfile** (new apps start on Nixpacks, which fails with "No start command
   could be found": choose Dockerfile and **Save** that section before deploying):
   - Dockerfile Path `infrastructure/docker/api.Dockerfile`
   - Docker Context Path `.`
   - Docker Build Stage: leave empty.
4. Watch Paths: paste the **API** list from [DEPLOYMENT.md](DEPLOYMENT.md#watch-paths-independent-deployments).
5. Environment (Environment tab; generate the secret with `openssl rand -base64 32`):

   ```dotenv
   NODE_ENV=production
   LOG_LEVEL=log
   DATABASE_URL=<internal connection URL from step 2>
   DATABASE_POOL_MAX=10
   WEB_ORIGIN=https://app-staging.ajkerhisab.com
   API_PUBLIC_URL=https://api-staging.ajkerhisab.com
   TRUST_PROXY=1
   BETTER_AUTH_SECRET=<openssl rand -base64 32, staging only>
   SMTP_URL=smtp://<mailpit internal name from step 3>:1025
   MAIL_FROM=AjkerHisab <no-reply@staging.ajkerhisab.com>
   RATE_LIMIT_PER_MINUTE=120
   ```

   Leave out `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (email sign-in only for now) and
   `CORS_ORIGINS` (the web app uses its same-origin proxy).

6. Advanced → Cluster Settings: Replicas **1** (until Better Auth's rate-limit storage moves
   off memory, ADR-0008). Swarm Settings → Update Config:

   ```json
   { "Parallelism": 1, "Delay": 10000000000, "FailureAction": "rollback", "Order": "start-first" }
   ```

   Leave Health Check empty: the image's own `HEALTHCHECK` (`/health/live`) is used.
   `start-first` keeps the old container serving while the new one migrates and starts.

7. Domains → Add Domain: Host `api-staging.ajkerhisab.com`, Path `/`, Container Port `4000`,
   HTTPS on, Certificate Provider **Let's Encrypt**.
8. Deploy. In the logs expect `Migrations applied in … ms`, then `API listening on
http://0.0.0.0:4000`. Then:

   ```bash
   curl -s https://api-staging.ajkerhisab.com/health/ready
   # {"status":"ok","checks":{"database":"ok"}}
   ```

9. Copy the API's internal name: the host in the `servers` → `url` line of the app's Traefik
   configuration, for example `http://ajker-hisab-api-93y9cj:4000` (Dokploy adds a random
   suffix to the app name). That whole URL is `API_INTERNAL_URL`.

## 5. Web

1. Create Service → Application: name `web`, same repository, branch and build path.
2. Build Type Dockerfile: Dockerfile Path `infrastructure/docker/web.Dockerfile`, Docker
   Context Path `.`.
3. Watch Paths: the **Web** list from DEPLOYMENT.md.
4. Environment tab → Build Time Arguments (public, baked into the JavaScript):

   ```dotenv
   NEXT_PUBLIC_MARKETING_URL=https://staging.ajkerhisab.com
   ```

   Environment (runtime):

   ```dotenv
   API_INTERNAL_URL=http://<API internal name from 4.9>:4000
   ```

   Exactly the URL, no quotes or spaces: an invalid value makes every `/api/*` request fail
   with an empty 500.

5. Advanced: Replicas 1; Update Config as for the API.
6. Domain: `app-staging.ajkerhisab.com`, Container Port `3001`, HTTPS, Let's Encrypt.
7. Deploy, then `curl -s https://app-staging.ajkerhisab.com/healthz` prints `ok`.

## 6. Marketing

1. Create Service → Application: name `marketing`, same repository, branch and build path.
2. Build Type Dockerfile: Dockerfile Path `infrastructure/docker/marketing.Dockerfile`, Docker
   Context Path `.`.
3. Watch Paths: the **Marketing** list from DEPLOYMENT.md.
4. Environment tab → the **Build Time Arguments** box, not the environment variables box (no
   runtime environment needed). Values typed in the wrong box are ignored and the site is built
   with the production defaults (canonical `ajkerhisab.com`, links to `app.ajkerhisab.com`):

   ```dotenv
   PUBLIC_SITE_URL=https://staging.ajkerhisab.com
   PUBLIC_APP_URL=https://app-staging.ajkerhisab.com
   PUBLIC_NOINDEX=true
   ```

   `PUBLIC_NOINDEX=true` keeps staging out of search engines (every page `noindex`,
   `robots.txt` disallows all). Never set it on production.

5. Advanced: Update Config as above.
6. Domain: `staging.ajkerhisab.com`, Container Port `8080`, HTTPS, Let's Encrypt.
7. Deploy (a rebuild: build arguments only apply when the image is built), then
   `curl -s https://staging.ajkerhisab.com/robots.txt` ends with `Disallow: /`.

## 7. Smoke test

- [ ] `https://api-staging.ajkerhisab.com/health/ready` is ok; certificates valid on all three hosts.
- [ ] `https://staging.ajkerhisab.com`: loads in Bangla and at `/en/`; "Sign in" goes to the
      staging app; calculators work.
- [ ] `https://app-staging.ajkerhisab.com/sign-in`: sign in with any address; the email
      appears in `https://mail-staging.ajkerhisab.com`; its link signs you in; onboarding
      completes.
- [ ] `https://mail-staging.ajkerhisab.com` refuses to open without the password.
- [ ] Record an income and an expense; the dashboard and reports reflect them; switch to
      Bangla; export your data (JSON and CSV).
- [ ] The database isn't reachable from outside: `nc -vz -w 3 <VPS IP> 5432` fails.
- [ ] API logs show no errors and no amounts, notes or tokens.
- [ ] Redeploy the API once (no code change): the site stays up during the switch and the logs
      show migrations skipped quickly.

Then report the results so PROGRESS.md (P7-10) can be updated. The live Claude and ChatGPT
connector tests (MCP at `https://api-staging.ajkerhisab.com/mcp`) come next.

## Demo users (optional)

Staging starts empty. To load the synthetic demo users (the same as local development):

1. `api` → Environment: add `DEMO_SEED_ALLOWED=true` and redeploy. Only ever on staging.
2. `api` → Terminal: `node dist/cli/seed.js --staging`. It refuses without the flag, without the
   variable, or when `WEB_ORIGIN` isn't a staging host, so it can never run on production.
   Running it again leaves existing demo users as they are.
3. Sign in at `https://app-staging.ajkerhisab.com/sign-in` as:
   - `salaried@example.test`: a salaried employee in Dhaka, 6 accounts and six months of
     history up to today (budgets, goals, recurring, bills, debts);
   - `new.user@example.test`: onboarded in Bangla, no data yet.

   The link arrives in `https://mail-staging.ajkerhisab.com`. Anyone with the Mailpit password
   can sign in as them; all their data is made up.

## Known issues (staging)

- **Cloudflare's proxy is still on** for the staging hosts (as of 2026-12-23 the records answer
  with Cloudflare addresses, likely through a proxied wildcard `*` record). Everything works,
  but the apps see Cloudflare's addresses instead of visitors', which weakens the rate limits,
  and Cloudflare adds its own rules to `robots.txt` (pages stay `noindex`). Accepted for
  staging; production needs a decision: DNS only, or keep the proxy and read Cloudflare's
  `CF-Connecting-IP` with the firewall limited to Cloudflare's ranges.

## Before production: real email (Resend)

Staging uses Mailpit, so real delivery (Resend, spam folders, SPF/DKIM) is still untested.
Set this up and try it (for example on staging, temporarily) before the production deploy:

1. Resend → Domains → Add domain: `mail.ajkerhisab.com`.
2. Add exactly the DNS records Resend shows (MX and SPF TXT for its sending subdomain, the DKIM
   TXT record). Copy names and values from Resend; don't retype them from memory.
3. Add a DMARC record if the domain has none: TXT `_dmarc.mail.ajkerhisab.com` =
   `v=DMARC1; p=none;` (monitoring only; tighten later).
4. Wait until Resend shows the domain as **Verified**.
5. API Keys → Create: name `ajkerhisab-production`, permission **Sending access**, domain
   `mail.ajkerhisab.com`. Copy it into the password manager (it's shown once).

The SMTP URL is then `smtps://resend:<API key>@smtp.resend.com:465`. Some VPS providers block
outgoing port 465 on new servers; if sign-in emails time out, use port `2465` instead (also
implicit TLS).

Production sends from `MAIL_FROM=AjkerHisab <no-reply@mail.ajkerhisab.com>`.

## Not covered yet

- **Deploys don't wait for CI** on a direct push. Since 2026-12-23 `develop` only takes pull
  requests whose CI checks passed, so a merge has already been tested; Dokploy still builds
  without checking CI itself. Option if that's not enough: turn off Dokploy auto-deploy and
  have CI call each app's deploy webhook (a CI change, needs a go-ahead).
- **Backups** (P7-09): pick the off-site target (Q-06), set the database's scheduled backups
  to it, and rehearse a restore before production.
- **Monitoring and error reporting** (P7-08, Q-13).
- **Production** (P7-11): a separate Dokploy project, its own database, secrets, Resend key and
  hostnames; deployed only with explicit approval.
