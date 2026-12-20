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
| Repudiation            | "I didn't approve that AI draft"                                                   | Append-only audit events with actor, grant and source                                                                                                                                |
| Information disclosure | Cross-workspace read, verbose logs, cached authenticated pages, public build leaks | Tenant guard + RLS evaluation, log redaction, `Cache-Control: private, no-store` on authenticated responses, no shared caches for user data, static marketing build without API data |
| Denial of service      | Login brute force, MCP tool flooding, large CSV                                    | Rate limits per IP/user/grant, body size limits, CSV row limits, pagination caps                                                                                                     |
| Elevation of privilege | AI client approving its own draft, member acting as owner                          | Scope checks per tool, draft approval only via user session, permission checks per action                                                                                            |

## 3. Tenant isolation

1. **Workspace resolved server-side.** A `workspaceId` from a URL or body is only a _request_. The `WorkspaceGuard` loads the membership for `(user, workspace)` and attaches a `WorkspaceContext`. With no membership, the guard returns 404 (to avoid confirming the workspace exists).
2. **Repository discipline.** Every tenant repository method takes the `WorkspaceContext` and always filters `workspace_id`. There is no unscoped repository method for tenant tables.
3. **Composite foreign keys** `(workspace_id, id)`, so cross-workspace references fail at the database (see [DATABASE.md](DATABASE.md)).
4. **RLS (evaluate in Phase 2/3)** as a second layer, with a runtime DB role that lacks BYPASSRLS.
5. **No cross-workspace sharing** in V1. Future sharing needs explicit, directional grants.
6. **Caching:** Next.js must never put authenticated data in shared caches (`"use cache"` only on user-independent data; authenticated fetches use `no-store`). CDN or proxy caches are bypassed for `app.` and `api.` authenticated paths.

## 4. Authorization pipeline (every protected REST call and MCP tool)

```
authenticate (session or OAuth access token)
  → resolve workspace + membership       (404 if none)
  → check permission for action          (403 PERMISSION_DENIED)
  → check feature availability           (403 FEATURE_UNAVAILABLE)
  → [MCP only] check grant status + scope (403 INSUFFICIENT_SCOPE / 401 if revoked/expired)
  → validate input with Zod contract     (400 VALIDATION_FAILED)
  → domain service (same for REST and MCP)
  → audit event
```

Implemented as Nest guards and decorators (`@RequirePermission('transactions:write')`, `@RequireFeature('personal_finance')`), applied by default. A route must explicitly opt out with `@Public()`.

## 5. Authentication and sessions (Phase 2; provider decided by ADR)

| Control         | Requirement                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Solution        | Established library or service. No custom password hashing, token signing or OAuth flows.                                                                                             |
| Google          | OIDC with PKCE and state. Accept only verified emails.                                                                                                                                |
| Email           | Magic link or OTP: single-use, short-lived, hashed at rest, rate-limited                                                                                                              |
| Session cookie  | `__Host-` prefix where possible, `HttpOnly`, `Secure`, `SameSite=Lax`, server-side session record so revocation works                                                                 |
| Rotation        | New session ID at login and privilege change (prevents session fixation)                                                                                                              |
| Revocation      | User can revoke any session. Logout deletes the server session. Account deletion revokes everything.                                                                                  |
| Cross-subdomain | Cookie scope decision is pending (`app.` vs `api.`): either the BFF proxies API calls (cookie on `app.` only) or the cookie is set on `.ajkerhisab.com`. Document it in the auth ADR. |

## 6. CSRF, CORS and headers

