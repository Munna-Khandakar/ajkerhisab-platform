# Architecture Decision Records

One file per significant decision: `NNNN-short-title.md`, with Status, Context, Decision and
Consequences. Never rewrite an accepted ADR. Supersede it with a new one and link the two.

| ADR                                            | Title                                                            | Status             |
| ---------------------------------------------- | ---------------------------------------------------------------- | ------------------ |
| [0001](0001-monorepo-toolchain.md)             | Monorepo and toolchain versions                                  | Accepted           |
| [0002](0002-linting-and-testing-tools.md)      | One linter (ESLint) and one test runner (Vitest) across the repo | Accepted           |
| [0003](0003-compiled-internal-packages.md)     | Shared packages compile to `dist`                                | Accepted           |
| [0004](0004-money-representation.md)           | Money as bigint minor units                                      | Accepted           |
| [0005](0005-database-access-and-migrations.md) | Drizzle + node-postgres; one-off migration step                  | Accepted           |
| [0006](0006-authentication.md)                 | Authentication solution                                          | Superseded by 0008 |
| [0007](0007-runtime-and-hosting-shape.md)      | Static marketing, standalone Next.js, NestJS on Dokploy          | Accepted           |
| [0008](0008-better-auth-and-bff.md)            | Better Auth, database sessions, same-origin BFF proxy            | Accepted           |
| [0009](0009-row-level-security.md)             | Tenant isolation in the app layer for V1; RLS deferred           | Accepted           |
| [0010](0010-ai-connect-mcp-stack.md)           | AI Connect: `@nestjs/mcp` + Better Auth `mcp()`                  | Proposed           |
| [0011](0011-reviewer-account.md)               | Restricted reviewer password account and synthetic fixture       | Accepted           |
| [0012](0012-chatgpt-cimd.md)                   | ChatGPT CIMD authentication methods                              | Accepted           |
