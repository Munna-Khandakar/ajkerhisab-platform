# AjkerHisab — Security Architecture

> Status: Phase 0 design. Nothing here is implemented yet except where [FEATURE-MATRIX.md](../product/FEATURE-MATRIX.md) says so.
> Financial data is sensitive personal data. Default to deny, keep data to a minimum, and audit everything.

## 1. Assets

| Asset                                          | Sensitivity                      |
| ---------------------------------------------- | -------------------------------- |
| Journal entries, balances, notes, payees       | High                             |
| Identity (email, name), sessions, OAuth tokens | High                             |
| Audit log                                      | Medium–high (integrity critical) |
| Tax scenarios, budgets, goals                  | High                             |
| Feature interest, preferences                  | Low                              |
| Backups                                        | High (contain everything)        |

## 2. Threat model (STRIDE summary)

| Threat                 | Example                                                                            | Primary controls                                                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Spoofing               | Stolen session cookie, forged OAuth client                                         | httpOnly + Secure + SameSite cookies, session rotation, server-side sessions, PKCE, redirect URI allow-list, client metadata shown as unverified                                     |
| Tampering              | Editing another workspace's entry (IDOR), altering posted history                  | Workspace scoping on every query, composite FKs, immutable posted lines (DB triggers), reversal-only corrections                                                                     |
| Repudiation            | "I didn't record that transaction"                                                 | Append-only audit events with actor, grant and source                                                                                                                                |
| Information disclosure | Cross-workspace read, verbose logs, cached authenticated pages, public build leaks | Tenant guard + RLS evaluation, log redaction, `Cache-Control: private, no-store` on authenticated responses, no shared caches for user data, static marketing build without API data |
| Denial of service      | Login brute force, MCP tool flooding, large CSV                                    | Rate limits per IP/user/grant, body size limits, CSV row limits, pagination caps                                                                                                     |
| Elevation of privilege | AI client editing or deleting records, member acting as owner                      | Scope checks per tool, no edit/reverse/delete tools, permission checks per action                                                                                                    |

## 3. Tenant isolation

1. **Workspace resolved server-side.** A `workspaceId` from a URL or body is only a _request_. The `WorkspaceGuard` loads the membership for `(user, workspace)` and attaches a `WorkspaceContext`. With no membership, the guard returns 404 (to avoid confirming the workspace exists).
2. **Repository discipline.** Every tenant repository method takes the `WorkspaceContext` and always filters `workspace_id`. There is no unscoped repository method for tenant tables.
3. **Composite foreign keys** `(workspace_id, id)`, so cross-workspace references fail at the database (see [DATABASE.md](DATABASE.md)).
4. **RLS deferred for V1** ([ADR-0009](../adr/0009-row-level-security.md), accepted): isolation is enforced in the application layer and proven by a cross-workspace leakage test for every data endpoint.
5. **No cross-workspace sharing** in V1. Future sharing needs explicit, directional grants.
6. **Caching:** Next.js must never put authenticated data in shared caches (`"use cache"` only on user-independent data; authenticated fetches use `no-store`). CDN or proxy caches are bypassed for `app.` and `api.` authenticated paths.

## 4. Authorization pipeline (every protected REST call and MCP tool)

```
authenticate (session or OAuth access token)
  → resolve workspace + membership       (404 if none)
  → check permission for action          (403 PERMISSION_DENIED)
  → check feature availability           (403 FEATURE_UNAVAILABLE)
  → [MCP only] check grant status + scope (403 INSUFFICIENT_SCOPE / 401 if revoked/expired, or if the token predates the grant)
  → validate input with Zod contract     (400 VALIDATION_FAILED)
  → domain service (same for REST and MCP)
  → audit event
```

Implemented (Phase 2) as Nest guards: global `ThrottlerGuard` → `OriginGuard` (CSRF) → `SessionGuard` (opt out with `@Public()`), then per route `WorkspaceGuard` + `@RequirePermission('features.manage')` and `FeatureGuard` + `@RequireFeature('personal-finance')`. A workspace route without `@RequirePermission` fails closed. Permissions are defined in `apps/api/src/modules/workspaces/permissions.ts`.

## 5. Authentication and sessions (Phase 2: Better Auth, [ADR-0008](../adr/0008-better-auth-and-bff.md))

