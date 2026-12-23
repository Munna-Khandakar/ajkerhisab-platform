# 0010: AI Connect stack: `@nestjs/mcp` resource server, Better Auth `mcp()` authorization server

- **Status:** **Proposed** (2026-12-23, P6-01 spike). The product owner chose the options below
  on 2026-12-23; this ADR is accepted when the spike pull request is merged.
- **Resolves:** Q-03 (ChatGPT compatibility) and MCP.md §2 and §11 items 1, 3, 4 and 6.

## Context

AI Connect lets external MCP clients read scoped data and propose drafts (FR-AI-001..010). The
Phase 0 design (MCP.md) left the MCP library, the authorization server and client compatibility
to a spike. Since that design was written:

- The MCP specification revision **2026-07-28** makes **Client ID Metadata Documents (CIMD)**
  the preferred way for a client to identify itself to an authorization server, and **deprecates
  Dynamic Client Registration (DCR)** (kept for at least twelve months). Servers must publish
  Protected Resource Metadata (RFC 9728), validate the token audience (RFC 8707) and answer a
  missing scope with `403 insufficient_scope`.
- **Claude** supports custom remote MCP connectors on every plan (Free: one connector), over
  Streamable HTTP, registering through CIMD when the server advertises it, otherwise DCR. It
  needs PKCE S256 and the server on the public internet on port 443.
- **ChatGPT** supports custom MCP servers for **Business and Enterprise/Edu on the web only**
  (OpenAI Help Center, December 2026), with CIMD preferred, DCR or a predefined client, PKCE
  S256, the RFC 8707 `resource` parameter, and `offline_access` for refresh.
- The NestJS team released **`@nestjs/mcp`** (1.0 on 2026-12-04, 1.1.0 on 2026-12-22), built on
  the official SDK v2 (`@modelcontextprotocol/server`, stable since April 2026). It serves
  Streamable HTTP statelessly for both protocol eras and can act as an OAuth resource server.
- **Better Auth 1.7.31** (our sign-in library, ADR-0008) ships `@better-auth/mcp`,
  `@better-auth/oauth-provider` and `@better-auth/cimd` at the same version.

Full findings, with sources: [MCP-COMPATIBILITY.md](../architecture/MCP-COMPATIBILITY.md).

## Options considered

| Question             | Options                                                                          | Chosen                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Launch clients       | Claude and ChatGPT required · Claude required, ChatGPT best effort · Claude only | **Claude required, ChatGPT best effort** (product owner)                                                     |
| Authorization server | Better Auth `mcp()` plugins · a separate OAuth library (node-oidc-provider)      | **Better Auth `mcp()`** (product owner)                                                                      |
| MCP library          | Official SDK v2 directly · `@nestjs/mcp`                                         | **`@nestjs/mcp`** (product owner; the spike recommended the SDK directly because `@nestjs/mcp` is weeks old) |
| Live client tests    | Local now, staging later · temporary public tunnel · staging first               | **Local now; live Claude/ChatGPT tests on staging** (product owner)                                          |

## Decision

1. **Resource server:** `@nestjs/mcp` serves `POST /mcp` from the API (Streamable HTTP,
   stateless, both protocol eras), with `auth` set: protected resource metadata at
   `/.well-known/oauth-protected-resource/mcp`, `401` challenges with `resource_metadata`, and
   per-tool `scopes` that answer `403 insufficient_scope`. Tools are provider methods that call
   the same domain services as REST (MCP.md §2). `allowedHosts` and `allowedOrigins` are set.
2. **Token verifier:** ours, using Better Auth's `verifyBearerToken` against the in-process JWKS:
   signature, issuer, audience = the MCP resource URL, expiry. It then resolves the token to an
   **active AjkerHisab grant** (user, workspace, scopes, status), so revocation and expiry take
   effect at once even though the JWT has not expired (P6-05).
3. **Authorization server:** Better Auth with `jwt()`, `mcp({ resource, loginPage, consentPage,
scopes })` and `cimd({ metadataProfile: 'mcp-2026-07-28', fetchClientMetadataResource })`
   using the SSRF-safe Node fetcher. Access tokens are short-lived JWTs bound to the MCP
   resource; refresh tokens rotate (`offline_access`). **DCR stays off** unless live testing
   shows a target client needs it (Claude and ChatGPT both use CIMD when advertised).
   `client_credentials` is removed from the allowed grant types (no machine-to-machine access).
4. **Consent:** the user signs in normally; the consent page in the web app shows the client
   (unverified unless verified), the workspace and the requested scopes as checkboxes, and
   calls `/oauth2/consent` with the narrowed `scope`. Login alone grants nothing.
