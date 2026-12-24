# Production runbook (Dokploy)

Step by step, for the first production deployment (P7-11). It follows the same pattern as
[STAGING-RUNBOOK.md](STAGING-RUNBOOK.md), which worked on 2026-12-23. Read that runbook's
lessons first; they all apply here. The owner does the clicking and decides when to go live.
Nothing here contains a secret, and none should ever be added: this repository is public.
Background and rules: [DEPLOYMENT.md](DEPLOYMENT.md).

Decided 2026-12-23: production deploys from `main` (which only takes pull requests from
`develop`); the canonical host is the apex `ajkerhisab.com`, with `www` redirecting to it;
sign-in emails go through Resend from `AjkerHisab <no-reply@ajkerhisab.com>` (the main domain;
changed from `mail.ajkerhisab.com` on 2026-12-24); email sign-in only
(Google later, by environment variables); the API migrates as it starts.

| Service   | Dokploy name (suggested) | Public host                                | Container port |
| --------- | ------------------------ | ------------------------------------------ | -------------- |
| Marketing | `marketing`              | `ajkerhisab.com` (+ `www.` → 301 redirect) | 8080           |
| Web       | `web`                    | `app.ajkerhisab.com`                       | 3001           |
| API + MCP | `api`                    | `api.ajkerhisab.com`                       | 4000           |
| Database  | `db` (PostgreSQL 18)     | none, internal only                        | 5432           |

No Mailpit or development-scenario seed users in production. The owner-approved
`demo@ajkerhisab.com` reviewer account is provisioned separately through the guarded
[reviewer runbook](REVIEWER-ACCOUNT.md), after deployment/provisioning approval.

Dokploy field names follow its documentation (December 2026). Where the UI differs, the intent
is what matters.

## 0. Go/no-go: finish these before step 1

Production holds people's real financial records. Each item below either stops the product
from working or puts that data at risk. Tick all of them, or write down why one is accepted.

- [ ] **Email works (Resend).** Section A below: the domain is verified and a sign-in email
      sent through Resend reached a real Gmail inbox (not spam) with SPF and DKIM passing.
      Without it nobody can sign in.
- [ ] **Backups and a restore drill.** Section B below: the off-site target is chosen (Q-06),
      a staging backup was restored into a throwaway database, and the restored data
      checked out.
- [ ] **Privacy policy and terms are final (Q-14).** The pages are review drafts marked "not in
      effect": the business identity, contact, providers and retention terms are missing and
      must not be invented. Someone qualified approves the text, then a pull request removes
      the draft labels and the `noindex` on those pages, and adds them to the sitemap.
