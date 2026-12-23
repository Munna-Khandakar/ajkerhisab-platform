# AjkerHisab — MCP client compatibility (P6-01 spike)

> Status: **desk research + local proof**, 2026-12-23. Live tests from claude.ai and ChatGPT are
> pending: they need a public HTTPS origin on port 443 (staging, Q-04/Q-05). Re-check every
> row before launch: these products change month to month. Decision: [ADR-0010](../adr/0010-ai-connect-mcp-stack.md).

## 1. What the specification requires (MCP 2026-07-28)

| Area                 | Requirement on AjkerHisab                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resource metadata    | MUST serve RFC 9728 metadata (`/.well-known/oauth-protected-resource/mcp`, root fallback) listing at least one authorization server                                                         |
| 401                  | Invalid or missing tokens MUST get 401; `WWW-Authenticate: Bearer resource_metadata="…"`, SHOULD include `scope`                                                                            |
| Audience             | MUST accept only tokens issued for this server (RFC 8707); MUST NOT pass tokens through; never in the query string                                                                          |
| Missing scope        | 403 `insufficient_scope` naming every scope the operation needs, in one challenge                                                                                                           |
| Authorization server | OAuth 2.1; RFC 8414 or OIDC discovery with a matching `issuer`; PKCE S256; SHOULD support CIMD (`client_id_metadata_document_supported: true`); SHOULD send RFC 9207 `iss` and advertise it |
| Registration order   | Clients: pre-registered → CIMD → DCR → ask the user. **DCR deprecated** as of 2026-07-28, kept at least 12 months                                                                           |
| `offline_access`     | SHOULD NOT appear in the resource metadata or the challenge; clients add it themselves                                                                                                      |

Sources: [Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization),
[Client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration).

## 2. Clients

