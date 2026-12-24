# AjkerHisab — Feature Matrix

> Last updated: 2026-12-23 (Phase 3 review; Phase 6 AI Connect).
> Statuses: **Not started** · **In progress** · **Implemented** · **Tested** · **Ready for production** · **Coming Soon**
> Definition: _Implemented_ = business logic + persistence + authorization + UI states. _Tested_ = Implemented + passing unit/integration/E2E tests as relevant. A rendering UI alone is never _Implemented_.
> Update this file in the same change that moves a feature's status.

## Engineering foundation (Phase 1)

| Item                                                                  | Status      | Notes                                                                                                                       |
| --------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| pnpm + Turborepo monorepo                                             | Tested      | Phase 1                                                                                                                     |
| Astro marketing scaffold                                              | Tested      | Phase 1                                                                                                                     |
| Next.js dashboard scaffold                                            | Tested      | Phase 1                                                                                                                     |
| NestJS API scaffold, health checks                                    | Tested      | Phase 1                                                                                                                     |
| Shared packages (ui, contracts, db, calculators, money, i18n, config) | Tested      | Phase 1                                                                                                                     |
| Local Docker Compose infrastructure                                   | Tested      | Phase 1                                                                                                                     |
| Drizzle migrations and seed workflow                                  | Tested      | Phase 1. Only the `feature_catalog` table.                                                                                  |
| Environment validation                                                | Tested      | Phase 1                                                                                                                     |
| Design tokens from prototypes                                         | Tested      | Phase 1                                                                                                                     |
| Production Dockerfiles                                                | Tested      | Phase 1                                                                                                                     |
| CI foundation (GitHub Actions)                                        | Implemented | Workflow written (Phase 2 adds Postgres + Mailpit to integration and e2e); first run happens once the GitHub remote exists. |
| Dokploy deployment strategy (documented)                              | Implemented | Phase 1. No deployment performed.                                                                                           |

> Phase 1 statuses are set to their final values by the main implementation thread in [PROGRESS.md](../engineering/PROGRESS.md) when Phase 1 completes.

## Platform

| Feature              | Sub-feature                                                                    | Status                                                                            |
| -------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Authentication       | Google sign-in                                                                 | Implemented (not verified end to end: no OAuth credentials yet)                   |
|                      | Email sign-in (magic link)                                                     | Tested                                                                            |
|                      | Sessions, session list and revocation                                          | Tested                                                                            |
|                      | Account linking                                                                | Implemented (Google → existing email account; needs Google credentials to verify) |
|                      | Data export (profile, workspaces, activity, ledger, planning; JSON or CSV ZIP) | Tested                                                                            |
|                      | Account deletion                                                               | Tested                                                                            |
| Onboarding           | Profile/language/theme, goals, accounts, review (4 steps)                      | Tested                                                                            |
|                      | Accounts and opening balances step                                             | Tested                                                                            |
| Workspaces           | Personal workspace, membership, roles, permissions                             | Tested                                                                            |
|                      | Invitations, multiple members                                                  | Not started (not in V1)                                                           |
| Feature availability | Catalog, server enforcement, Explore Features, Notify me                       | Tested                                                                            |
| App shell            | Nested navigation, breadcrumbs, ⌘K search, theme, language, responsive drawer  | Tested                                                                            |
|                      | Notifications                                                                  | Tested (in-app: bills, scheduled transactions, debts, budgets; read per member)   |
| Themes               | Light blue glass (brand since 2026-12-23), charcoal dark, follows device       | Tested                                                                            |
| Activity / audit log | Append-only, redacted, workspace activity page                                 | Tested (filters: area, who, dates)                                                |
| Settings             | Profile, preferences, sessions, sign-in methods, data                          | Tested                                                                            |
| Security baseline    | CSRF (Origin), CORS, headers, rate limits, request ids                         | Tested (CSP pending, Phase 7)                                                     |

## Personal Finance

