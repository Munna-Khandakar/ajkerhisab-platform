# AjkerHisab — AI Connect & MCP Architecture

> Status: designed in Phase 0, revised after the P6-01 spike and implemented and security-tested through P6-07 (2026-12-23, branch `mcp-integration`, pending review). The stack is decided in [ADR-0010](../adr/0010-ai-connect-mcp-stack.md) (proposed) and client findings are in [MCP-COMPATIBILITY.md](MCP-COMPATIBILITY.md). Where this document and ADR-0010 differ, ADR-0010 wins.
> Prototype reference: `design/prototypes/dashboard/assets/connect.js` (routes `#connect`, `#connect/apps`, `#connect/approvals`, `#connect/activity`, `#connect/tools`, `#connect/guide`). The prototype is a local simulation: no MCP server, no OAuth exchange.

## 1. Goals and non-goals

| Goals                                                                                      | Non-goals                                                            |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Let authorized external MCP clients read scoped financial data and record new transactions | AI as an authoritative calculator or ledger writer                   |
| Explicit user consent per workspace and scope                                              | Editing, reversing or deleting transactions by clients               |
| Real connected-client management: grants, last use, expiry, revoke                         | Identifying the underlying AI model (only the OAuth client is known) |
| Same domain services as REST                                                               | Unrestricted queries or SQL tools                                    |
|                                                                                            | A separate MCP deployment (until operationally justified)            |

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
                                                         └─ transactions service (record only)
User (app.ajkerhisab.com) ──► REST ──► grants list/revoke, activity  (session auth)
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
| Expiry                           | **Decided:** 90 days without successful use (`ai_grants.expires_at` slides forward on use). Access tokens last 15 minutes.                                                                                                                                                                                                                         |
| Revocation                       | From Connected applications. Revokes all tokens immediately. Transactions it recorded stay.                                                                                                                                                                                                                                                        |
| Feature toggle                   | Disabling AI Connect for the workspace ends all grants (P6-02).                                                                                                                                                                                                                                                                                    |

## 5. Scopes

The prototype uses two coarse scopes (`finance:read`, `transactions:draft`). Production uses granular scopes, and `transactions:write` replaces the draft scope (decided 2026-12-23):

| Scope                | Allows                                                   | Tools                                             |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------- |
| `accounts:read`      | Account list and balances                                | `list_accounts`                                   |
| `transactions:read`  | Transaction list and search; categories and payees       | `list_transactions`, `list_categories_and_payees` |
| `summary:read`       | Income, expense, cash flow and net-worth summaries       | `get_financial_summary`                           |
| `budgets:read`       | Budget status                                            | `get_budget_status`                               |
| `goals:read`         | Savings goal progress                                    | `get_goal_status`                                 |
| `bills:read`         | Upcoming bills                                           | `list_upcoming_bills`                             |
| `transactions:write` | Record new income, expenses, transfers and card payments | `record_transaction`                              |

Open: whether to also offer a convenience bundle (`finance:read`) in the consent UI that expands to the read scopes.

## 6. Tools (initial)

| Tool                    | Input (Zod contract)                                                                                                                                          | Output notes                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `list_accounts`         | `include_archived?`                                                                                                                                           | id, name, type, currency, balance (integer-string minor units + formatted)        |
| `list_transactions`     | date range (max span), account?, category?, type?, cursor, limit ≤ 50                                                                                         | id, date, type, amount, category, account, payee name. Notes excluded by default. |
| `get_financial_summary` | period (month/year/range)                                                                                                                                     | income, expense, net, liquid balance, net worth                                   |
| `get_budget_status`     | month                                                                                                                                                         | per budget: limit, spent, remaining, overspent flag                               |
| `get_goal_status`       | —                                                                                                                                                             | target, allocated, %, target date, estimated completion                           |
| `list_upcoming_bills`   | days ahead ≤ 60                                                                                                                                               | name, amount, due date, status                                                    |
| `record_transaction`    | type (income/expense/transfer/card_payment), amount (decimal string BDT), date?, account, to account?, category?, payee?, description, note?, idempotency key | the recorded transaction, posted at once. **Never edits, reverses or deletes.**   |

**Read tools built in P6-03** (`apps/api/src/modules/mcp/ai-read-tools.ts`, inputs in `@ajkerhisab/contracts` `ai-tools.ts`). Choices made while building them:

