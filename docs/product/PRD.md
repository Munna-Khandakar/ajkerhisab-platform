# AjkerHisab — Product Requirements Document

> Status: Phase 0 draft · Owner: product · Last updated: 2026-12-20
> Sources: master product & engineering instructions; approved prototypes in `design/prototypes/dashboard` and `design/prototypes/marketing`.
> Nothing in this document is implemented yet unless [FEATURE-MATRIX.md](FEATURE-MATRIX.md) says otherwise.

## 1. Summary

| Item            | Value                                                                           |
| --------------- | ------------------------------------------------------------------------------- |
| Product         | AjkerHisab · আজকের হিসাব                                                        |
| Tagline         | আজকের হিসাব, আগামীর সঞ্চয়।                                                       |
| Domain          | ajkerhisab.com (`www.` marketing, `app.` dashboard, `api.` backend + `/mcp`)    |
| Market          | Bangladesh first                                                                |
| Defaults        | BDT (৳), integer poisha storage, Asia/Dhaka, Bangla and English                 |
| Category        | Personal finance platform that external AI clients can use through MCP          |
| Initial release | Personal Finance (V1.0 + V1.1 scope combined), calculators, optional AI Connect |

## 2. Vision

Help individuals, then families and businesses, in Bangladesh understand, track and improve their finances, with records they control and that authorized AI clients can safely work with.

## 3. Problem

- People in Bangladesh keep money across cash, bank accounts, mobile financial services (bKash, Nagad, Rocket) and credit cards. Generic tools treat MFS as an afterthought and don't use Bangladesh terminology, Bangla digits or the July–June income year.
- Spreadsheets and notebooks get transfers, card repayments and loan principal wrong, so income and expense totals are overstated.
- Tax estimation is manual and hard to connect to actual records.
- AI assistants can help, but giving them unrestricted access to financial data is unsafe.

## 4. Personas

| Persona                          | Description                                                                                        | Primary jobs                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Salaried professional (core)     | Dhaka-based employee with salary in a bank, daily spending in cash and bKash/Nagad, a credit card. | Track spending, budget monthly, save for goals, estimate income tax.              |
| Freelancer / side-income earner  | Receives irregular freelance income alongside a job or as main income.                             | Separate income sources, forecast annual income, estimate tax.                    |
| New user (empty workspace)       | First-time sign-up with no history.                                                                | Fast onboarding, add accounts and opening balances, first transaction.            |
| Lender / borrower                | Lends to or borrows from family, friends or a bank.                                                | Track principal vs interest, partial repayments, due dates.                       |
| AI-assisted user                 | Uses ChatGPT, Claude or another MCP client.                                                        | Ask questions about their finances, let the AI propose transactions they approve. |
| Prospective business/family user | Interested in later features.                                                                      | Discover upcoming features and register interest.                                 |

## 5. V1 scope (initial release)

The prototype's "Personal Finance launch" combines the planned V1.0 and V1.1. See [FUNCTIONAL-REQUIREMENTS.md](FUNCTIONAL-REQUIREMENTS.md) for numbered requirements.

| Area             | In scope                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Platform         | Google and email sign-in, sessions, 4-step onboarding, one personal workspace per user (multi-workspace model underneath), feature availability, settings, data export, account deletion, activity/audit log |
| Dashboard        | Liquid balance, income, expenses, cash flow, trend, spending breakdown, budgets, goals, upcoming bills, spending pace, top payees, customizable widgets, dismissible getting-started checklist               |
| Accounts         | Cash, bank, bKash, Nagad, Rocket, credit card, savings, other; opening balances; groups; history; archive; statement comparison (reconcile)                                                                  |
| Transactions     | Income, expense, transfer, card payment, splits (2–10 lines), linked refunds, reversals, categories, payees, tags, notes, filters/search, CSV import/export                                                  |
| Organization     | Categories, payees, tags, account groups; archive/restore keeps historical references                                                                                                                        |
| Planning         | Monthly and category budgets, savings goals (virtual allocations), bills and subscriptions with partial payments, recurring templates                                                                        |
| Debt & lending   | Borrowed/lent principal, repayments/collections, optional separate interest, due dates, outstanding balances                                                                                                 |
| Reports          | Overview, cash flow, spending by category, net worth, budget performance, savings and debt summaries, export                                                                                                 |
| Calculators      | Savings, loan (fixed rate), Bangladesh income tax (workspace-linked authenticated version plus manual public version)                                                                                        |
| AI Connect       | Remote MCP endpoint, OAuth consent, scoped read tools, recording new transactions (never editing or deleting), connected applications, activity, revocation                                                  |
| Explore Features | Personal Finance and AI Connect available; 11 future features locked as Coming Soon with Notify me                                                                                                           |
| Localization     | Bangla/English UI, Bangla and Latin digit input, BDT formatting, Asia/Dhaka, July–June income year                                                                                                           |
| Marketing        | Landing page, public calculators, upcoming features, FAQ, privacy, terms, SEO, sitemap                                                                                                                       |