- [ ] **Cloudflare decision.** Recommended: production records **DNS only** (grey cloud).
      The API trusts exactly one proxy hop (`TRUST_PROXY=1`, Traefik), so behind Cloudflare's
      proxy every visitor looks like a Cloudflare address and the rate limits share one bucket.
      Keeping the proxy needs a reviewed change first (trusted hops, firewall limited to
      Cloudflare's ranges); don't just flip it.
- [ ] **Monitoring, at least the minimum (P7-08, Q-13).** An external uptime check on
      `https://api.ajkerhisab.com/health/ready` and `https://app.ajkerhisab.com/healthz` that
      alerts you, plus Dokploy's resource monitoring. Error reporting can follow; if so, note
      that errors are only in the container logs.
- [ ] **Branch rulesets are on** for `develop` and `main` (DEPLOYMENT.md, "Branches and
      protection"), so nothing reaches production without a pull request and green CI.
- [ ] **The release is on `main`.** A pull request from `develop` into `main` is merged, CI is
      green on it, and that code has been checked on staging.
- [ ] **VPS headroom.** If production shares the staging VPS, check free memory and disk in
      Dokploy (each environment runs four containers and a database). A runaway staging build
      can slow production; a separate server avoids that.
- [ ] A password manager entry "AjkerHisab production", separate from staging.

## A. Real email (Resend)

1. Resend → Domains → Add domain: `ajkerhisab.com` (already added as of 2026-12-24).
2. Add exactly the DNS records Resend shows: the DKIM TXT record `resend._domainkey`, and the
   MX and SPF TXT records on its sending subdomain `send`. Copy names and values from Resend;
   don't retype them from memory. If a `send` record already exists with a different value
   (on 2026-12-24 `send.ajkerhisab.com` was an alias to `send.forge.rmta.net`), compare it
   with what Resend asks for and replace it if it differs. In Cloudflare, all **DNS only**.
3. Add a DMARC record (the domain had none on 2026-12-24): TXT `_dmarc` (that is
   `_dmarc.ajkerhisab.com`) = `v=DMARC1; p=none;` (monitoring only; tighten later).
4. Wait until Resend shows `ajkerhisab.com` as **Verified**. Until then Resend refuses every
   message with `550 The … domain is not verified`.
5. Test on staging first, with a throwaway key:
   - API Keys → Create `ajkerhisab-staging-test`, permission **Sending access**, domain
     `ajkerhisab.com`.
   - Staging `api` → Environment: `SMTP_URL=smtps://resend:<that key>@smtp.resend.com:465`,
     `MAIL_FROM=AjkerHisab <no-reply@ajkerhisab.com>`. Redeploy.
   - Sign in at `https://app-staging.ajkerhisab.com/sign-in` with your own Gmail address. The
     email should arrive in the inbox within a minute. In Gmail, ⋮ → Show original: SPF and
     DKIM say **PASS**.
   - If it times out, the VPS provider may block outgoing port 465: use `:2465` instead
     (also implicit TLS).
   - Put staging back on Mailpit (`SMTP_URL=smtp://mailpit:1025`, its old `MAIL_FROM`),
     redeploy, and delete the test key in Resend.
6. API Keys → Create `ajkerhisab-production`, Sending access, domain `ajkerhisab.com`.
   Copy it into the production password manager entry (it's shown once).

## B. Backups and the restore drill (P7-09)

Choose the target first (Q-06): an S3-compatible bucket in a different provider or region from
the VPS (for example Backblaze B2, Cloudflare R2, AWS S3), private, with encryption at rest.
Create an access key limited to that one bucket.

1. Dokploy → Settings → Destinations (S3): add the bucket and key; use Dokploy's **Test**.
2. Rehearse on staging (before launch production has nothing to restore):
   - Staging `db` → Backups → Create: the destination, prefix `staging/`, a schedule, then
     **Run now** (or wait for the schedule). The file appears in the bucket.
   - Create a throwaway PostgreSQL service (`postgres:18.7-alpine`, no external port) in its own
     Dokploy project, restore the file into it (Dokploy's **Restore** if your version has it;
     otherwise download the file and use `pg_restore` for a custom-format dump or `psql` for
     plain SQL), and check: `drizzle.__drizzle_migrations` has one row per migration file in
     `packages/db/migrations`, and row counts for `users`, `workspaces` and `journal_entries`
     match staging.
   - Delete the throwaway project.
3. Production `db` → Backups (after step 2 of the deployment below): prefix `production/`,
   daily at 03:00 Dhaka (`0 21 * * *` if the server runs on UTC), keep the latest **30**
   (suggested; adjust to the retention you decide for Q-06). Check that the first file arrives.
4. Never restore production data into staging: anyone with the staging Mailpit password can
   sign in as any staging user. Production restore drills always go into a throwaway database.

If your Dokploy version doesn't encrypt backup files itself, the bucket's encryption at rest
and the single-bucket key are the protection: keep that key only in Dokploy and the password
manager.

## 1. DNS

At the DNS provider for `ajkerhisab.com` (TTL 300 is fine), **DNS only** if it's Cloudflare:

| Type | Name  | Value      |
| ---- | ----- | ---------- |
| A    | `@`   | the VPS IP |
| A    | `www` | the VPS IP |
| A    | `app` | the VPS IP |
| A    | `api` | the VPS IP |

Add AAAA records only if the VPS has IPv6 and Dokploy listens on it. Explicit records take
precedence over a wildcard, so a proxied `*` record doesn't affect them. Check (each should
print the VPS IP, not Cloudflare addresses):

```bash
dig +short ajkerhisab.com www.ajkerhisab.com app.ajkerhisab.com api.ajkerhisab.com
```

## 2. Project and database

1. Dokploy → Create Project: `ajkerhisab-production`.
2. Database password: `openssl rand -hex 24` (hex, so it needs no URL escaping).
3. Create Service → Database → **Postgres**: name `db`, database `ajkerhisab`, user
   `ajkerhisab`, the password above, image `postgres:18.7-alpine`, external port **empty**.
4. Deploy. Copy the **internal** connection URL: this is `DATABASE_URL`.
5. Set up its backups now (section B, step 3).

## 3. API

1. Create Service → Application: name `api`; source GitHub, repository
   `ajkerhisab-platform`, branch **`main`**, build path `/`.
2. Build Type **Dockerfile** (choose it and **Save** before the first deploy): Dockerfile Path
   `infrastructure/docker/api.Dockerfile`, Docker Context Path `.`.
3. Watch Paths: the **API** list from [DEPLOYMENT.md](DEPLOYMENT.md#watch-paths-independent-deployments).
4. Environment. Every secret is new: never copy one from staging.

   ```dotenv
   NODE_ENV=production
   LOG_LEVEL=log
   DATABASE_URL=<internal connection URL from step 2>
   DATABASE_POOL_MAX=10
   WEB_ORIGIN=https://app.ajkerhisab.com
   API_PUBLIC_URL=https://api.ajkerhisab.com
   TRUST_PROXY=1
   BETTER_AUTH_SECRET=<openssl rand -base64 32, production only>
   SMTP_URL=smtps://resend:<ajkerhisab-production key>@smtp.resend.com:465
   MAIL_FROM=AjkerHisab <no-reply@ajkerhisab.com>
   RATE_LIMIT_PER_MINUTE=120
   ```

   Never add `DEMO_SEED_ALLOWED` here. Leave out `GOOGLE_CLIENT_*` and `CORS_ORIGINS`.
   `BETTER_AUTH_SECRET` can't be rotated casually (it signs sessions and tokens): store it well.

5. Advanced: Replicas **1** (ADR-0008); Update Config as on staging:

   ```json
   { "Parallelism": 1, "Delay": 10000000000, "FailureAction": "rollback", "Order": "start-first" }
   ```

6. Domains: `api.ajkerhisab.com`, Path `/`, Container Port `4000`, HTTPS, Let's Encrypt.
7. Deploy. Logs show `Migrations applied in … ms`, then `API listening on …`. Then
   `curl -s https://api.ajkerhisab.com/health/ready` prints
   `{"status":"ok","checks":{"database":"ok"}}`.
8. Copy the internal URL from the Traefik configuration's `servers` → `url` line (for example
   `http://ajkerhisab-api-xxxxxx:4000`): this is `API_INTERNAL_URL`.

## 4. Web

1. Create Service → Application: name `web`, same repository, branch `main`, build path `/`.
2. Build Type Dockerfile: `infrastructure/docker/web.Dockerfile`, context `.`.
3. Watch Paths: the **Web** list from DEPLOYMENT.md.
4. Build Time Arguments box:

   ```dotenv
   NEXT_PUBLIC_MARKETING_URL=https://ajkerhisab.com
   ```

   Environment (runtime), exactly the URL with no quotes or spaces:

   ```dotenv
   API_INTERNAL_URL=http://<API internal name from 3.8>:4000
   ```

5. Advanced: Replicas 1; Update Config as for the API.
6. Domain: `app.ajkerhisab.com`, Container Port `3001`, HTTPS, Let's Encrypt.
7. Deploy, then `curl -s https://app.ajkerhisab.com/healthz` prints `ok`.

## 5. Marketing

1. Create Service → Application: name `marketing`, same repository, branch `main`, build path `/`.
2. Build Type Dockerfile: `infrastructure/docker/marketing.Dockerfile`, context `.`.
3. Watch Paths: the **Marketing** list from DEPLOYMENT.md.
4. Build Time Arguments box (not the environment variables box):

   ```dotenv
   PUBLIC_SITE_URL=https://ajkerhisab.com
   PUBLIC_APP_URL=https://app.ajkerhisab.com
   PUBLIC_NOINDEX=false
   ```

5. Advanced: Update Config as above.
6. Domains: `ajkerhisab.com`, Container Port `8080`, HTTPS, Let's Encrypt; and
   `www.ajkerhisab.com`, the same.
7. Advanced → Redirects: the "Redirect to non-www" preset, **permanent**. If there's no preset:
   regex `^https?://www\.ajkerhisab\.com/(.*)` → `https://ajkerhisab.com/${1}`, permanent.
8. Deploy, then:

   ```bash
   curl -sI https://www.ajkerhisab.com/en/ | grep -i -E '^(HTTP|location)'
   # HTTP/2 301 … location: https://ajkerhisab.com/en/
   curl -s https://ajkerhisab.com/robots.txt
   # Allow, and Sitemap: https://ajkerhisab.com/sitemap-index.xml (no "Disallow: /")
   ```

## 6. Smoke test

Use your own address and delete the account at the end.

- [ ] Certificates are valid on all four hosts; `www` redirects to the apex keeping the path.
- [ ] `https://ajkerhisab.com`: Bangla home, `/en/`, calculators; "Sign in" goes to
      `app.ajkerhisab.com`. View source: canonical `https://ajkerhisab.com/…`, no `noindex`.
- [ ] Sign in at `https://app.ajkerhisab.com/sign-in`: the email arrives in your inbox from
      `no-reply@ajkerhisab.com`; the link signs you in; onboarding completes.
- [ ] Record an income and an expense; dashboard and reports match; switch to Bangla; export
      JSON and CSV.
- [ ] AI Connect: add `https://api.ajkerhisab.com/mcp` as a custom connector in Claude, approve
      it, ask for your accounts, then disconnect it on the AI Connect page; Claude loses access.
- [ ] `nc -vz -w 3 <VPS IP> 5432` fails (database not reachable from outside).
- [ ] API logs: no errors, no amounts, notes, tokens or email links.
- [ ] Redeploy the API once without changes: the site stays up; migrations are skipped.
- [ ] The uptime checks report up; the first backup file is in the bucket.
- [ ] Settings → delete your test account. Sign-in still works for a fresh address.

Then report the results so PROGRESS.md (P7-11) can be updated.

## Releases after launch

1. Changes reach `develop` by pull request and are checked on staging.
2. Open a pull request from `develop` into `main` (merge commit, not squash). Read the list of
   commits: they all go live.
3. If it contains a migration, check it's backward compatible (DEPLOYMENT.md, "Database
   migrations"); a destructive one needs a fresh backup (Backups → Run now) and your explicit
   decision first.
4. Merge. Dokploy rebuilds the apps whose watch paths changed (turn off Autodeploy on the
   production apps if you'd rather press Deploy yourself).
5. Watch the logs and the uptime checks for a few minutes.

**When something breaks:** a failed start rolls back on its own (`FailureAction: rollback`).
For a bad release that starts fine, revert the release on `develop`, check it on staging and
release again; or redeploy the previous deployment in Dokploy, but only if the release had no
migration (migrations are forward-only). Restoring the database from backup loses everything
written since that backup: last resort, and your decision.
