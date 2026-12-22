# 0009: Tenant isolation in the application layer for V1; RLS deferred

- **Status:** **Accepted** (2026-12-20, confirmed by the product owner before Phase 3). Revisit
  before shared (multi-member) workspaces or MCP access ships.

## Context

DATABASE.md §7 asked whether to add PostgreSQL Row Level Security (RLS) as a second layer
under application-level workspace scoping. RLS would need: every request inside a transaction
with `SET LOCAL app.workspace_id`; separate database roles (an owner for migrations, a runtime
role without `BYPASSRLS`); policies on every tenant table; and care with the connection pool.

## Options considered

| Option                      | For                                                | Against                                                                                                                                                                                      |
| --------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application layer only      | Simple; Drizzle-native; no per-request transaction | One missing `where` leaks data                                                                                                                                                               |
| RLS as defense in depth now | Catches a missing filter in the database           | Every request needs a transaction and `SET LOCAL`; extra roles and grants in Dokploy; Better Auth's tables and system jobs need bypass; little benefit while V1 has one member per workspace |

## Decision

V1 enforces tenant isolation in the application layer, with these mandatory controls:

1. `WorkspaceGuard` resolves `:workspaceId` against the caller's membership on **every**
   request. Non-members and unknown ids get **404**, so a workspace's existence never leaks.
   A workspace-scoped route without `@RequirePermission` fails closed (throws).
2. Every tenant table has `workspace_id`, and every query on it filters by the workspace from
   the guard's context, never from the request body.
3. **A cross-workspace leakage test for every data endpoint**
   (`apps/api/test/workspaces.e2e-spec.ts` is the pattern: another user's id, a random id and
   a malformed id must all return 404 on every route).
4. Composite foreign keys `(workspace_id, id)` for ledger tables (Phase 3), so cross-workspace
   references fail in the database.

## Consequences

- Phase 3 ledger code must follow the repository pattern above; code review checks it.
- RLS is reconsidered when any of these happen: a workspace can have more than one member,
  MCP clients get access, or a second backend process reads tenant data.
- **Reconsidered for MCP (2026-12-23):** application-layer isolation stays. MCP runs in the
  same API process and uses the same tenant-scoped domain services; the workspace comes from
  the verified AI grant, and MCP tools never accept a workspace id (ADR-0010). The other two
  triggers still apply.