- `list_transactions` takes `from` and `to` (at most 366 days) and returns, per transaction, its type (`income`, `expense`, `transfer`, `card_payment`, `refund`), status (`posted` or `reversed`), amount, description, account and destination names, category or split lines, and payee name. Notes are never returned. `type: transfer` includes card payments. Pages of up to 50, `next_cursor` for the next.
- `get_financial_summary` takes a month only for now (year and custom ranges later). Its net cash flow is the change in cash, bank and mobile wallet balances.
- `get_goal_status` returns active goals. `list_upcoming_bills` includes overdue open bills.
- Amounts are `{ minor, formatted }`, for example `{ "minor": "150050", "formatted": "৳1,500.50" }`.
- Errors are tool results with `isError` and `{ error: { code, message } }`. Codes: `FEATURE_UNAVAILABLE`, `GRANT_REVOKED`, `VALIDATION_FAILED`, `RATE_LIMITED`, `NOT_FOUND`. A missing scope is an HTTP 403 `insufficient_scope` challenge (so the client can ask for it); an invalid or revoked token is a 401. Inputs that fail the tool's schema get the MCP SDK's own validation error.

Rules: every response is minimal, paginated and size-capped. Money serialization follows `@ajkerhisab/money` (integer string of poisha plus display string). Errors use stable codes (`INSUFFICIENT_SCOPE`, `FEATURE_UNAVAILABLE`, `GRANT_REVOKED`, `VALIDATION_FAILED`, `RATE_LIMITED`).

## 7. Write model (decided 2026-12-23, replaces drafts)

The product owner chose direct recording over drafts and approvals:

```
client: record_transaction ──► same validation as the app's form (createTransactionSchema)
        └─ one DB transaction: idempotency key + LedgerService.post (source = ai) + audit
           (transaction.created, actor type client, metadata { kind, source, clientId })
```

- Needs the `transactions:write` scope, workspace membership with `finance.write`, AI Connect and Personal Finance on.
- Amounts are taka as typed (`"1500.50"`, Bangla digits and `৳` accepted), converted to poisha exactly; more than two decimal places is refused, never rounded.
- Every call carries an idempotency key, so a retry records once; the same key with a different request is refused.
- Clients can never edit, reverse or delete a transaction, whatever their scope. The user corrects a mistake by reversing it in the app. The transaction shows **Recorded by AI**.
- The activity log lists it under **AI applications** as done by the application.

## 8. Connected applications (UI data model)

Tracked per grant: client ID and available client metadata (name, logo URI, homepage, with the metadata source and verified flag), connected user, authorized workspace, granted scopes, connection date, last **successful** activity, expiry, status (authorized / revoked / expired) and revocation time. Activity view: tool, result (Succeeded / Denied / Failed), timestamp. No payloads.

UI copy must say "application", not "AI agent" or a model name, unless the client is verified.

Built (P6-05): the AI Connect page at `/connect` shows this per grant (logo not shown: a self-reported image adds nothing verifiable) with Disconnect, and the application's recent activity from the activity log. Built (P6-06): the **Activity** tab lists each tool call with its result (Succeeded / Denied / Failed) and reason, and the **Tool explorer** tab runs read tools with a grant's own scopes (as the user, audited `ai_tool.tested`, not the grant's use or limit; `record_transaction` can't be tried there).

## 9. Abuse and safety controls

- Rate limits per grant and per user: **60 and 120 tool calls a minute** (P6-03, in memory; one API process in V1), shown on AI Connect › Activity. The per-IP limit also applies to `/mcp` requests.
- Date-range and page-size caps to prevent bulk exfiltration.
- Prompt-injection posture: tool outputs are data. Server-side behavior never depends on text returned by clients. Recorded fields are validated like any user input.
- Every call that names its grant is audited (actor type `client`, no amounts or arguments): `ai_tool.<tool>` when it succeeded, `ai_tool.denied` or `ai_tool.failed` with the tool and an error code (metadata `error`) otherwise (P6-06). Rate-limited calls are audited at most once a minute per grant, so a looping client can't flood the log. A missing scope is an HTTP 403 challenge before the tool runs and is not audited. They appear under **AI applications** in the activity log and on AI Connect › Activity.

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
7. ~~Whether any client can show a link to the AjkerHisab draft review page~~ No drafts (decided 2026-12-23); `record_transaction` returns a link to the transactions page.
8. Legal and privacy wording for sharing data with third-party AI applications.