| Control         | Requirement                                                                                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Solution        | Established library or service. No custom password hashing, token signing or OAuth flows.                                                                                                                        |
| Google          | OIDC with PKCE and state. Accept only verified emails.                                                                                                                                                           |
| Email           | Magic link or OTP: single-use, short-lived, hashed at rest, rate-limited                                                                                                                                         |
| Session cookie  | `ajkerhisab.session_token` (`__Secure-` prefix on HTTPS), `HttpOnly`, `Secure` on HTTPS, `SameSite=Lax`, path `/`; server-side session record so revocation works                                                |
| Rotation        | New session ID at login and privilege change (prevents session fixation)                                                                                                                                         |
| Revocation      | User can revoke any session. Logout deletes the server session. Account deletion revokes everything.                                                                                                             |
| Cross-subdomain | Decided: the web app proxies `/api/auth/*` and `/api/v1/*` to the API (same-origin BFF), so the cookie lives on `app.` only. The proxy forwards an allowlist of headers and only the last `X-Forwarded-For` hop. |
| Sensitive acts  | Account deletion requires a session created within 15 minutes and the account email typed back.                                                                                                                  |
| Rate limits     | Better Auth: 60 req/min per IP, magic-link 5 per 5 min, social sign-in 10/min (in-memory: single API instance). `/v1`: `RATE_LIMIT_PER_MINUTE` (default 120).                                                    |

## 6. CSRF, CORS and headers