| Feature        | Sub-feature                                                                                         | Status                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Ledger         | Double-entry journal, balances, idempotency                                                         | Tested                                                                                                               |
| Dashboard      | KPIs                                                                                                | Tested (liquid balance, income, expenses, net cash flow; month)                                                      |
|                | Widgets and customization                                                                           | Tested (12 widgets; defaults from onboarding objectives; per-member layout, show/hide, order, reset)                 |
|                | Getting-started checklist, empty states                                                             | Tested (every step from real data; no-accounts state; widget empty states)                                           |
|                | Accounts panel (liquid balance, balances)                                                           | Tested                                                                                                               |
|                | Rule-based insights                                                                                 | Tested (budgets, bills, debts, spending vs last month, goals)                                                        |
| Accounts       | Types: cash, bank, bKash, Nagad, Rocket, card, savings, other asset (owed or lent → Debt & lending) | Tested                                                                                                               |
|                | Opening balances (against equity, never income)                                                     | Tested                                                                                                               |
|                | Groups (defaults, CRUD, assign)                                                                     | Tested                                                                                                               |
|                | Details, history, balance history                                                                   | Tested (running balance per posting on account details; Net worth shows the workspace's history, not each account's) |
|                | Archive                                                                                             | Tested                                                                                                               |
|                | Reconcile (statement comparison)                                                                    | Tested (difference on any date, matching checkpoints only)                                                           |
| Transactions   | Income and expense                                                                                  | Tested (create, list by month, details, edit as correction)                                                          |
|                | Transfers                                                                                           | Tested (between asset accounts; edit as correction)                                                                  |
|                | Card payments                                                                                       | Tested (capped at what the card owes)                                                                                |
|                | Splits                                                                                              | Tested (expenses, 2–10 categories, must add up exactly)                                                              |
|                | Refunds                                                                                             | Tested (unsplit expenses, capped at the expense)                                                                     |
|                | Reversals                                                                                           | Tested (shown as Reversed; not while refunds exist)                                                                  |
|                | Search and filters                                                                                  | Tested (text, date range, account, category, payee, tag)                                                             |
|                | CSV export                                                                                          | Tested (filtered view; splits, payee, tags; formula-safe)                                                            |
|                | CSV import (preview, duplicates)                                                                    | Tested (preview, row errors, duplicates, idempotent commit)                                                          |
| Organization   | Categories and subcategories                                                                        | Tested (17 defaults; one level; archive with subcategories)                                                          |
|                | Payees                                                                                              | Tested (payee/payer/both, archive and restore)                                                                       |
|                | Tags                                                                                                | Tested (5 defaults, colour, archive and restore)                                                                     |
| Budgets        | Monthly and category budgets, progress, history                                                     | Tested (overall + category, subcategories included, copy)                                                            |
| Savings goals  | Goals, allocations, estimates, lifecycle                                                            | Tested (virtual, append-only history, pace, linked warning)                                                          |
| Bills          | Bills and subscriptions, partial payments, reminders                                                | Tested (partial/full, next once, reverse reopens; in-app reminders)                                                  |
| Recurring      | Templates, anchored recurrence, safe generation                                                     | Tested (record or skip when due, month-end anchor, no duplicates)                                                    |
| Debt & lending | Borrowed and lent, repayments, interest, settlement                                                 | Tested (moved or existing, interest separate, reverse, cancel)                                                       |
| Reports        | Income vs expenses, cash flow                                                                       | Tested (monthly; last 12 months, calendar or fiscal year)                                                            |
|                | Spending by category                                                                                | Tested (subcategories roll up; income by source too)                                                                 |
|                | Balances and net worth                                                                              | Tested (month-end series; debts and archived accounts included)                                                      |
|                | Budget, savings and debt summaries                                                                  | Tested (per period; matches Budgets, goals and debts pages)                                                          |
|                | Export                                                                                              | Tested (CSV per report, audited; print layout)                                                                       |

## Calculators and localization

| Feature      | Sub-feature                                        | Status                                                                                                  |
| ------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Calculators  | Savings (public and app)                           | Public: Tested (en/bn); app: Tested (P5-03; browser test in English, Bangla checked by hand)            |
|              | Loan (public and app)                              | Public: Tested (en/bn); app: Tested (en/bn, P5-04; Bangla in the localization browser test)             |
|              | Income tax: public manual                          | Public: Tested (en/bn), marketing site                                                                  |
|              | Income tax: workspace-linked estimate and forecast | Tested: `/tools/tax`, saved scenarios (P5-07); Bangla title and notice in the localization browser test |
|              | Tax rule verification against official source      | Done: Finance Act 2026, checked by the project owner 2026-12-22 (P5-05); reviewed again each year       |
|              | Tax savings goal                                   | Tested: pre-filled savings goal from the estimate (P5-07; the browser test checks the pre-fill)         |
|              | All calculators page (`/tools`)                    | Tested: a card per calculator (Phase 5 review)                                                          |
| Localization | Bangla and English UI                              | Tested: `@ajkerhisab/i18n` en/bn catalogs; Bangla copy awaits a native-speaker review                   |
|              | Bangla digit input, BDT formatting                 | Tested: `@ajkerhisab/money` parse/format accept and show Bangla digits                                  |
|              | Asia/Dhaka dates, July–June income year            | Tested: dates in Asia/Dhaka (API and web); tax uses the July–June income year (P5)                      |

## AI Connect (MCP)

