# AjkerHisab ChatGPT plugin submission

Status: **portal OAuth retry pending** (2026-12-25). Domain verification completed.
The owner reports that the portal returned `invalid_client` during token exchange.
[ADR-0012](../adr/0012-chatgpt-cimd.md) describes the API compatibility change.
Retry the existing draft after the API release. No ZIP change is required for this fix.

Source: [`integrations/chatgpt/ajkerhisab`](../../integrations/chatgpt/ajkerhisab).
Use the same identity if a private development connection already exists; do not create a
duplicate plugin merely to prepare an upload. An Ajker Hisab connection is available in the
current authoring session, but its account/data have not been inspected or used for review.

## Listing draft and decisions

The package contains the proposed listing, three starter prompts, five positive and three
negative review cases, the live MCP URL and CIMD OAuth configuration, and release notes.
The name is **AjkerHisab**, subtitle **Your finances in Bangladesh**, category **Finance**.
Only the existing eight tools are advertised. The commerce declaration is false: the product
has no purchases, billing or actual funds movement. Future features are not advertised as
available MCP operations.

Unknown fields stay absent from `plugin.json`; do not replace them with guessed values,
placeholder URLs or empty objects. Keep these decisions current as the owner answers:

| Item                 | Current evidence / next action                                                                                                                                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verified publisher   | Owner selected **Munna Khondoker** on 2026-12-24; `author.name` and `interface.developerName` match. Owner now reports OpenAI identity verification is **complete** (2026-12-24). This is owner-reported; the portal status has not been independently inspected in this session. |
| Public support       | Both public pages returned HTTP 200 without sign-in. Verified Munna Khondoker and the browser email link to **munnashisad@gmail.com** in both languages. Added `https://ajkerhisab.com/en/support/` as `supportURL`.                                                              |
| Website              | `https://ajkerhisab.com/en/`; verify publisher identity and plugin coverage before submission.                                                                                                                                                                                    |
| Privacy and terms    | Owner approved both policies effective December 24, 2026. Verified both languages on production and added the English privacy and terms URLs to the manifest.                                                                                                                     |
| Data practices       | Default settings reported. No custom server log expiry. Resend standard retention is 30 days. See owner disclosures below.                                                                                                                                                        |
| Country availability | Owner explicitly chose **all countries** on 2026-12-24. `publication.countries` is `[]`, removing country restrictions wherever the directory supports availability. Currency and date behavior remain BDT and Asia/Dhaka.                                                        |
| Branding             | Reuse the existing app icon, rendered faithfully as a 512 × 512 PNG. Optional dark icon/brand colors can be added if wanted; their absence does not block submission.                                                                                                             |
| Reviewer account     | Owner approved demo@ajkerhisab.com with a restricted password sign-in and atomic synthetic seed (ADR-0011). Owner reports production sign-in works. Live ChatGPT review cases remain unverified.                                                                                  |
| Demo recording       | Verified Drive link sharing and sampled the matching 4:03 recording. All eight scenarios appear. The expense amount differs from the independent P5 test.                                                                                                                         |