## 6. Non-goals (V1)

- **No pricing, subscriptions, checkout, billing or payment gateways.**
- **No direct bank, bKash, Nagad, Rocket or card integrations, sync or "connected account" claims.** All accounts are tracked manually or by CSV import.
- **AI is never the calculation engine.** Tax, budget and report numbers come from deterministic code in `@ajkerhisab/calculators` and the ledger.
- No AI edits, reversals or deletions. External clients can record new transactions with a scope the user grants (decided 2026-12-23); each is marked and logged.
- No tax return preparation or filing, and no guarantee of tax liability. The calculator gives an illustrative estimate only.
- No investment advice or loan offers.
- No family, business, POS, inventory, invoicing, purchasing, restaurant, property, mess, freelance-project, automation or connected-workspace functionality. These appear only as Coming Soon.
- No multi-currency balances in V1. The currency column exists, but only BDT is enabled.
- No native mobile apps, no microservices, no Kubernetes.
- No reuse of, migration from, or dependency on the existing POS/restaurant/inventory repositories.

## 7. Success criteria

### Launch-readiness (must be true before production)

| #   | Criterion                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Every V1 feature in the matrix reaches **Tested**: business logic, persistence, authorization, tests and UI states all exist.               |
| S2  | Reports reconcile with the ledger: for every workspace, the sum of journal lines per account equals the reported balance (automated check). |
| S3  | Automated cross-workspace leakage tests pass for every REST resource and MCP tool.                                                          |
| S4  | Tax rules are re-verified against the official Finance Act source, versioned and covered by boundary tests.                                 |
| S5  | MCP compatibility spike documents which clients work, including ChatGPT, and any limitations.                                               |
| S6  | Backup and restore is tested end to end on staging.                                                                                         |
| S7  | Bangla UI coverage is complete for all user-facing strings, and accessibility QA (keyboard and screen reader) is done.                      |

### Product metrics (post-launch, to be instrumented privately — no financial data in analytics)

- Onboarding completion rate (signup → workspace ready).
- Activation: at least one account and 5 transactions within 7 days.
- Week-4 retention of activated users.
- Share of users who set a budget or goal.
- AI Connect: authorizations, transactions recorded by AI and later reversed, revocations.
- Interest registrations per Coming Soon feature (input for prioritization).

## 8. Key product rules

1. Transfers, card payments, opening balances, loan principal and savings allocations never count as income or expense.
2. Posted history is never edited in place. Corrections go through reversal (and re-entry) or controlled edit workflows that are audited.
3. Every financial record belongs to exactly one workspace. Workspaces are isolated by default.
4. Hiding a menu item is not enough: the backend enforces feature availability.
5. The UI says "Features", never "Modules".
6. Public calculators work without sign-in, and their inputs are not persisted or sent to analytics.
7. An AI client's connection is a separate grant from the user's login. Signing in with Google doesn't authorize an AI client.

## 9. Risks

| Risk                                                               | Impact                                    | Mitigation                                                                                           |
| ------------------------------------------------------------------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Ledger design errors                                               | Wrong balances and reports, loss of trust | Design the ledger before writes; balanced-entry DB constraints; reconciliation tests; property tests |
| Tax rules wrong or outdated                                        | User harm, reputation                     | Versioned rules, official-source citation, verification gate, prominent disclaimers                  |
| Cross-tenant data leak                                             | Severe                                    | Backend workspace scoping, composite keys, RLS evaluation, automated leakage tests                   |
| MCP client incompatibility (ChatGPT etc.)                          | AI Connect can't launch as designed       | Early Phase 6 spike; document limitations; don't block core launch on it                             |
| Auth provider choice affects MCP OAuth                             | Rework                                    | Evaluate MCP authorization-server requirements in the auth ADR (Phase 2)                             |
| Very new framework majors (Next 16, Astro 7, Nest 12, TS 6, Zod 4) | Gaps in docs and ecosystem                | Pin versions, read bundled docs, keep framework-specific code thin                                   |
| Single self-hosted VPS                                             | Downtime, data loss                       | Encrypted off-site backups, tested restore, monitoring                                               |
| Scope creep into future features                                   | Delayed launch                            | Coming Soon placeholders only; feature matrix governance                                             |
| Incomplete Bangla translation                                      | Poor local UX                             | i18n keys from day one; translation completeness check in CI                                         |