| Control | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSRF    | Implemented: `SameSite=Lax` cookies, plus strict Origin validation on every cookie-authenticated write (Better Auth's own check for `/api/auth`, `OriginGuard` for `/v1`: trusted Origin or Referer required, `Sec-Fetch-Site: cross-site` rejected). GET is never state-changing. Bearer-token (MCP) requests are CSRF-exempt by nature.                                                                                                                                                                              |
| CORS    | Allow-list: `https://app.ajkerhisab.com` (plus staging and localhost in dev). Credentials only for allow-listed origins. No wildcard. `/mcp` allows the origins needed by verified clients only after the spike.                                                                                                                                                                                                                                                                                                       |
| Headers | Implemented: API `helmet` defaults; web `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Strict-Transport-Security` (production builds). **Pending:** nonce-based `Content-Security-Policy` for Next.js (needs per-request nonces; Phase 7).                                                                                                                                                                                                 |
| Input   | Zod validation at every boundary. Parameterized queries only (Drizzle). No raw SQL string building with user input.                                                                                                                                                                                                                                                                                                                                                                                                    |
| Output  | React escaping. No `dangerouslySetInnerHTML` with user data. CSV export neutralizes formula injection (prefix `=`, `+`, `-`, `@` with `'`).                                                                                                                                                                                                                                                                                                                                                                            |
| Uploads | V1 CSV only: size and row limits, MIME and extension check, parsed in memory, never stored as executable. Implemented (P3-13): 1 MiB and 1,000 rows, `text/csv` only, strict UTF-8; `.csv` is checked in the browser. Previews keep the cells (as JSON text) for at most 24 hours: commit clears them, an hourly sweep deletes expired previews in every workspace, and a workspace keeps at most 5 open previews (a new one replaces the oldest). Attachments later need malware scanning and private object storage. |

## 7. Logging and redaction

- Structured JSON logs with request ID, user ID (opaque), workspace ID, route and status.
- **Never log:** passwords, tokens, cookies, OAuth codes, `Authorization` headers, transaction descriptions, notes, payee names, amounts tied to identities, CSV contents or tax inputs.
- A redaction allow-list in the logger serializer: unknown body fields are dropped, not logged.
- Unexpected errors are logged without their message (`common/safe-error.ts`): a failed query's message is the SQL and every parameter, and a PostgreSQL or conversion error quotes the offending value. The log keeps the request id, method and path, the error class, the PostgreSQL code, constraint, table and column, and the stack frames. Forged paging cursors are refused with 400 before they reach SQL.
- Error reporting (to be chosen) gets the same scrubbing and PII stripping.
- Public calculator inputs aren't sent to logs or analytics.

## 8. Audit log

- Append-only `audit_events`, enforced by a database trigger that rejects UPDATE, DELETE and TRUNCATE (migration `0002`). The only exception is account deletion, which sets `ajkerhisab.audit_erasure = 'on'` for its own transaction so the user's data can be erased. (Separate DB roles are a Phase 7 hardening item.)
- Metadata passes through `redact()` (`apps/api/src/common/redact.ts`) before insert: keys that look like secrets, tokens, notes, descriptions, IPs or user agents are replaced with `[redacted]`; depth and size are bounded.
- Covers: sign-in and sign-out, session revoke, workspace and feature changes, every financial write (post, reverse, refund, import commit, AI-recorded transactions), OAuth consent, deny, revoke and expiry, data export, account deletion.
- Metadata holds IDs and the changed field names, not sensitive values.

## 9. MCP / AI client authorization (see [MCP.md](MCP.md))

- **Login ≠ AI authorization.** A Google session never authorizes an MCP client. Each client needs an OAuth grant with explicit consent for one workspace and specific scopes.
- Tokens are audience-bound to `https://api.ajkerhisab.com/mcp`. Short-lived access tokens. Refresh tokens rotate. Only hashes are stored.
- Scopes are least-privilege. There is no "all data" or SQL tool.
- External clients can record new transactions only with `transactions:write`; they can't edit, reverse or delete any (decided 2026-12-23).
- Revocation or expiry → immediate 401.
- Per-grant rate limits and response size caps. Every call is audited in `audit_events` with its result (P6-06), without arguments or results.

## 10. Data lifecycle

| Action           | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Export           | Authenticated, rate-limited (5 per minute), audited with its format. JSON or a ZIP of CSV files, generated on request, `Cache-Control: no-store`. No tokens, passwords or IP addresses. Financial records (ledger, budgets, goals, bills, debts) only for workspaces the user owns; other memberships list the workspace and role only.                                                                                                                                                                                                                                                                                                                  |
| Account deletion | Re-authentication required. Revoke sessions and grants. Delete workspaces the user solely owns, with all their data and audit history, and the user's own events outside any workspace. Leaves one anonymous `user.deleted` audit entry (time and request id only). A workspace with another owner stays with its history: its `created_by_user_id` becomes null (FK `on delete set null`, migration 0022), and its events stay with the actor set to null. Deleting a solely owned workspace that has other members doesn't tell them (latent until invitations exist). Legally required records and the backup window: retention policy to be defined. |
| Backups          | Deleted data ages out of backups per the retention window. Document it in the privacy policy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## 11. Infrastructure

| Control      | Rule                                                                                                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network      | PostgreSQL on the private Docker network only. Never published publicly. Dev ports bind to `127.0.0.1`.                                                                                       |
| Secrets      | Dokploy environment secrets. `.env` files gitignored. `.env.example` lists names only. Separate secrets per environment. Server-only variables are never prefixed `NEXT_PUBLIC_` / `PUBLIC_`. |
| Environments | Local, CI, staging and production fully separated (DBs, OAuth clients, secrets). CI and local never use production credentials.                                                               |
| Containers   | Non-root users, minimal images, health checks, read-only FS where practical                                                                                                                   |
| Dependencies | Lockfile, `pnpm audit` in CI, Dependabot or Renovate, pinned versions                                                                                                                         |
| Backups      | Automated `pg_dump` or WAL-based, **encrypted before leaving the VPS** (e.g. age/GPG or restic), off-site target (to be decided), restore tested at least quarterly and before launch         |
| TLS          | HTTPS everywhere via the reverse proxy (Traefik under Dokploy). HSTS.                                                                                                                         |

## 12. Security testing (required before launch)

| Test                                                                                                                                                                                        | Type                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Cross-workspace leakage:** for every REST endpoint and MCP tool, user A with workspace A attempts to read and write resources of workspace B by ID → 404/403, and no data in the response | Integration (generated from the route list so new endpoints can't be missed) |
| IDOR on nested resources (entry lines, grants, import batches)                                                                                                                              | Integration                                                                  |
| Permission matrix (owner, viewer)                                                                                                                                                           | Integration                                                                  |
| Feature-disabled enforcement (REST + MCP)                                                                                                                                                   | Integration                                                                  |
| MCP: missing scope, revoked grant, expired grant, wrong audience token, recording into another workspace                                                                                    | Integration                                                                  |
| CSRF rejection without token or with bad origin                                                                                                                                             | Integration                                                                  |
| Session fixation and revocation                                                                                                                                                             | Integration/E2E                                                              |
| Rate limiting                                                                                                                                                                               | Integration                                                                  |
| Log redaction (assert no sensitive fields in captured logs)                                                                                                                                 | Unit/integration                                                             |
| Security headers and CSP                                                                                                                                                                    | E2E                                                                          |
| Dependency audit                                                                                                                                                                            | CI                                                                           |
| Backup restore drill                                                                                                                                                                        | Operational                                                                  |

MCP rows covered so far (P6-07, 2026-12-23): `apps/api/test/mcp-security.e2e-spec.ts` (tokens: wrong audience, tampered or unsigned, expired, refresh or session token as bearer; grants: revoked with refresh refused, idle-expired, narrowed in the grant record, account deleted, an ended grant's tokens refused after the application reconnects; no edit/reverse/delete tool; no argument picks the workspace; Personal Finance and AI Connect kill switches for REST, MCP and the tool explorer; no token, note or amount in logs or the audit trail), `mcp.e2e-spec.ts` (missing scope, rate limits, cross-workspace reads and writes for every tool, oversized and invalid input, browser session refused), `ai-connect.e2e-spec.ts` (consent, closed Better Auth endpoints) and `mcp-options.spec.ts` (no browser origins in production). The generated cross-workspace test over every REST route and the rest of this table remain for P7-07.