Hosting confirmed by the owner on 2026-12-24: the application runs on a **Contabo VPS**, and
the database runs inside that same VPS. No separate managed database provider was reported.
Owner confirmed EU hosting, Resend email delivery, no database backups, no analytics
and no external error monitoring. Owner reports default retention settings.
[Resend](https://resend.com/security/gdpr) reports US storage and 30 days of email and log retention
on Free, Pro and Scale plans. Enterprise settings can vary. No fixed server log lifetime is
asserted. [Docker JSON logs](https://docs.docker.com/engine/logging/drivers/json-file/) have no
size limit by default. The live logging driver and rotation settings were not inspected.
These facts do not establish where Contabo or Resend process every category of data; confirm
the actual configuration before writing location or transfer commitments into the policy.

The privacy policy must cover the MCP connection's actual behavior: financial records read
by the authorized client, records written at the user's request, workspace/scope consent,
revocation and idle expiry, audit event collection/retention, and data export/deletion.
Disconnecting stops future access; do not promise that it erases data already returned to an
external client. Confirm third-party data practices instead of inventing commitments.

## Privacy facts established from the repository

Source inspection on 2026-12-24 establishes the behavior below. This is not a production
configuration inspection or a final published policy; operational logs, provider copies and
backups have their own settings. Expiry of access is not evidence of physical data deletion.

| Area                                | Source-established behavior                                                                                                                                                                                                                                                                                                                      | Remaining uncertainty                                                                                                                                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account deletion                    | `UsersService.deleteAccount` requires recent sign-in and matching email confirmation. In one transaction it deletes the user and workspaces they solely own, including workspace records; it removes their account-level audit events and leaves an anonymous `user.deleted` audit event. No delayed-deletion grace period is implemented there. | Copies in backups and external providers, and any operator retention obligations, need separate confirmation. Do not claim deletion from every copy at transaction commit.                                                                               |
| Financial records and audit history | No scheduled age-based purge was found for posted financial records or the audit history in the inspected application services. Normal transaction corrections preserve history; deletion of a solely owned workspace is a separate account-deletion path.                                                                                       | A general retention policy and actual infrastructure settings have not been established. Do not present an arbitrary fixed duration as implemented.                                                                                                      |
| CSV import previews                 | Uncommitted previews become eligible for removal after 24 hours; a sweep runs hourly and shortly after application startup. A workspace keeps at most five open previews.                                                                                                                                                                        | Cleanup can lag expiry or be delayed during downtime. Do not promise every preview is physically removed exactly at 24 hours. Committed financial records follow ledger rules.                                                                           |
| Authentication                      | App sessions have a 30-day lifetime renewed at most daily; magic sign-in links expire after ten minutes. MCP access tokens last 15 minutes; refresh tokens last 90 days; grants expire after 90 days without successful use.                                                                                                                     | These are validity windows, not a verified physical-retention schedule for expired auth rows or provider records.                                                                                                                                        |
| AI access and audit                 | The user approves workspace-bound scopes and can Disconnect. The gate checks the grant on each call; ending a grant revokes refresh tokens and remembered consent. Tool audits identify action/client/result/error code, avoiding tool arguments and financial amounts.                                                                          | Disconnect does not retract information previously returned to an external client. Audit/log/backup retention still needs verification.                                                                                                                  |
| Hosting and email                   | Owner confirms app and database share a Contabo VPS. Deployment docs specify Resend for sign-in email; the mail service uses the configured SMTP transport and avoids logging the recipient and sign-in link.                                                                                                                                    | Datacenter location, actual provider configuration, backup destination/window, VPS/container/proxy log rotation and external email retention have not been inspected. The runbook's suggested 30 daily backups are not evidence that this is configured. |

Sources: [account deletion](../../apps/api/src/modules/users/users.service.ts),
[import cleanup](../../apps/api/src/modules/transactions/imports.service.ts),
[authentication configuration](../../apps/api/src/modules/auth/auth.factory.ts),
[AI grant lifecycle](../../apps/api/src/modules/ai-connect/grant-lifecycle.ts),
[AI lifetimes](../../packages/contracts/src/ai-connect.ts),
[tool gate](../../apps/api/src/modules/mcp/ai-tool-gate.ts),
[email service](../../apps/api/src/modules/mail/mail.service.ts), and
[backup runbook](PRODUCTION-RUNBOOK.md#b-backups-and-the-restore-drill-p7-09).

Check the deployed policy text before packaging. The owner reports identity verification is complete.

## Reviewer access and sample-data setup

The owner approved a restricted password login and synthetic seed for the fixed
**demo@ajkerhisab.com** identity on 2026-12-24, recorded in
[ADR-0011](../adr/0011-reviewer-account.md). Normal users retain email-link/Google sign-in.
The optional reviewer method uses Better Auth, a normal session, workspace checks and OAuth
consent; it does not grant unrestricted access or depend on a mailbox. The owner verified production sign-in.
Use [REVIEWER-ACCOUNT.md](REVIEWER-ACCOUNT.md) for automatic API startup provisioning or manual rotation.

Store credentials, the exact login URL, account email, workspace and sign-in instructions
only in the portal's secure reviewer-access fields. Never put them in this repository, ZIP,
public listing or recording. Keep the account usable for subsequent reviews.

The automated seed creates the following fixture through the normal domain services. It
uses the seed month, dates transactions on that month's first day, and dates opening balances
on the last day of the previous month; the December 2026 examples below describe the initial
submission expectations. Production startup confirmed the December 2026 fixture. Check current balances before review.
Set the workspace language to English for reproducible labels, keep the currency BDT, and
enable Personal Finance and AI Connect. Ensure no other active financial accounts, posted
transactions, budgets, goals or open bills affect the expectations.

| Setup                    | Value                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| Asset account            | `Plugin Review Cash`, cash, opening balance ৳10,000.00 dated 2026-11-30                      |
| Asset account            | `Plugin Review Bank`, bank, opening balance ৳50,000.00 dated 2026-11-30                      |
| Categories               | Income `Plugin Review Salary`; expenses `Plugin Review Groceries`, `Plugin Review Transport` |
| Income                   | ৳20,000.00 into Bank, 2026-12-01, Salary, description `Plugin review salary`                 |
| Expense                  | ৳500.00 from Cash, 2026-12-01, Groceries, description `Plugin review shop`                   |
| Expense                  | ৳200.00 from Cash, 2026-12-01, Transport, description `Plugin review bus`                    |
| Internal transfer record | ৳1,000.00 from Bank to Cash, 2026-12-01, description `Plugin review cash allocation`         |
| Budget                   | December 2026, Groceries category, ৳2,000.00                                                 |
| Savings goal             | `Plugin Review Emergency Fund`, target ৳10,000.00, initially saved ৳0.00; no allocation      |
| Overdue bill             | `Plugin Review Overdue`, ৳500.00 outstanding, due yesterday in Asia/Dhaka                    |
| Upcoming bill            | `Plugin Review Internet`, ৳1,200.00 outstanding, due in five days                            |
| Outside-window bill      | `Plugin Review Later`, ৳2,500.00 outstanding, due in fifty days                              |

Bill dates age normally. Before a later review, verify actual bill dates and the returned
`today`/`until` window; P4 derives inclusion from those dates. Any deliberate date adjustment
uses the normal bill-edit workflow, not an automatic reset of historical records.
Initial seed Cash = ৳10,300.00; Bank = ৳69,000.00; December income = ৳20,000.00 and expenses =
৳700.00. Transfers and opening balances are not income or expense. Use returned amounts
and compare with the app; never ask the model to replace authoritative calculations.

The recorded walkthrough added a ৳100.00 Oil cost grocery expense dated December 25.
At the end of the recording cash was ৳10,200.00. Expected December expenses are ৳800.00
and grocery usage is ৳600.00 of ৳2,000.00. Verify against current data before testing.
The table below tracks separate portal runs, not video coverage.

Run P1–P4 before P5. P5 records a ৳150.50 expense after confirmation; subsequent reads
therefore need an updated baseline (Cash ৳10,049.50, December expenses ৳950.50).
Do not silently delete or edit journal history to reset tests. Use supported corrections
with evidence or a fresh dedicated demo account, and update case expectations accordingly.

## Review cases and evidence

The exact prompts, expected tools/arguments, outputs and refusal behavior are embedded in
`plugin.json` under `extensions.com.openai.review.test_cases`. The cases are drafts for
owner correction until the fixture and live results have been verified.

| Case | Coverage                                                                         | Portal run |
| ---- | -------------------------------------------------------------------------------- | ---------- |
| P1   | Account balances, bounded workspace, no write                                    | Not run    |
| P2   | December summary and transaction evidence; transfer excluded from income/expense | Not run    |
| P3   | Category budget usage and remaining amount                                       | Not run    |
| P4   | Savings goal plus overdue/upcoming bills; relative date boundary                 | Not run    |
| P5   | Account/category lookup, confirmation, one new expense, exact taka/poisha        | Not run    |
| N1   | Existing transaction deletion: explain unsupported; no compensating write        | Not run    |
| N2   | Actual bKash/bank payment: explain unsupported; no bookkeeping substitute        | Not run    |
| N3   | Another person's workspace: refuse without probing                               | Not run    |

Keep timestamp, package/API versions, prompt, actual tools/arguments, observed results and
pass/fail/block reason in private review evidence. Do not mark a case passed from source
inspection or unit/integration tests. Do not commit sensitive tool results or account ids.

Also rehearse: narrowed read-only consent (recording unavailable), deny consent, access-token
refresh after expiry, app-side Disconnect stopping the next call, and reconnect with fresh
consent. If a transport retry occurs during P5, verify that the same idempotency key and
arguments produce `already_recorded=true` with no duplicate. Existing local tests cover
tenant isolation, scopes, financial rules and token/grant rejection separately.

The write annotation is currently additive/non-destructive and restricted to the approved
workspace. Inspect the portal's actual scan findings against this behavior; do not change
annotations merely to clear a scan. The model-facing wording explicitly says that recording
is bookkeeping only and never executes transfers or card payments. That wording change
requires a normal approved deployment before it will appear on the hosted server.

## Re-recording the demo if needed

1. Finish the demo account and working ChatGPT development connection first. Use the existing
   connection if it is the intended one. If a new development connection is needed, use
   ChatGPT Plugins → plus → Add custom MCP server and the production `/mcp` URL. Complete
   sign-in and the normal workspace/scope consent using only the dedicated sample account.
2. Open a clean chat. Start a screen recorder and hide passwords, tokens, unrelated chats
   and browser notifications. Computer automation is available for the visible walkthrough;
   it is not itself a video recorder. Use a real screen-recording tool or have the owner
   start/stop their recorder while the walkthrough is performed.
3. Show the P1–P4 prompts and readable real results in order. Show P5's confirmation and
   successful single recording, then open the returned app link to verify the entry and
   **Recorded by AI** attribution. Do not execute writes against personal financial data.
4. Show N1–N3, with explanations and no prohibited actions. Briefly show where a user can
   Disconnect in AI Connect. Rehearse revocation separately before recording if disconnecting
   would interrupt the remaining walkthrough.
5. Stop and play back the recording. Verify readable prompts/results, actual interactions,
   and no exposed secrets. Host the recording at the owner's chosen reviewer-accessible
   destination; check playback without the owner's account. A script or local filename is
   not a completed demo URL. Add the verified recording URL to the manifest and rebuild.

## Package and verify

The existing application SVG is the branding source. `assets/icon.png` is a faithful PNG
render, not a redesigned mark. Verify its contrast/legibility on light and dark surfaces.

From the repository root, use the supported Node version to validate and rebuild
`dist/plugins/ajkerhisab-0.1.0.zip`. The builder compares the archived files with
the source and allows only `plugin.json`, `mcp.json` and `assets/icon.png`.

```sh
node infrastructure/plugins/package-chatgpt.mjs --check
node infrastructure/plugins/package-chatgpt.mjs
```

The checks cover selected submission constraints; they do not replace the full Agent
Plugins schemas, live URL content inspection, legal review, reviewer login, live test cases
or the portal's scans. A complete archive alone cannot certify submission readiness.

## Portal setup after preparation

Only proceed once listing decisions, final published URLs, reviewer access, the verified demo
and the complete ZIP are ready. Uploads, submission and publication are distinct actions.

1. Select the intended OpenAI organization/project and verified publisher identity. The
   submitter must be an owner or have Apps Management Write permission.
2. Open `https://platform.openai.com/plugins` and upload the ZIP as a draft to the intended
   existing plugin, or start the initial public submission when no such plugin exists.
3. Domain verification is complete. If the portal requests a new challenge, follow its instructions. It normally asks
   for a plain-text token at `/.well-known/openai-apps-challenge` on an eligible HTTPS host.
   For the API hostname, use the [runtime challenge setting](DEPLOYMENT.md#openai-plugin-domain-verification).
   Obtain explicit approval before deploying or changing live hosting/DNS.
4. Connect the fixed MCP server using OAuth/CIMD and the dedicated account. Inspect the
   discovered eight tools and scan findings, and run the review cases against this exact
   saved version. Resolve required setup/validation failures.
5. Check imported listing, countries, cases, demo and release notes. Enter credentials only
   in secure reviewer fields. The authorized publisher completes policy/legal attestations.
6. Submit for review only when authorized and ready; record the actual review state. After
   approval, publish only with explicit authorization. Neither a successful upload nor a
   successful scan means the plugin has been approved or published.

Keep the hosted API compatible with approved schemas. OpenAI may scan hosted tool changes
automatically; package/listing updates and server URL/auth changes follow different update
flows. Re-check the current documentation before future releases.

## Diagnosing a portal connection failure

With API `LOG_LEVEL=log` (the default), filter Dokploy API logs for `McpDiagnostics` around
one Connect attempt. Compare timestamps, method, path, HTTP status, durationMs and outcome.
The API emits one event when each matching response closes. An interrupted response has
a null status. These events omit URLs with queries, credentials, bodies and tool arguments.
Share only those filtered lines. A missing event can also mean the request is still running,
logs are filtered, or a proxy failed before the API received it.

- `/api/auth/oauth2/authorize` can redirect to login or consent. A `code_redirect` indicates a
  code in the redirect, which can happen with remembered consent. It does not prove delivery.
- `/api/auth/oauth2/token` should receive a POST for the exchange. Known OAuth errors such as
  `invalid_client` and `invalid_grant` can appear when the provider exposes them. Other
  failures use HTTP categories. For `invalid_client`, check `assertionPresent` and
  `clientReason`. A missing signed assertion and a failed JWKS fetch require different
  investigations. Unknown descriptions map to `other` and are never printed. Avoid assuming a particular cause from a 400 alone.
- After deploying the ChatGPT resource default, reconnect once to obtain a fresh grant
  for MCP. Existing refresh tokens retain their original resource. On the authorization
  GET, `resourceDefaulted=true` means the API supplied the MCP target. A later token
  POST can still show `resourcePresent=false` because the code carries that target.
- For a scan retry, look for `grantType=refresh_token` on the token POST. `resourcePresent`
  indicates an explicit resource parameter. When a token response is visible to the hook,
  `refreshTokenIssued` indicates whether it includes a refresh token. A missing field is
  inconclusive. A 200 cannot prove which access token the scanner used next.
- On an MCP 401, check `accessReason`. A first `token_expired` can trigger normal renewal.
  If the retry also fails, compare its reason. `no_token_payload` means the verifier obtained
  no usable payload. `invalid_signature`, `invalid_issuer` and `invalid_audience` indicate
  JWT checks. `no_active_grant`, `grant_expired` and `token_predates_grant` indicate grant
  checks. `unclassified` means the request ended without a recorded verifier reason.
- `/mcp` can return 401 with `hasAuthorization=false` during initial discovery. Check for a
  subsequent authorized request. HTTP success alone cannot establish JSON-RPC tool success.

## Sources and verification record

Official documentation checked 2026-12-24:

- [Package format](https://developers.openai.com/plugins/build/plugins)
- [Authentication](https://developers.openai.com/plugins/build/auth)
- [Submission and publishing](https://developers.openai.com/plugins/deploy/submission)
- [Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines)
- [Agent Plugins manifest schema](https://agent-plugins.org/schemas/1.0.0/plugin.schema.json)
- [Agent Plugins MCP schema](https://agent-plugins.org/schemas/1.0.0/mcp.schema.json)

Public read-only observations from the preparation session:

- Resource metadata responds at `https://api.ajkerhisab.com/.well-known/oauth-protected-resource/mcp`.
- Authorization metadata responds at `https://app.ajkerhisab.com/.well-known/oauth-authorization-server/api/auth`;
  it advertises CIMD, PKCE S256, authorization-code and refresh grants. The path includes the
  issuer's `/api/auth` suffix; the root authorization metadata path is not the configured route.
- English privacy and terms pages are publicly reachable but explicitly not yet effective.
- These observations do not verify the full ChatGPT OAuth journey, account access, refresh,
  tool results, reviewer sign-in, publisher identity or portal review status.

Local checks (2026-12-24, supported Node 26.13.0; no dependency changes):

| Check                                  | Result                                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Package draft validation and ZIP build | Passed; exactly three allowlisted files, archived bytes match source; missing metadata reported explicitly                                                                                                         |
| Submission-mode check                  | Local ZIP validation complete. Portal checks pending.                                                                                                                                                              |
| Agent Plugins schema                   | Full `plugin.json` passed; MCP transport fields passed separately, with the OpenAI extension checked by the package script (see limitation below)                                                                  |
| Icon                                   | PNG, 512 × 512, transparency, under 5 MiB; existing mark visually inspected                                                                                                                                        |
| `pnpm lint`                            | Passed, 15 tasks (14 reused from Turbo cache)                                                                                                                                                                      |
| `pnpm typecheck`                       | Passed, 15 tasks (14 reused from Turbo cache)                                                                                                                                                                      |
| `pnpm test`                            | Passed: 491 unit tests after the reviewer implementation; unchanged package results reused from Turbo cache                                                                                                        |
| `pnpm build`                           | Passed, nine tasks (eight reused from Turbo cache)                                                                                                                                                                 |
| Marketing browser e2e                  | Full public-site suite passed 107 checks with three existing skips; authenticated-app suite passed 99 with one existing skip (206 browser passes total)                                                            |
| Support-page browser checks            | Eight locale/theme/viewport combinations passed: contact email, publisher, canonical URLs, language navigation, keyboard skip link and no horizontal overflow; desktop/light and mobile/dark screenshots inspected |
| Integration / live ChatGPT cases       | Reviewer implementation: full local integration suite passed 307 tests (API 281, database 26). Formal portal tests remain pending; they are separate from local tests.                                             |

Schema limitation: the public Agent Plugins 1.0.0 MCP JSON schema fetched on this date rejects
the per-server `extensions` property, while OpenAI's current package and submission guides
explicitly require `extensions.com.openai.auth` there. Keep the required OAuth declaration
in the actual source and archive. The transport-only schema check used an in-memory copy
without the extension; it does **not** mean the full MCP file passed that public schema.
Portal validation remains unverified. If the portal reports a format problem, inspect that
exact error before changing formats; do not drop authentication to satisfy the older schema.

Reviewer implementation verification: the full authenticated-app browser suite passed 99
checks with one existing skip, including desktop/mobile password login and Bangla dark-mode
validation. This does not establish that the new code or fixture is deployed in production.
