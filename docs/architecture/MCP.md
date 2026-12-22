# AjkerHisab — AI Connect & MCP Architecture

> Status: Phase 0 design, revised after the P6-01 spike (2026-12-23). **Not implemented.** The stack is decided in [ADR-0010](../adr/0010-ai-connect-mcp-stack.md) (proposed) and client findings are in [MCP-COMPATIBILITY.md](MCP-COMPATIBILITY.md). Where this document and ADR-0010 differ, ADR-0010 wins.
> Prototype reference: `design/prototypes/dashboard/assets/connect.js` (routes `#connect`, `#connect/apps`, `#connect/approvals`, `#connect/activity`, `#connect/tools`, `#connect/guide`). The prototype is a local simulation: no MCP server, no OAuth exchange.

## 1. Goals and non-goals

| Goals                                                                                         | Non-goals                                                            |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Let authorized external MCP clients read scoped financial data and propose transaction drafts | AI as an authoritative calculator or ledger writer                   |
| Explicit user consent per workspace and scope                                                 | Direct posting, editing or deleting of transactions by clients       |
| Real connected-client management: grants, last use, expiry, revoke                            | Identifying the underlying AI model (only the OAuth client is known) |
| Same domain services as REST                                                                  | Unrestricted queries or SQL tools                                    |
|                                                                                               | A separate MCP deployment (until operationally justified)            |

## 2. Architecture

```
External MCP client (ChatGPT, Claude, other)
        │  HTTPS  Streamable HTTP transport
        ▼
api.ajkerhisab.com/mcp ──► NestJS `ai-connect` module
                             ├─ MCP server (tool registry, transport handler)
                             ├─ OAuth resource-server guard (token → grant → user + workspace + scopes)
                             ├─ Scope + feature + rate-limit checks
                             └─ calls domain services ──► accounts / transactions / reports / budgets / goals / bills
                                                         └─ drafts service (create / status / cancel)
User (app.ajkerhisab.com) ──► REST ──► drafts approval, grants list/revoke, activity  (session auth)
```

- Runs inside the NestJS modular monolith (`apps/api/src/modules/ai-connect`).
- Tool handlers are thin adapters: validate input (Zod contracts from `@ajkerhisab/contracts`), call the **same domain services** as the REST controllers, and map to MCP results.
- No database access from tool handlers directly.

### SDK choice — open decision (Phase 6 spike)

| Option                                                                                     | Notes                                                                                                                                   |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Official `@modelcontextprotocol/sdk` (TypeScript, 1.32.x at time of writing) used directly | Mandated by the master instructions ("Official MCP TypeScript SDK"). Full control over the transport and auth wiring in Nest.           |
| NestJS 12 first-party `@nestjs/mcp`                                                        | Nest-native decorators and DI. Need to confirm it's built on the official SDK, how mature it is, and how it handles auth and transport. |

**Decided (ADR-0010):** `@nestjs/mcp` 1.0.0, which is built on the official SDK v2 (`@modelcontextprotocol/server` 2.6.0), with its OAuth resource-server option and a token verifier of ours.

## 3. Transport

- **Streamable HTTP** (the current MCP remote transport) on a single endpoint `/mcp` (POST for client messages; optional GET/SSE stream if the server needs to push).
- Stateless request handling is preferred, so it works behind a reverse proxy with no sticky sessions. Any session ID the transport uses is opaque and bound to the grant.
- Validate the `Origin` header. HTTPS only. Request size limits.
- Whether target clients still require the legacy HTTP+SSE transport → spike question.
- **Built (P6-03):** stateless Streamable HTTP with JSON responses; 2025-era clients are answered statelessly; 100 KiB request bodies; browser origins refused in production; tokens are verified before any tool runs (ADR-0010).

## 4. Authorization (per MCP authorization specification, OAuth 2.1)

