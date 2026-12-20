# 0008: Better Auth, sessions in PostgreSQL, same-origin BFF proxy

- **Status:** Accepted (2026-12-20). Supersedes [0006](0006-authentication.md). Chosen by the
  product owner from the options in 0006 (question Q-01).

## Context

Phase 2 needs Google sign-in, passwordless email sign-in, revocable sessions, account linking,
data export and account deletion. NestJS must stay the only enforcement point, and the web app
must not hold business rules. Later, MCP clients need an OAuth 2.1 authorization server with
scoped, revocable, workspace-bound grants. Constraints: self-hosted on one VPS, low cost, no
custom password hashing, token signing or OAuth code.

## Decision

1. **Better Auth 1.7** (`better-auth`, pinned in the pnpm catalog) runs **inside the NestJS API**,
   mounted at `/api/auth/*` before Nest's body parser (`apps/api/src/bootstrap.ts`). It uses the
   Drizzle adapter, so identity tables live in our PostgreSQL schema and migrations:
   `users`, `sessions`, `accounts`, `verifications` (UUID ids, `packages/db/src/schema/auth.ts`).
2. **Sign-in methods** follow the approved prototype:
   - **Email magic link** (Better Auth `magicLink` plugin): single use, 10-minute expiry, token
     stored hashed, 5 requests per 5 minutes. Sent over SMTP with nodemailer (Mailpit locally;
     the production provider is open question Q-12).
   - **Google** (OIDC with state and PKCE, handled by Better Auth), enabled only when
     `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Google is a trusted provider for
     account linking (it proves email ownership).
   - **No passwords.** `emailAndPassword` is disabled.
3. **Database sessions.** Every API request validates the session against PostgreSQL (no cookie
   cache), so revoking a session or deleting an account takes effect on the next request.
   Sessions last 30 days, refresh at most daily, and account deletion requires a session
   created in the last 15 minutes.
4. **Same-origin BFF proxy.** Browsers talk only to the web origin. The Next.js route handler
   `apps/web/src/app/api/[...path]/route.ts` forwards `/api/auth/*` to the API's `/api/auth/*`
   and `/api/v1/*` to `/v1/*`, using a header allowlist (`apps/web/src/lib/bff.ts`). The
   session cookie (`ajkerhisab.session_token`, `__Secure-` prefixed on HTTPS) is therefore
   first-party to `app.ajkerhisab.com`, `HttpOnly`, `SameSite=Lax`. Better Auth's `baseURL`
   is the web origin, so emailed links and OAuth callbacks point at `app.ajkerhisab.com`.
   This resolves the cross-subdomain cookie question in SECURITY.md §5.
5. **Authorization stays in NestJS.** A global `SessionGuard` resolves the Better Auth session
   for every route unless it is marked `@Public()`. `WorkspaceGuard`, `@RequirePermission` and
   `FeatureGuard` do the rest (SECURITY.md §4). Better Auth knows nothing about workspaces.
6. **Endpoints we replace.** These Better Auth endpoints are disabled (`disabledPaths`):
   `list-sessions` and `revoke-session(s)`, which return the raw tokens of every session to
   browser JavaScript, and `update-user`. Our `/v1/me/sessions` lists sessions by id only, and
   `/v1/me` updates the profile with validation and an audit record.
7. **CSRF.** Better Auth checks the Origin header on its own cookie-bearing requests. We set
   `disableOriginCheck: false` explicitly, because Better Auth otherwise skips the check when
   `NODE_ENV=test` and the tests must exercise production behaviour. `/v1` writes are protected
   by `OriginGuard` (trusted Origin or Referer, and `Sec-Fetch-Site` not `cross-site`).
8. **MCP later.** Better Auth's OAuth provider plugin (`@better-auth/oauth-provider`) is the
   first candidate for the MCP authorization server (Phase 6). It must be validated against
   the MCP authorization spec before it is adopted. That will be a separate ADR.
9. **Telemetry is off** (`telemetry.enabled: false`).

## Consequences

- One backend owns identity and authorization; the web app holds no secrets except
  `API_INTERNAL_URL`.
- Better Auth's rate limiter uses in-memory storage, which is correct only while **one API
  instance** runs (true for V1). Before scaling out, move it to the database or Redis.
- Upgrading Better Auth can change table columns. Review its schema changes, then run
  `pnpm db:generate` and review the SQL, as for any schema change.
- `sessions.ip_address` and `user_agent` are stored by Better Auth. They are never returned by
  `/v1` endpoints or included in data exports. Retention is open (DATABASE.md §9).
- Google sign-in is implemented but **cannot be verified end to end** until OAuth credentials
  exist. Integration and e2e tests cover the email link flow.