| Control | Rule                                                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CSRF    | Cookie-authenticated state-changing requests require a CSRF token (double-submit or synchronizer) **or** strict Origin/`Sec-Fetch-Site` validation. GET is never state-changing. Bearer-token (MCP) requests are CSRF-exempt by nature.                      |
| CORS    | Allow-list: `https://app.ajkerhisab.com` (plus staging and localhost in dev). Credentials only for allow-listed origins. No wildcard. `/mcp` allows the origins needed by verified clients only after the spike.                                             |
| Headers | `Strict-Transport-Security`, `Content-Security-Policy` (nonce-based for Next.js), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `frame-ancestors 'none'` (except where embedding is intended) |
| Input   | Zod validation at every boundary. Parameterized queries only (Drizzle). No raw SQL string building with user input.                                                                                                                                          |
| Output  | React escaping. No `dangerouslySetInnerHTML` with user data. CSV export neutralizes formula injection (prefix `=`, `+`, `-`, `@` with `'`).                                                                                                                  |
| Uploads | V1 CSV only: size and row limits, MIME and extension check, parsed in memory, never stored as executable. Attachments later need malware scanning and private object storage.                                                                                |

## 7. Logging and redaction

- Structured JSON logs with request ID, user ID (opaque), workspace ID, route and status.
- **Never log:** passwords, tokens, cookies, OAuth codes, `Authorization` headers, transaction descriptions, notes, payee names, amounts tied to identities, CSV contents or tax inputs.
- A redaction allow-list in the logger serializer: unknown body fields are dropped, not logged.
- Error reporting (to be chosen) gets the same scrubbing and PII stripping.
- Public calculator inputs aren't sent to logs or analytics.

## 8. Audit log

- Append-only `audit_events`. The runtime DB role has INSERT and SELECT only.
- Covers: sign-in and sign-out, session revoke, workspace and feature changes, every financial write (post, reverse, refund, import commit, draft approve and reject), OAuth consent, deny, revoke and expiry, data export, account deletion.
- Metadata holds IDs and the changed field names, not sensitive values.

## 9. MCP / AI client authorization (see [MCP.md](MCP.md))

- **Login ≠ AI authorization.** A Google session never authorizes an MCP client. Each client needs an OAuth grant with explicit consent for one workspace and specific scopes.
- Tokens are audience-bound to `https://api.ajkerhisab.com/mcp`. Short-lived access tokens. Refresh tokens rotate. Only hashes are stored.
- Scopes are least-privilege. There is no "all data" or SQL tool.
- External clients can't post, edit or delete transactions, and can't approve drafts.
- Revocation or expiry → immediate 401 and pending drafts cancelled.
- Per-grant rate limits and response size caps. Every call is logged in `mcp_activity`.

## 10. Data lifecycle

| Action           | Rule                                                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Export           | Authenticated, rate-limited, audited. Generated on request and not cached publicly.                                                                                                      |
| Account deletion | Re-authentication required. Revoke sessions and grants. Delete workspaces the user solely owns. Remove PII. Keep only legally required minimal records (retention policy to be defined). |
| Backups          | Deleted data ages out of backups per the retention window. Document it in the privacy policy.                                                                                            |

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
| IDOR on nested resources (entry lines, drafts, grants, import batches)                                                                                                                      | Integration                                                                  |
| Permission matrix (owner, viewer)                                                                                                                                                           | Integration                                                                  |
| Feature-disabled enforcement (REST + MCP)                                                                                                                                                   | Integration                                                                  |
| MCP: missing scope, revoked grant, expired grant, wrong audience token, draft self-approval attempt                                                                                         | Integration                                                                  |
| CSRF rejection without token or with bad origin                                                                                                                                             | Integration                                                                  |
| Session fixation and revocation                                                                                                                                                             | Integration/E2E                                                              |
| Rate limiting                                                                                                                                                                               | Integration                                                                  |
| Log redaction (assert no sensitive fields in captured logs)                                                                                                                                 | Unit/integration                                                             |
| Security headers and CSP                                                                                                                                                                    | E2E                                                                          |
| Dependency audit                                                                                                                                                                            | CI                                                                           |
| Backup restore drill                                                                                                                                                                        | Operational                                                                  |