| Element                          | Plan                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Role of `api.ajkerhisab.com/mcp` | OAuth **protected resource**. Publishes Protected Resource Metadata (`/.well-known/oauth-protected-resource`). Returns `401` with `WWW-Authenticate` pointing to it.                                                                                                                                                                               |
| Authorization server             | **Decided (ADR-0010):** Better Auth's `mcp()` plugin (on `@better-auth/oauth-provider`) with `cimd()` and `jwt()`: RFC 8414 metadata, PKCE S256, Client ID Metadata Documents (MCP 2026-07-28 profile), RFC 9207 `iss`, rotating refresh tokens. Dynamic Client Registration stays off (deprecated by the spec; Claude and ChatGPT both use CIMD). |
| User login during consent        | The user signs in with their normal session (Google/email), then sees the AjkerHisab consent screen. **Login alone grants nothing.**                                                                                                                                                                                                               |
| Consent screen                   | Client name and metadata (flagged _unverified_ unless verified), redirect host, workspace (V1: the personal workspace), requested scopes as checkboxes (user may narrow), Approve / Deny. Deny → audit `denied`. At least one scope is required.                                                                                                   |
| Tokens                           | Audience/resource-bound to the MCP resource URL. Short-lived access token. Rotating refresh token. Stored as hashes. Bound to one grant.                                                                                                                                                                                                           |
| Grant                            | `oauth_grants(workspace, user, client, scopes, status, created_at, last_used_at, expires_at)`                                                                                                                                                                                                                                                      |
| Expiry                           | **Decided:** 90 days without successful use (`ai_grants.expires_at` slides forward on use). Access tokens last 15 minutes. Expiry cancels pending drafts (P6-04).                                                                                                                                                                                  |
| Revocation                       | From Connected applications. Revokes all tokens immediately and cancels pending drafts. Already-approved entries stay.                                                                                                                                                                                                                             |
| Feature toggle                   | Disabling AI Connect for the workspace makes all grants inactive and cancels pending drafts (prototype `toggleConnect`).                                                                                                                                                                                                                           |

## 5. Scopes

The prototype uses two coarse scopes (`finance:read`, `transactions:draft`). Production uses granular scopes as required by the master instructions:

| Scope                | Allows                                                       | Tools                                                                      |
| -------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `accounts:read`      | Account list and balances                                    | `list_accounts`                                                            |
| `transactions:read`  | Transaction list and search (paginated, minimal fields)      | `list_transactions`                                                        |
| `summary:read`       | Income, expense, cash flow and net-worth summaries           | `get_financial_summary`                                                    |
| `budgets:read`       | Budget status                                                | `get_budget_status`                                                        |
| `goals:read`         | Savings goal progress                                        | `get_goal_status`                                                          |
| `bills:read`         | Upcoming bills                                               | `list_upcoming_bills`                                                      |
| `transactions:draft` | Propose drafts, read their status, cancel own pending drafts | `create_transaction_draft`, `get_draft_status`, `cancel_transaction_draft` |

Open: whether to also offer a convenience bundle (`finance:read`) in the consent UI that expands to the read scopes.

## 6. Tools (initial)

| Tool                       | Input (Zod contract)                                                                                 | Output notes                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `list_accounts`            | `include_archived?`                                                                                  | id, name, type, currency, balance (integer-string minor units + formatted)        |
| `list_transactions`        | date range (max span), account?, category?, type?, cursor, limit ≤ 50                                | id, date, type, amount, category, account, payee name. Notes excluded by default. |
| `get_financial_summary`    | period (month/year/range)                                                                            | income, expense, net, liquid balance, net worth                                   |
| `get_budget_status`        | month                                                                                                | per budget: limit, spent, remaining, overspent flag                               |
| `get_goal_status`          | —                                                                                                    | target, allocated, %, target date, estimated completion                           |
| `list_upcoming_bills`      | days ahead ≤ 60                                                                                      | name, amount, due date, status                                                    |
| `create_transaction_draft` | type (income/expense/transfer), amount (decimal string BDT), date, account, category?, payee?, note? | draft id, status `pending`, link for the user to review. **Never posts.**         |
| `get_draft_status`         | draft id (must belong to this grant)                                                                 | pending / approved / rejected / cancelled                                         |
| `cancel_transaction_draft` | draft id                                                                                             | only if `pending` and created by this grant                                       |

**Read tools built in P6-03** (`apps/api/src/modules/mcp/ai-read-tools.ts`, inputs in `@ajkerhisab/contracts` `ai-tools.ts`). Choices made while building them:

- `list_transactions` takes `from` and `to` (at most 366 days) and returns, per transaction, its type (`income`, `expense`, `transfer`, `card_payment`, `refund`), status (`posted` or `reversed`), amount, description, account and destination names, category or split lines, and payee name. Notes are never returned. `type: transfer` includes card payments. Pages of up to 50, `next_cursor` for the next.
- `get_financial_summary` takes a month only for now (year and custom ranges later). Its net cash flow is the change in cash, bank and mobile wallet balances.
- `get_goal_status` returns active goals. `list_upcoming_bills` includes overdue open bills.
- Amounts are `{ minor, formatted }`, for example `{ "minor": "150050", "formatted": "৳1,500.50" }`.
- Errors are tool results with `isError` and `{ error: { code, message } }`. Codes: `FEATURE_UNAVAILABLE`, `GRANT_REVOKED`, `VALIDATION_FAILED`, `RATE_LIMITED`, `NOT_FOUND`. A missing scope is an HTTP 403 `insufficient_scope` challenge (so the client can ask for it); an invalid or revoked token is a 401. Inputs that fail the tool's schema get the MCP SDK's own validation error.

Rules: every response is minimal, paginated and size-capped. Money serialization follows `@ajkerhisab/money` (integer string of poisha plus display string). Errors use stable codes (`INSUFFICIENT_SCOPE`, `FEATURE_UNAVAILABLE`, `GRANT_REVOKED`, `VALIDATION_FAILED`, `RATE_LIMITED`).

## 7. Draft-only write model

```
client: create_transaction_draft ──► drafts.status = pending  (no journal entry)
user (session, app): review → optional edit → Approve
        └─ single DB transaction: LedgerService.post(validated) + drafts.status=approved + approved_entry_id (unique) + audit
user: Reject ──► status=rejected
grant revoked/expired / AI Connect disabled ──► all pending drafts of that grant → cancelled
```

- Approval runs only via the user's session. OAuth tokens can't call approval endpoints, whatever their scope.
- Approval is idempotent (unique `approved_entry_id` plus an idempotency key). A double click can't double-post.
- The approved entry has `source = ai_draft` and references the grant, for traceability.

## 8. Connected applications (UI data model)

Tracked per grant: client ID and available client metadata (name, logo URI, homepage, with the metadata source and verified flag), connected user, authorized workspace, granted scopes, connection date, last **successful** activity, expiry, status (authorized / revoked / expired) and revocation time. Activity view: tool, result (Succeeded / Denied / Failed), timestamp. No payloads.

UI copy must say "application", not "AI agent" or a model name, unless the client is verified.

## 9. Abuse and safety controls

- Rate limits per grant and per user: **60 and 120 tool calls a minute** (P6-03, in memory; one API process in V1). The per-IP limit also applies to `/mcp` requests.
- Date-range and page-size caps to prevent bulk exfiltration.
- Prompt-injection posture: tool outputs are data. Server-side behavior never depends on text returned by clients. Draft fields are validated like any user input.
- All calls are audited as `ai_tool.<tool>` (actor type `client`, no amounts or arguments) and appear in the activity log under **AI applications**. Anomalies (many denials, high volume) surface in activity.

## 10. Compatibility spike plan (Phase 6, before depending on MCP)

| Step                                                                                                                                                                        | Output                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1. Stand up a minimal `/mcp` with one read tool and Protected Resource Metadata on staging                                                                                  | Working endpoint              |
| 2. Wire the OAuth flow with the chosen authorization server (PKCE, registration method)                                                                                     | Token issuance and validation |
| 3. Connect from **ChatGPT** (connector / developer-mode flow), **Claude** (custom connector), and the MCP Inspector                                                         | Pass/fail matrix              |
| 4. Record per client: transport support, registration method (DCR vs CIMD vs manual), scope handling, refresh behavior, metadata it exposes, error rendering, rate of calls | Compatibility table           |
| 5. Compare `@modelcontextprotocol/sdk` direct vs `@nestjs/mcp`                                                                                                              | ADR                           |
| 6. Document limitations in this file and in the user-facing connection guide                                                                                                | No universal-support claims   |

## 11. Unknowns (explicitly unresolved)

1. ~~Which registration methods ChatGPT and Claude require~~ Resolved: both prefer CIMD (MCP-COMPATIBILITY.md).
2. Whether target clients honor narrowed scopes or request all scopes.
3. ~~Whether the Phase 2 auth solution can be the authorization server~~ Resolved: yes, Better Auth `mcp()` (ADR-0010).
4. ~~`@nestjs/mcp` vs the official SDK~~ Resolved: `@nestjs/mcp` (ADR-0010).
5. Grant expiry defaults and rate-limit thresholds.
6. ~~Whether clients need GET/SSE streams~~ Resolved: no; `@nestjs/mcp` serves stateless `POST` (SSE only for progress).
7. Whether any client can show a link to the AjkerHisab draft review page.
8. Legal and privacy wording for sharing data with third-party AI applications.
