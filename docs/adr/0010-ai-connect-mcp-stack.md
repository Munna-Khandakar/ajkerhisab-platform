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
6. **Testing:** the spike (`apps/api/spikes/p6-01`) and later integration tests run the full
   OAuth flow locally with the official SDK client; live Claude and ChatGPT checks happen on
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
- ADR-0009 says RLS is reconsidered when MCP clients get access. Decide before P6-03 ships
  read tools: keep application-layer isolation (the verifier resolves the grant's workspace,
  tools never take a workspace id) or add RLS.
- Spike findings to carry into P6-02: Better Auth remembers consent per user and client (a
  repeat authorization with covered scopes skips the consent page), so revoking a grant must
  also delete that consent; access tokens carry the session id (`sid`), so decide whether
  signing out ends AI grants (FR says grants are separate from login, so they should not).