5. **Clients:** Claude (claude.ai, desktop, Claude Code) is the supported launch client.
   ChatGPT Business/Enterprise/Edu is built for and documented, best effort. The connection
   guide names the plan limits and claims no universal support.
6. **Testing:** the spike (`apps/api/spikes/p6-01`, deleted in P6-05) and later integration
   tests run the full OAuth flow locally with the official SDK client; live Claude and ChatGPT checks happen on
   staging before launch.

## Consequences

- New dependencies in `apps/api`, pinned: `@nestjs/mcp` 1.0.0 (1.1.0 was one day old, inside
  pnpm's minimum release age; we don't add exceptions to that supply-chain check, so upgrade once
  it ages in), `@modelcontextprotocol/server`
  and `@modelcontextprotocol/client` 2.6.0, `@better-auth/mcp`, `@better-auth/oauth-provider`
  and `@better-auth/cimd` 1.7.31. Better Auth upgrades now move these together.
- P6-02 adds Better Auth's OAuth tables (`oauthClient`, `oauthResource`, `oauthClientResource`,
  `oauthRefreshToken`, `oauthConsent`, `oauthClientAssertion`, plus `jwks`) to the Drizzle
  schema with a reviewed migration, and the RFC 8414 metadata route at
  `/.well-known/oauth-authorization-server/api/auth`.
- The JWT plugin's session-token endpoint stays disabled (`disabledPaths: ['/token']`).
- `@nestjs/mcp` is young: pin it, read its changelog before upgrades, and keep tool code thin so
  a move to the SDK directly stays cheap.
- Hosted clients need a public HTTPS origin on port 443: live compatibility depends on staging
  (Q-04, Q-05).
- Tenant isolation for MCP (decided 2026-12-23, ADR-0009): application layer, no RLS. The
  token check resolves the grant's workspace; tools never take a workspace id and call the same
  tenant-scoped services as REST. P6-03 adds a cross-workspace leakage test for every tool.
- Spike findings, resolved in P6-02 (decisions of 2026-12-23, below).

## P6-02 decisions (2026-12-23)

Chosen by the product owner:

1. **Own grant record, checked on every call.** `ai_grants` (workspace, user, client, scopes,
   status `authorized | revoked | expired`, expiry, last use) is created only by an approval on
   the consent screen. The token check needs a valid JWT **and** an active, unexpired grant,
   created no later than the token's `iat`, in a workspace where AI Connect is on; effective
   scopes are the token's scopes that the grant still allows. (The `iat` rule was added after
   review on 2026-12-23: without it, reconnecting the same application within 15 minutes made
   the ended grant's unexpired access tokens valid again. Access tokens are JWTs that Better
   Auth does not store, so revoking rows in `oauth_access_tokens` cannot reach them.) Ending a grant (revoke, idle expiry, AI Connect turned off) also deletes
   Better Auth's remembered consent and revokes its refresh tokens in the same transaction, so
   the next authorization shows the consent screen again.
2. **AI access survives sign-out.** The token's `sid` is ignored. Better Auth keeps
   `offline_access` refresh tokens when a session ends; access ends only through Connected
   applications (P6-05), idle expiry or turning AI Connect off.
3. **Lifetimes:** access tokens 15 minutes; a grant expires after 90 days without successful
   use (refresh tokens last 90 days and rotate). Idle grants are expired lazily: by the token
   check, and before Better Auth looks for remembered consent at `/oauth2/authorize`.
4. **AI Connect off:** the consent screen explains it and links to Explore Features; approving
   needs the feature (`FeatureGuard`), denying never does.

Implementation choices (reversible):

- Consent goes through `POST /v1/workspaces/:workspaceId/ai-connect/consent/approve` (and
  `POST /v1/ai-connect/consent/deny`), which verify Better Auth's signed query, write the
  grant and audit record, and call Better Auth's consent endpoint server-side inside the same
  transaction. Browser access to `/oauth2/consent` and to every client- or consent-management
  endpoint, UserInfo, end-session and DCR is disabled (`disabledPaths`).
- Consent and tokens are stored under Better Auth's `referenceId` = the workspace id (V1: the
  personal workspace).
- New permission `ai.connect` (owner, admin).
- `API_PUBLIC_URL` sets the MCP resource (`${API_PUBLIC_URL}/mcp`); https in production.
- Signed-out users are sent to `/sign-in` with the signed request; sign-in then resumes the
  authorization (`apps/web/src/lib/oauth-flow.ts`). New users reach the consent screen, which
  sends them to set up a workspace first.

## P6-03 implementation (2026-12-23)

