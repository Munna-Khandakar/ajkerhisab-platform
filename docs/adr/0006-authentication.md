# 0006: Authentication solution

- **Status:** **Proposed.** The decision is needed at the start of Phase 2, with the user's approval (Q-01).

## Requirements

Google sign-in. Secure email sign-in (passwordless or password). Sessions with revocation.
Verified identities and account linking. Integration with Next.js (BFF) and NestJS (the
enforcement point). Self-hostable on the VPS. Low cost and operational load. And a path to
**MCP authorization**: the MCP spec's OAuth 2.1 flow needs an authorization server that can
issue scoped, revocable, workspace-bound grants to external clients, separately from user login.

## Candidates to evaluate in Phase 2

| Option                                                        | Notes to verify                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Better Auth (self-hosted library, PostgreSQL/Drizzle adapter) | Google + email; sessions in our DB; check its OAuth-provider/MCP plugin maturity and NestJS integration |
| Auth.js (NextAuth)                                            | Strong Next.js fit; NestJS would have to verify its sessions; weaker as an OAuth authorization server   |
| Keycloak / Ory (self-hosted identity servers)                 | Full OAuth 2.1 authorization server; heavier operations on one VPS                                      |
| Hosted (Auth0, Clerk, WorkOS, …)                              | Lowest operational load; recurring cost; data residency; MCP support varies                             |

The decision must not involve custom password hashing, token signing or OAuth protocol code.
Record the choice, with the evaluation, in a new ADR that supersedes this one.