| Item                  | Claude                                                                                                                                             | ChatGPT                                                                                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plans                 | "Free, Pro, Max, Ultra, Team, and Enterprise"; Free limited to one custom connector; Team/Enterprise: an owner adds it, members connect            | "ChatGPT Business and Enterprise/Edu customers on ChatGPT web"; not Plus, Pro or Free; web only, no mobile                                                             |
| Surfaces              | claude.ai, Desktop, mobile, Cowork, Claude Code                                                                                                    | ChatGPT web; added from Plugins → "Add custom MCP server" (developer mode no longer required); admins publish                                                          |
| Transport             | Streamable HTTP (legacy HTTP+SSE being deprecated)                                                                                                 | Streamable HTTP, usually at `/mcp`                                                                                                                                     |
| Reachability          | Public internet from Anthropic's IP ranges, **port 443 only**; no localhost (Enterprise: MCP tunnel). Claude Code runs locally                     | Public HTTPS or Secure MCP Tunnel; no local servers                                                                                                                    |
| Registration          | CIMD when advertised (and `none` in `token_endpoint_auth_methods_supported`), else DCR, or your own client                                         | CIMD preferred (`https://chatgpt.com/oauth/client.json` or per-callback), DCR if the builder chooses it, or a predefined client                                        |
| Redirect URI          | `https://claude.ai/api/mcp/auth_callback`; Claude Code: loopback `http://localhost:<port>/callback`                                                | `https://chatgpt.com/connector_platform_oauth_redirect` (needs RFC 9207 `iss`) or `https://chatgpt.com/connector/oauth/{callback_id}`; copy the exact one from ChatGPT |
| PKCE                  | S256 required                                                                                                                                      | S256 required                                                                                                                                                          |
| Scopes                | Requests `scopes_supported` from the resource metadata (or the challenge's `scope`); adds `offline_access` if the AS lists it; no user-side picker | Uses resource metadata scopes; requests OIDC scopes the AS advertises                                                                                                  |
| `resource` (RFC 8707) | Sent                                                                                                                                               | Sent on authorize and token requests; copy into `aud`                                                                                                                  |
| Refresh               | On 401 and up to 5 minutes before expiry; rotate for public clients; `invalid_grant` for dead tokens                                               | Request `offline_access`, or access may be lost when the first token expires                                                                                           |
| Write tools           | Allowed; the user approves tool calls ("Allow always" only for trusted tools); Research mode calls tools without approval                          | Allowed ("including write/modify actions"); ChatGPT may ask for confirmation; the user accepts a warning when adding                                                   |
| Limits                | Discovery/registration/token: 10 s; refresh 30 s; results about 150,000 characters; 240 s timeout (Claude Code: 25,000 tokens)                     | Not found in the docs read                                                                                                                                             |
| **AjkerHisab status** | **Required at launch**                                                                                                                             | **Best effort**, documented plan limits                                                                                                                                |

Sources (read 2026-12-23): Claude:
[custom connectors (help center)](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp),
[building connectors](https://claude.com/docs/connectors/building),
[connector authentication](https://claude.com/docs/connectors/building/authentication.md).
OpenAI: [Apps SDK authentication](https://developers.openai.com/apps-sdk/build/auth),
[Connecting custom MCP servers in ChatGPT (help center)](https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-connectors-in-chatgpt-beta),
[Connect to ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt).

**Consequence for our design:** neither client offers a scope picker, so **our consent page is
where the user narrows scopes** (FR-AI-002). Both send `resource`, both use CIMD, both need
public HTTPS: DCR stays off, and live checks wait for staging.

## 3. Libraries (versions pinned in `apps/api`)

| Package                                      | Version | Notes                                                                                                                                                                                                                                         |
| -------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@nestjs/mcp`                                | 1.0.0   | NestJS team; 1.0 on 2026-12-04 (1.1.0 of 2026-12-22 waits for pnpm's minimum release age). Streamable HTTP, stateless, both protocol eras; OAuth resource server (metadata, challenges, per-tool scopes, our verifier); in-memory test client |
| `@modelcontextprotocol/server` / `client`    | 2.6.0   | Official SDK v2 (split packages, stable since 2026-04). v1 `@modelcontextprotocol/sdk` 1.32.3 not used                                                                                                                                        |
| `@better-auth/mcp`, `oauth-provider`, `cimd` | 1.7.31  | Same version as `better-auth`. DCR off by default; CIMD profile `mcp-2026-07-28` pins CIMD draft-00                                                                                                                                           |

Library notes from the spike: the documented `verifyAccessToken` is exported as
`verifyBearerToken` in 1.7.31; authorize and consent answer a script with JSON
`{ redirect, url }` instead of a 302; `offline_access` must be in the provider's `scopes`.

## 4. Local proof (`apps/api/spikes/p6-01/mcp-oauth.spike.ts`)

Ran with Better Auth's in-memory adapter and a canned CIMD document. The spike code was
deleted in P6-05; every step below is now covered by `apps/api/test/ai-connect.e2e-spec.ts`
and `apps/api/test/mcp.e2e-spec.ts` against the real database.

| Step                                                                                                                                                                            | Result |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Anonymous `POST /mcp` → 401 with `resource_metadata`                                                                                                                            | ✅     |
| Resource metadata (resource, authorization server, scopes) and AS metadata (S256, CIMD, `iss`, no `registration_endpoint`)                                                      | ✅     |
| User signs in (session cookie); login alone grants nothing                                                                                                                      | ✅     |
| CIMD client → authorize with PKCE + `resource` → consent narrowed to `accounts:read` → token: JWT with `aud` = `/mcp`, `scope` = `accounts:read offline_access`, `iss` returned | ✅     |
| SDK client (2026-07-28) lists tools and calls `list_accounts`; a 2025-11-25 request to `list_transactions` → 403 `insufficient_scope` naming `transactions:read`                | ✅     |
| Token issued without `resource` (wrong audience) → 401                                                                                                                          | ✅     |
| Refresh rotates the refresh token; the new access token works                                                                                                                   | ✅     |

Seen and to handle in P6-02: AS metadata lists `client_credentials` (remove it); repeat
authorization with already-consented scopes skips the consent page (revocation must delete the
consent too); access tokens carry `sid` (AI grants must outlive sign-out); access tokens live
one hour by default.

## 5. Still open

1. Live results from claude.ai, Claude Desktop and ChatGPT Business (staging).
2. Claude Code against a local server, by hand, during P6-03 (loopback redirect).
3. ~~Grant expiry default~~ 90 days unused (P6-02, shown on the AI Connect page in P6-05); rate-limits 60/min per grant and 120 per user (P6-03), shown on AI Connect › Activity (P6-06).
4. ~~Whether hosted clients can show a link to the draft review page~~ No drafts (2026-12-23); `record_transaction` returns a link to the transactions page.
5. Legal and privacy wording for third-party AI apps (Q-14).