- `McpServerModule` (`apps/api/src/modules/mcp`) serves `@nestjs/mcp` at `/mcp`: stateless
  Streamable HTTP (2025-era clients answered statelessly too), JSON responses, 100 KiB bodies,
  browser origins refused in production. Protected-resource metadata (RFC 9728) is at
  `/.well-known/oauth-protected-resource/mcp` on the API.
- The token verifier is `AiConnectService.verifyAccessToken` (signature, issuer, audience,
  active unexpired grant, AI Connect on); its result travels to tools as `authInfo.extra`.
- `@BearerOnly()` marks the endpoint and the tool class: the session guard and cookie CSRF
  check skip them. Nest runs tool calls through global guards with context type `mcp`; the
  session guard denies that type unless the class is bearer-only.
- Every tool runs through `AiToolGate`: per-grant (60/min) and per-user (120/min) limits in
  memory, workspace membership with `finance.read`, Personal Finance enabled, then the read,
  an `ai_tool.<name>` audit record (actor type `client`, metadata `{ clientId }` only) and
  `recordUse`. The per-IP throttler still applies to the HTTP request; it skips the tool calls.
- Tools take no workspace id (ADR-0009). A cross-workspace test covers every tool.

## P6-04 decision (2026-12-23): record directly, no drafts

The product owner chose to let AI applications record transactions directly instead of
creating drafts for approval, and to keep a log. Chosen with them:

- AI applications may **record new** income, expenses, transfers and card payments; they can
  never edit, reverse or delete one (AGENTS.md updated). The user corrects a mistake by
  reversing it in the app.
- A separate scope, `transactions:write` ("Record new transactions"), replaces the unused
  `transactions:draft`. A client without it can only read.
- `record_transaction` uses the app's own validation and `TransactionsService.create` in one
  database transaction with an idempotency key; the entry's source is `ai` (migration 0021,
  additive) and shows **Recorded by AI**. Its audit record is `transaction.created` with actor
  type `client` and the client id; the activity filter **AI applications** includes every
  event an AI application caused.
- `list_categories_and_payees` (read scope) gives the ids recording needs.
- Consequence: the draft table, approval screen and approval endpoints are not built;
  FR-AI-005 is not planned.

## P6-05 implementation (2026-12-23)

- The AI Connect page (`/connect`) lists the signed-in user's grants in the workspace with the
  client's self-reported name (always marked unverified), status, connection date, last
  successful use, idle expiry or end reason, and permissions; details add the application id
  and its recent activity (activity log filtered by `client`).
- `GET /v1/workspaces/:id/ai-connect` first expires idle grants (audited as the system), so
  the list never shows a dead grant as connected. `POST …/applications/:grantId/revoke` ends
  the user's own grant through `endGrant` (consent deleted, tokens revoked, audited); a
  repeat is a no-op. Both need only workspace membership, not AI Connect on: turning AI
  Connect off already ends every grant, and the history stays visible.
- The P6-01 spike code is deleted; its checks are covered by `ai-connect.e2e-spec.ts` and
  `mcp.e2e-spec.ts`.

## P6-06 implementation (2026-12-23)

- Decided 2026-12-23: refused and failed tool calls are audited too (`ai_tool.denied`,
  `ai_tool.failed`, with the tool and an error code, never arguments), with at most one
  rate-limited record per grant per minute. A missing scope stays an unaudited 403 challenge
  (the library refuses it before the tool runs).
- Decided 2026-12-23: the tool explorer runs read tools only, with the grant's own scopes and
  workspace and the same permission and feature checks, as the signed-in user (audited
  `ai_tool.tested`), outside the grant's rate limit and without counting as its use.
  Recording from the explorer would create a real transaction attributed to the application.
- The tool scopes and read-tool inputs now live in `@ajkerhisab/contracts`
  (`aiToolScopes`, `aiReadToolInputSchemas`), used by both the MCP tools and the explorer.

## P6-07 security tests (2026-12-23)

- `mcp-security.e2e-spec.ts` covers SECURITY.md §12's MCP rows that earlier tests did not:
  tokens refused at `/mcp` (wrong audience, tampered or unsigned, expired, refresh or session
  token), grant state (revoked and not refreshable, idle-expired, narrowed in the grant record,
  account deleted), no edit, reverse or delete tool, no argument choosing the workspace,
  catalog kill switches for Personal Finance and AI Connect, and redaction in logs and audit.
- Reconnecting after a disconnect, an idle expiry or AI Connect switched off and on does not
  revive the earlier grant's access tokens: tokens issued before the new grant are refused.
- Deleting an account deletes its grants and tokens (foreign keys), so the `account_deleted`
  end reason is never stored; the token stops working because its grant no longer exists.