| Feature                               | Sub-feature                                                  | Status                                                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compatibility spike                   | ChatGPT, Claude, other clients                               | Done (P6-01, desk research and local proof; live tests on staging)                                                                                                   |
| MCP transport and OAuth authorization | OAuth server, consent screen, grants, token check            | Tested (P6-02 OAuth and consent; P6-03 transport)                                                                                                                    |
| Read tools                            | accounts, transactions, summary, budgets, goals, bills       | Tested (P6-03)                                                                                                                                                       |
| Record tool                           | record income, expense, transfer, card payment               | Tested (P6-04, replaces drafts: decided 2026-12-23)                                                                                                                  |
| Approvals                             | review, approve, reject                                      | Not planned (no drafts: AI records directly, 2026-12-23)                                                                                                             |
| Connected applications                | list, details, last use, expiry                              | Tested (P6-05)                                                                                                                                                       |
| Revocation                            | Disconnect; stops the next call; records stay                | Tested (P6-05)                                                                                                                                                       |
| Activity audit                        | —                                                            | Tested (P6-06: every tool call with its result, Activity tab)                                                                                                        |
| Tool explorer                         | —                                                            | Tested (P6-06: read tools with the grant's own scopes)                                                                                                               |
| Rate limiting                         | —                                                            | Tested (P6-03: per grant and per user; shown in P6-06)                                                                                                               |
| Security tests                        | tokens, grants, tool surface, kill switches, redaction       | Tested (P6-07, SECURITY.md §12 MCP rows)                                                                                                                             |
| ChatGPT directory publication         | package, listing, review cases, demo, publisher verification | In preparation — [submission checklist](../engineering/CHATGPT-PLUGIN-SUBMISSION.md); final policies, reviewer access, live review evidence and portal steps pending |

Reviewer password access and synthetic fixture: tested locally (unit, integration and desktop/mobile browser);
fixed `demo@ajkerhisab.com`, optional/default off, [ADR-0011](../adr/0011-reviewer-account.md).
Optional API startup provisioning synchronizes the marked reviewer password and preserves ledger history. Production setup and reviewer login verification remain pending.

## Marketing site

| Feature                           | Status                                                                                                                                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing page (prototype sections) | Tested — Bangla default at `/`, English at `/en/`; light/dark, keyboard-accessible sample preview, layered hero, asymmetric stories, local fonts and reduced motion                                               |
| Public calculators (islands)      | Tested — savings, fixed-rate loan EMI, and manual ordinary-income tax estimate; en/bn, browser-only, local scenario download and print/PDF. Full gross-income tax preparation remains outside this public subset. |
| Coming Soon section               | Tested — six grouped cards; links to the existing workspace feature catalog; no public notification collection                                                                                                    |
| FAQ                               | Tested — native details, localized answers matching current product availability                                                                                                                                  |
| Privacy policy and terms          | Review drafts — bilingual pages and footer links; visibly not effective, noindex, excluded from sitemap. Owner-supplied operator/contact added; providers, retention and policy approval pending.                 |
| Public support                    | Prepared — bilingual support pages and footer links using the owner-supplied name and email; production publication and live verification pending.                                                                |
| SEO, metadata, sitemap            | Implemented — localized Open Graph/Twitter images and alt text, canonical/language alternates, sitemap and host-aware robots. Launch-domain configuration must be confirmed before deployment.                    |

The marketing page presents accounts as available, and transactions, budgets, goals, AI
Connect as planned. Dashboard amounts are fictional sample data;
the preview does not call authenticated APIs. The landing implementation does not change
the delivery status of any application feature. The public tax rules were checked against
Finance Act 2026 Schedule 2; it estimates ordinary individual income only and uses separately
verified rebate, surcharge and adjustable tax-paid amounts. Legal publication, public
notification collection (Q-08), app font hosting, and deployment remain separate work.

The sample account cards, dashboard Overview/Accounts lists and floating bKash card use
the owner's supplied images through one shared renderer, with locally optimized images,
source records, and support for both languages and themes.

## Operations

| Feature                                      | Status      |
| -------------------------------------------- | ----------- |
| Staging environment                          | Not started |
| Production environment                       | Not started |
| Automated encrypted off-site backups         | Not started |
| Restore procedure validated                  | Not started |
| Monitoring, error reporting, structured logs | Not started |

## Future features (locked in Explore Features)

| Catalog key (app prototype) | Feature                | Category       | Marketing group       | Status      |
| --------------------------- | ---------------------- | -------------- | --------------------- | ----------- |
| `sharing`                   | Family & Collaboration | Shared finance | Family Finance        | Coming Soon |
| `automations`               | Automations            | Intelligence   | Automations           | Coming Soon |
| `invoices`                  | Invoicing              | Business       | Freelance & Invoicing | Coming Soon |
| `inventory`                 | Inventory              | Business       | Business & POS        | Coming Soon |
| `purchases`                 | Purchasing             | Business       | Business & POS        | Coming Soon |
| `pos`                       | Point of Sale          | Business       | Business & POS        | Coming Soon |
| `restaurant`                | Restaurant             | Industry       | Mess & Restaurant     | Coming Soon |
| `property`                  | Property management    | Industry       | Property Management   | Coming Soon |
| `projects`                  | Projects & freelance   | Business       | Freelance & Invoicing | Coming Soon |
| `mess`                      | Mess management        | Shared finance | Mess & Restaurant     | Coming Soon |
| `connections`               | Connected workspaces   | Shared finance | Automations           | Coming Soon |

Business Finance (named in the master instructions) has no separate catalog entry in the prototype. It's covered by the Business-category features. See open question Q-09 in [IMPLEMENTATION-PLAN.md](../engineering/IMPLEMENTATION-PLAN.md).
