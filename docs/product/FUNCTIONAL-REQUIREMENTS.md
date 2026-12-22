# AjkerHisab — Functional Requirements

> Status: Phase 0 draft · Last updated: 2026-12-20
> Route references (`#route`) point to the dashboard prototype (`design/prototypes/dashboard`, hash routes). Production routes may differ: see the route map in §1.
> Requirement IDs are stable. Add new ones at the end of a section, and never renumber them.
> General acceptance rule (applies to every FR): the backend enforces it (identity, workspace membership, permission, feature availability); it persists; it has tests; it has empty, loading, error and success states; and it works in Bangla and English, light and dark, on desktop, tablet and mobile.

## 1. Page inventory

### 1.1 Dashboard application (prototype: 38 routes covered by `tests/smoke.cjs`)

| #   | Prototype route          | Page                                  | Proposed Next.js route                    | Nav group                           |
| --- | ------------------------ | ------------------------------------- | ----------------------------------------- | ----------------------------------- |
| 1   | `login`                  | Sign in (Google / email / guest demo) | `/login`                                  | —                                   |
| 2   | `onboarding`             | 4-step onboarding                     | `/onboarding`                             | —                                   |
| 3   | `dashboard`              | Dashboard                             | `/[workspace]/dashboard`                  | Main menu                           |
| 4   | `transactions`           | All transactions                      | `/[workspace]/transactions`               | Main menu › Transactions            |
| 5   | `transactions/income`    | Income                                | `…/transactions?type=income` or sub-route | Main menu › Transactions            |
| 6   | `transactions/expense`   | Expenses                              | `…/transactions/expense`                  | Main menu › Transactions            |
| 7   | `transactions/transfer`  | Transfers                             | `…/transactions/transfer`                 | Main menu › Transactions            |
| 8   | `transactions/recurring` | Recurring templates                   | `…/transactions/recurring`                | Main menu › Transactions            |
| 9   | `accounts`               | Accounts & wallets                    | `…/accounts`                              | Main menu › Accounts                |
| 10  | `accounts/transfers`     | Account transfers                     | `…/accounts/transfers`                    | Main menu › Accounts                |
| 11  | `budgets`                | Budgets                               | `…/budgets`                               | Financial planning                  |
| 12  | `goals`                  | Savings goals                         | `…/goals`                                 | Financial planning                  |
| 13  | `bills`                  | Bills & subscriptions                 | `…/bills`                                 | Financial planning                  |
| 14  | `debt`                   | Debt & lending overview               | `…/debt`                                  | Financial planning › Debt & lending |
| 15  | `debt/borrowed`          | Money borrowed                        | `…/debt/borrowed`                         | Financial planning › Debt & lending |
| 16  | `debt/lent`              | Money lent                            | `…/debt/lent`                             | Financial planning › Debt & lending |
| 17  | `reports`                | Reports overview                      | `…/reports`                               | Insights & tools › Reports          |
| 18  | `reports/cashflow`       | Cash flow                             | `…/reports/cashflow`                      | Insights & tools › Reports          |
| 19  | `reports/spending`       | Spending                              | `…/reports/spending`                      | Insights & tools › Reports          |
| 20  | `reports/networth`       | Net worth                             | `…/reports/networth`                      | Insights & tools › Reports          |
| 21  | `tools`                  | All calculators                       | `…/calculators`                           | Insights & tools › Calculators      |
| 22  | `tools/tax`              | Income Tax Calculator                 | `…/calculators/tax`                       | Insights & tools › Calculators      |
| 23  | `tools/savings`          | Savings Calculator                    | `…/calculators/savings`                   | Insights & tools › Calculators      |
| 24  | `tools/loan`             | Loan Calculator                       | `…/calculators/loan`                      | Insights & tools › Calculators      |
| 25  | `connect`                | AI Connect overview                   | `…/ai-connect`                            | Insights & tools                    |
| 26  | `connect/apps`           | Connected applications                | `…/ai-connect/apps`                       | AI Connect tab                      |
| 27  | `connect/approvals`      | Draft approvals                       | `…/ai-connect/approvals`                  | AI Connect tab                      |
| 28  | `connect/activity`       | AI activity                           | `…/ai-connect/activity`                   | AI Connect tab                      |
| 29  | `connect/tools`          | Tool explorer                         | `…/ai-connect/tools`                      | AI Connect tab                      |
| 30  | `connect/guide`          | Connection guide                      | `…/ai-connect/guide`                      | AI Connect tab                      |
| 31  | `modules/automations`    | Automations (locked)                  | `…/features/automations`                  | Insights & tools (Soon)             |
| 32  | `categories`             | Categories                            | `…/organization/categories`               | Manage › Organization               |
| 33  | `payees`                 | Payees                                | `…/organization/payees`                   | Manage › Organization               |
| 34  | `tags`                   | Tags                                  | `…/organization/tags`                     | Manage › Organization               |
| 35  | `groups`                 | Account groups                        | `…/organization/groups`                   | Manage › Organization               |
| 36  | `modules`                | Explore Features                      | `…/features`                              | Manage                              |
| 37  | `activity`               | Activity log                          | `…/activity`                              | Manage                              |
| 38  | `settings`               | Settings                              | `…/settings`                              | Manage                              |

Shell (all workspace pages): brand, workspace picker ("My Personal Finance · Private workspace · BDT"), a primary **Add transaction** action placed before the nav groups, collapsible nested navigation (Main menu → Financial planning → Insights & tools → Manage), breadcrumbs, page search (⌘K), বাংলা/EN toggle, theme toggle, notifications, a profile/sign-out area and a mobile menu.

### 1.2 Marketing site (prototype `design/prototypes/marketing/index.html`)

| Section                  | Anchor               | Notes                                                                                                         |
| ------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------- |
| Header + nav             | —                    | Personal Finance, AI Connect, Calculators, Coming Soon, FAQ; বাংলা/EN; theme; Sign in; Get started; skip link |
| Hero + dashboard preview | `#main`              | Tabbed product preview using illustrative data                                                                |
| Personal Finance         | `#personal`          | Feature highlights                                                                                            |
| AI Connect               | `#ai-connect`        | Example AI requests; illustrative only                                                                        |
| Calculators              | `#calculators`       | Public income tax, savings and loan EMI calculators (React islands)                                           |
| Made for Bangladesh      | `#bangladesh`        | MFS, Bangla, BDT, July–June year                                                                              |
| Trust / data & privacy   | `#trust`             | Intended behavior, not claims of completed infrastructure                                                     |
| Coming Soon              | `#upcoming`          | 6 grouped cards with Notify me                                                                                |
| FAQ                      | `#faq`               | —                                                                                                             |
| Closing CTA + footer     | —                    | Product, Tools, Support links                                                                                 |
| Legal pages              | `/privacy`, `/terms` | Required; not in prototype                                                                                    |

### 1.3 Dialogs and forms (prototype `modal(...)` inventory)

Add transaction · Split expense · Transaction details · Reverse posted record · Import transactions · Review import · Add account · Assign account group · Assign accounts · Reconcile account · Add bill or subscription · Record bill payment · New recurring template · Record scheduled transaction · Create savings goal · Savings history · Record borrowing or lending · Create tax savings goal · Customize dashboard · Edit profile · Notifications · Search pages · Authorize ‹client› (consent) · Application access · Disconnect ‹client› · Review application draft · Copy MCP endpoint · Test a tool · Simulated tool result · Reset guest sample data · Replace local walkthrough · Reset prototype.

The last three are prototype-only. Production replaces them with a guest demo strategy, which is an open question.

## 2. Key journeys

| ID  | Journey             | Steps (prototype)                                                                                                                                                                                                                                                | Key rules                                                                                                                                                                     |
| --- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1  | Sign up and onboard | `login` → Google or email → `onboarding`: (1) Profile: name, language (default Bangla), theme · (2) Objectives: track, budget, save, bills, debt, AI · (3) Accounts: Cash/Bank/bKash/Nagad/Rocket/Card, optional opening balances · (4) Review → workspace ready | Creates 1 personal workspace in BDT and Asia/Dhaka. Objectives choose the dashboard widgets and which nav groups start expanded. Opening balances post as equity, not income. |
| J2  | Guest demo          | `login` → Try guest demo                                                                                                                                                                                                                                         | Fictional data, kept separate from the user's private workspace. Production approach is open (Q-07).                                                                          |
| J3  | Add income/expense  | Add transaction → type, amount (Bangla/Latin digits, ≤2 decimals), date, account, category, payee, tags, note                                                                                                                                                    | Amount > 0, at most 2 decimals, within range                                                                                                                                  |
| J4  | Transfer            | Add transaction → Transfer → from/to account                                                                                                                                                                                                                     | Not income or expense. Both balances change.                                                                                                                                  |
| J5  | Card payment        | Add transaction → Card payment → bank → card                                                                                                                                                                                                                     | Reduces card liability. Not an expense.                                                                                                                                       |
| J6  | Split expense       | Split expense → 2–10 category lines                                                                                                                                                                                                                              | Lines must sum exactly to the total. Category reports use the lines.                                                                                                          |
| J7  | Refund              | Transaction details → refund (unsplit expense)                                                                                                                                                                                                                   | Linked to the original. Cannot exceed the remaining refundable amount.                                                                                                        |
| J8  | Reversal            | Transaction details → Reverse posted record                                                                                                                                                                                                                      | The original is kept and marked reversed. A reversing entry is posted.                                                                                                        |
| J9  | Bill payment        | Bills → Record bill payment (partial or full)                                                                                                                                                                                                                    | Partial → status _Partial_. Full → _Paid_, and the next occurrence is created once.                                                                                           |
| J10 | Recurring           | New recurring template → Record scheduled transaction                                                                                                                                                                                                            | Anchored dates (31st → 28 Feb → 31 Mar). No duplicate occurrence.                                                                                                             |
| J11 | Savings allocation  | Goals → add contribution                                                                                                                                                                                                                                         | Virtual allocation. Liquid balance and expenses don't change.                                                                                                                 |
| J12 | Debt                | Record borrowing/lending → repayment with optional interest                                                                                                                                                                                                      | Principal changes the outstanding amount only. Interest is a separate expense or income.                                                                                      |
| J13 | CSV import          | Import → paste/file (`date,type,amount_bdt,category,description`) → Review import → confirm                                                                                                                                                                      | Validation, preview, per-row errors, duplicate detection, idempotent commit                                                                                                   |
| J14 | Tax estimate        | `tools/tax` → income year → Auto / Selected / Manual → taxpayer details → Estimate or Forecast → Print → optional tax goal                                                                                                                                       | Read-only on the ledger. Uses only posted entries in the income year.                                                                                                         |
| J15 | AI connect          | External client adds the MCP URL → OAuth → consent (workspace + scopes) → approve or deny → appears in Connected applications                                                                                                                                    | No manual agent registration. Deny records an audit event.                                                                                                                    |
| J16 | AI draft approval   | Client proposes a draft → `connect/approvals` → review → approve or reject                                                                                                                                                                                       | Only the user approves. Approval is idempotent. Approval posts through normal validation.                                                                                     |
| J17 | Revoke              | Connected applications → Disconnect                                                                                                                                                                                                                              | Grant revoked, its pending drafts cancelled, further calls rejected                                                                                                           |
| J18 | Explore Features    | `modules` → Notify me / undo                                                                                                                                                                                                                                     | Interest stored per user. No email is sent in V1 unless built.                                                                                                                |

## 3. Requirements

### 3.1 Authentication and account (Phase 2)

| ID          | Requirement                                                             | Acceptance criteria                                                                                                      |
| ----------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| FR-AUTH-001 | Sign in and register with Google                                        | Verified Google identity creates or links a user. First login goes to onboarding.                                        |
| FR-AUTH-002 | Secure email-based sign-in (passwordless or as decided in the auth ADR) | Email is verified before the account is usable. Rate-limited. Delivered via Mailpit locally.                             |
| FR-AUTH-003 | Sessions                                                                | Secure httpOnly cookie, rotation on login, logout invalidates the server session                                         |
| FR-AUTH-004 | Session management                                                      | User can list and revoke active sessions in Settings                                                                     |
| FR-AUTH-005 | Account linking                                                         | Same verified email links Google and email identities, by explicit rules only                                            |
| FR-AUTH-006 | Data export                                                             | User can download all workspace data (CSV/JSON). The export is audited.                                                  |
| FR-AUTH-007 | Account deletion                                                        | Confirmed deletion removes or anonymizes user data per the retention policy, revokes sessions and grants, and is audited |

### 3.2 Onboarding and workspace (Phase 2) — `#onboarding`

| ID         | Requirement                           | Acceptance criteria                                                                                                                                                                                                    |
| ---------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-ONB-001 | 4-step onboarding (J1)                | Each step validates. Back and forward keep entries. Defaults: Bangla, BDT, Asia/Dhaka.                                                                                                                                 |
| FR-ONB-002 | Objectives drive personalization      | Widgets and expanded nav groups match the objectives (prototype mapping: track → trend, recent; budget → budgets, pace; save → goals; bills → bills; debt → debt; ai → AI Connect). All released pages stay reachable. |
| FR-ONB-003 | Initial accounts and opening balances | Selected account types are created. Non-zero balances post as opening-balance equity entries (Phase 3 dependency).                                                                                                     |
| FR-WS-001  | Personal workspace                    | Exactly 1 personal workspace per user in V1. The user is its owner.                                                                                                                                                    |
| FR-WS-002  | Workspace context                     | Every workspace route resolves the workspace server-side and checks membership                                                                                                                                         |
| FR-WS-003  | Workspace types modeled               | Type enum supports personal, family, business, restaurant, freelance, property, mess. Only personal can be created.                                                                                                    |

### 3.3 Feature availability — `#modules`, `#modules/automations`

| ID          | Requirement             | Acceptance criteria                                                                                                                                                                                                                                                                   |
| ----------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-FEAT-001 | Central feature catalog | Catalog lists 13 features: Personal Finance (core), AI Connect (optional), and 11 future features: Family & Collaboration, Automations, Invoicing, Inventory, Purchasing, Point of Sale, Restaurant, Property management, Projects & freelance, Mess management, Connected workspaces |
| FR-FEAT-002 | States                  | coming_soon, available, enabled, disabled. Per workspace: enabled or disabled.                                                                                                                                                                                                        |
| FR-FEAT-003 | Backend enforcement     | Calls to a disabled or Coming Soon feature return 403 with a stable error code, in REST and MCP                                                                                                                                                                                       |
| FR-FEAT-004 | Explore Features page   | Grouped by category, shows status badge ("Coming soon / শীঘ্রই আসছে"), description and capability bullets                                                                                                                                                                              |
| FR-FEAT-005 | Notify me               | Register or undo interest, once per user per feature. Shown as "Interest registered · undo".                                                                                                                                                                                          |
| FR-FEAT-006 | AI Connect toggle       | Disabling AI Connect revokes or suspends active grants and cancels pending drafts (prototype `toggleConnect`). Re-enabling doesn't restore the grants.                                                                                                                                |
| FR-FEAT-007 | No "Modules" wording    | No user-facing string contains "module". The UI uses "Features".                                                                                                                                                                                                                      |

### 3.4 Dashboard — `#dashboard`

| ID          | Requirement               | Acceptance criteria                                                                                                                                                                                                                                                                       |
| ----------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-DASH-001 | KPIs                      | Liquid balance (cash + bank + wallets; excludes card liabilities and savings allocations), monthly income, expenses, net cash flow. All from the ledger. Implemented (P3-11): `GET /summary`; net cash flow is the change in liquid accounts (prototype); balances as of the month's end. |
| FR-DASH-002 | Widgets                   | trend (income vs expenses, 6 months), spending breakdown, recent transactions, monthly budgets, accounts, upcoming bills, savings goals, spending pace, top payees                                                                                                                        |
| FR-DASH-003 | Customize dashboard       | Choose and order widgets. The choice persists per user per workspace.                                                                                                                                                                                                                     |
| FR-DASH-004 | Getting-started checklist | Steps reflect real completion, and the checklist can be dismissed                                                                                                                                                                                                                         |
| FR-DASH-005 | Empty state               | New workspace shows no NaN or ৳0 noise, just guided actions                                                                                                                                                                                                                               |
| FR-DASH-006 | Insights                  | Rule-based (deterministic) insights only, e.g. spending pace vs budget                                                                                                                                                                                                                    |

### 3.5 Accounts — `#accounts`, `#accounts/transfers`, `#groups`

| ID         | Requirement     | Acceptance criteria                                                                                                                                                                                                                                                                                  |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-ACC-001 | Account types   | Cash, Bank, bKash, Nagad, Rocket (mobile wallet), Credit card, Savings, Other. Credit cards and loans are liabilities.                                                                                                                                                                               |
| FR-ACC-002 | Opening balance | Posted against Opening Balance Equity. Never income.                                                                                                                                                                                                                                                 |
| FR-ACC-003 | Account groups  | CRUD groups, assign accounts. Defaults: Cash & mobile wallets, Bank & savings, Loans & cards.                                                                                                                                                                                                        |
| FR-ACC-004 | Details         | Balance, transaction history, balance history                                                                                                                                                                                                                                                        |
| FR-ACC-005 | Archive         | Archived accounts are hidden from pickers, kept in history and reports                                                                                                                                                                                                                               |
| FR-ACC-006 | Reconcile       | Enter a statement balance and date, show the difference. Optionally record a reconciliation checkpoint. Implemented (P3-14): balance at the end of the statement date; a checkpoint is recorded only when it matches, never adjusts the ledger, and is flagged if earlier transactions change later. |
| FR-ACC-007 | No sync claims  | UI never implies live bank or MFS connection                                                                                                                                                                                                                                                         |

### 3.6 Transactions — `#transactions*`

| ID        | Requirement        | Acceptance criteria                                                                                                                                                                                                                                                                                                                                                                            |
| --------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-TX-001 | Income and expense | Amount > 0, ≤ 2 decimals, max ৳1,000,000,000.00 (prototype limit). Accepts Bangla or Latin digits and grouping separators.                                                                                                                                                                                                                                                                     |
| FR-TX-002 | Transfer           | Between two different workspace asset accounts (cash, bank, wallets, savings, other assets), as in the prototype; liabilities are paid with card payments or, later, debt repayments. Excluded from income and expense. Fees are separate expenses.                                                                                                                                            |
| FR-TX-003 | Card payment       | Asset → credit card, at most what the card owes (prototype rule). Not an expense (card purchases were the expense).                                                                                                                                                                                                                                                                            |
| FR-TX-004 | Splits             | 2–10 lines (V1 UI limit, decided 2026-12-20). Sum must equal the total exactly, or the request is rejected. Implemented (P3-08) for expenses only, as in the prototype; each line a different expense category.                                                                                                                                                                                |
| FR-TX-005 | Refund             | Linked to an unsplit expense. Total refunds ≤ the original. Reduces that category's spending. Implemented (P3-09; decided 2026-12-21): into the expense's account, dated on or after the expense; a refund changes only its description, notes and tags; the expense's amount, date, account and category are locked while it has refunds.                                                     |
| FR-TX-006 | Reversal           | Creates a linked reversing entry. Original shown as _Reversed_. Cannot reverse twice. Edit = reversal + linked replacement; the list shows the current version with an _Edited_ badge and the history in details. Implemented (P3-09): the reversal is dated like the original; reversed transactions stay listed, struck through; an expense with refunds is reversed only after its refunds. |
| FR-TX-007 | Classification     | Category/subcategory, payee or payer, multiple tags, notes, date (Asia/Dhaka calendar date)                                                                                                                                                                                                                                                                                                    |
| FR-TX-008 | Search and filter  | By month or date range, type, account, category, payee, tag, text. Paginated. Implemented (P3-10): filters combine; text matches description, note, payee, category and account names; a main category includes its subcategories; an account matches either side of a transfer.                                                                                                               |
| FR-TX-009 | Audit              | Every create, reverse, refund and approve writes an audit event (actor, source: manual/import/AI draft/recurring)                                                                                                                                                                                                                                                                              |
| FR-TX-010 | Idempotency        | Write endpoints accept an `Idempotency-Key`. A retry returns the original result.                                                                                                                                                                                                                                                                                                              |
| FR-TX-011 | CSV export         | Includes payee, tags, split breakdown, source. Implemented (P3-12): exports the filtered list; formula-safe; up to 20,000 rows                                                                                                                                                                                                                                                                 |
| FR-TX-012 | CSV import         | Format `date,type,amount_bdt,category,description` (income and expense). Preview, per-row errors, duplicate detection (date + amount + type + normalized description, plus file hash), idempotent commit, import batch recorded Implemented (P3-13): one chosen account; invalid rows skipped; duplicates skipped unless kept; unknown categories are row errors; 1 MiB / 1,000 rows           |

### 3.7 Organization — `#categories`, `#payees`, `#tags`

| ID         | Requirement        | Acceptance criteria                                                                                                                                                                                                                                                                              |
| ---------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-ORG-001 | Categories         | Seeded defaults (prototype: Salary, Freelancing, Other income; Groceries, Housing, Transportation, Dining out, Utilities, Shopping, Healthcare, Subscriptions, Interest, Mobile wallet fees, Education, Family support, Zakat & charity, Other expenses). Subcategories. Income or expense kind. |
| FR-ORG-002 | Payees             | CRUD, payee or payer kind, archive and restore                                                                                                                                                                                                                                                   |
| FR-ORG-003 | Tags               | CRUD with colour, archive and restore                                                                                                                                                                                                                                                            |
| FR-ORG-004 | Referential safety | Archiving never breaks historical records                                                                                                                                                                                                                                                        |

### 3.8 Budgets — `#budgets`

| ID         | Requirement                              | Acceptance criteria                                                                                                                                                         |
| ---------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-BUD-001 | Monthly overall and per-category budgets | One per category per month. Implemented (P4-01): one overall and one per expense category per month; this month up to 12 months ahead can change, past months are view-only |
| FR-BUD-002 | Progress                                 | Spent (from expense lines net of refunds), remaining, % and overspending indicator. Implemented: a main category includes its subcategories; % rounds down                  |
| FR-BUD-003 | History                                  | Past months viewable. Copy last month's budgets. Implemented: copy keeps existing budgets and skips archived categories                                                     |

### 3.9 Savings goals — `#goals`

| ID          | Requirement   | Acceptance criteria                                                                                                                                                                                               |
| ----------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-GOAL-001 | Goal          | Name, target, target date, optional linked account. Implemented (P4-02): the linked account is an active cash, bank, wallet or savings account; goals kept in it beyond its balance show a warning, never a block |
| FR-GOAL-002 | Contributions | Virtual allocations. Don't change liquid balance or expenses. History kept. Implemented: append-only (a trigger refuses edits and deletes); withdrawals never exceed what is saved                                |
| FR-GOAL-003 | Estimates     | Progress %, estimated completion from the contribution pace. Implemented: pace = last 90 days ÷ 3 (rounded down); % rounds down; also the amount needed per month to meet the target date                         |
| FR-GOAL-004 | Lifecycle     | Active → completed → archived. Implemented: "Target reached" shows by itself, the user marks it completed; completed goals can be reopened, archived goals restored                                               |

### 3.10 Bills and recurring — `#bills`, `#transactions/recurring`

| ID          | Requirement             | Acceptance criteria                                                                                                                                                                                                                                |
| ----------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-BILL-001 | Bills and subscriptions | Name, amount, due date, category, frequency (weekly, monthly, …). Implemented (P4-04): one time, weekly, monthly or yearly; optional payee; month-end anchor kept; delete only without history                                                     |
| FR-BILL-002 | Payments                | Partial and full. Status Upcoming / Partial / Paid / Overdue. Full payment creates the next occurrence exactly once. Implemented: payments are expenses; reversing one reopens the bill; a bill can be closed unpaid (status Closed, next created) |
| FR-BILL-003 | Reminders               | In-app upcoming list. Notification delivery channel to be decided. In-app list implemented (Bills page, dashboard panel, "Due soon" within 7 days); notifications not yet                                                                          |
| FR-REC-001  | Recurring templates     | Income or expense, account, category, frequency, next date, active or paused. Implemented (P4-03): weekly, monthly or yearly, every 1–12; optional payee; resuming jumps past dates missed while paused                                            |
| FR-REC-002  | Anchored recurrence     | Month-end anchor preserved (31 Jan → 28 Feb → 31 Mar). Implemented: also 29 Feb in leap years for yearly schedules                                                                                                                                 |
| FR-REC-003  | Safe generation         | DB uniqueness on (template, occurrence date). Never auto-duplicates. Manual "record scheduled transaction" supported. Implemented: nothing posts automatically; the user records (amount and date editable) or skips the oldest due occurrence     |

### 3.11 Debt and lending — `#debt*`

| ID          | Requirement          | Acceptance criteria                                                                                                                                                                                    |
| ----------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-DEBT-001 | Borrowed and lent    | Counterparty, principal, cash account, due date, optional schedule. Implemented (P4-05): money moved now through an asset account, or already owed (opening balance); due date only, schedule deferred |
| FR-DEBT-002 | Principal accounting | Borrowing is a liability, lending is a receivable. Neither is income or expense. Implemented: one loan payable/receivable ledger account per debt; counted in net worth                                |
| FR-DEBT-003 | Repayments           | Partial repayments and collections reduce the outstanding amount. Implemented: never above outstanding; reversible; a debt without repayments can be cancelled                                         |
| FR-DEBT-004 | Interest             | Optional separate amount, posted as interest expense or interest income. Implemented: same entry; category of the user's choice, default Interest (expense) or Other income                            |
| FR-DEBT-005 | Settlement           | Settled when outstanding = 0. Implemented: status Open, Overdue, Settled or Cancelled                                                                                                                  |

### 3.12 Reports — `#reports*`

| ID         | Requirement                                        | Acceptance criteria                                                            |
| ---------- | -------------------------------------------------- | ------------------------------------------------------------------------------ |
| FR-REP-001 | Income vs expenses, monthly and yearly cash flow   | Excludes transfers, card payments, principal, opening balances and allocations |
| FR-REP-002 | Spending by category                               | Uses split lines, net of refunds                                               |
| FR-REP-003 | Account balances and net worth                     | Assets − liabilities, by date                                                  |
| FR-REP-004 | Budget performance, savings progress, debt summary | —                                                                              |
| FR-REP-005 | Export                                             | CSV (and print-friendly) per report                                            |
| FR-REP-006 | Reconciliation                                     | Automated test: report totals = ledger sums for seeded scenarios               |

### 3.13 Calculators — `#tools*`, marketing `#calculators`

| ID          | Requirement                  | Acceptance criteria                                                                                                                                                                                                                                                |
| ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-CALC-001 | Shared deterministic package | Public and authenticated versions use `@ajkerhisab/calculators`. No AI.                                                                                                                                                                                            |
| FR-CALC-002 | Savings calculator           | Target, current, date → required monthly saving (exact rounding rule documented)                                                                                                                                                                                   |
| FR-CALC-003 | Loan calculator              | Fixed-rate amortization: principal, rate, term → EMI, total interest. Labelled "Not a lender quote".                                                                                                                                                               |
| FR-CALC-004 | Tax: years                   | Income year July–June. Prototype supports income years 2025–26 and 2026–27 (assessment years 2026–27 and 2027–28) only.                                                                                                                                            |
| FR-CALC-005 | Tax: income sources          | Auto (recognized posted salary and freelance income in the year), Selected (choose individual records or categories, review unclassified income), Manual. Excludes drafts, reversed records, future-dated entries, transfers, opening balances and loan principal. |
| FR-CALC-006 | Tax: taxpayer inputs         | Taxpayer category, eligible dependants, first-time taxpayer, verified gross adjustments, exemptions, deductions, rebate, TDS/advance tax, surcharge. User-supplied where the prototype says so. Invalid combinations rejected.                                     |
| FR-CALC-007 | Tax: forecast                | Actual + future active recurring income in included categories + manual expected income. Actual and projected shown separately.                                                                                                                                    |
| FR-CALC-008 | Tax: output                  | Step-by-step breakdown, assumptions, disclaimer, print or save as PDF, save scenario                                                                                                                                                                               |
| FR-CALC-009 | Tax goal                     | Creates a savings goal (not a payment and not a transaction)                                                                                                                                                                                                       |
| FR-CALC-010 | Rules are data               | Versioned, cited rule definitions with tests. Production release is gated on re-verification against the official Finance Act source.                                                                                                                              |
| FR-CALC-011 | Public privacy               | Public calculator inputs aren't persisted, logged or sent to analytics                                                                                                                                                                                             |
| FR-CALC-012 | No ledger mutation           | Calculator use never creates or changes financial records                                                                                                                                                                                                          |

> Tax facts in the prototype README (Finance Act 2026, general threshold BDT 400,000 for the stated years, progressive bands, minimum tax for general and new taxpayers) are **prototype references only**. They must be re-verified against the official gazette before implementation is marked production-ready.

### 3.14 AI Connect — `#connect*` (see [MCP.md](../architecture/MCP.md))

| ID        | Requirement            | Acceptance criteria                                                                                                                                                          |
| --------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-AI-001 | MCP endpoint           | `https://api.ajkerhisab.com/mcp`, copyable, with a connection guide                                                                                                          |
| FR-AI-002 | OAuth consent          | Shows client metadata (unverified unless verified), workspace and requested scopes. User can narrow scopes, approve or deny. Deny is logged. At least one scope is required. |
| FR-AI-003 | Read tools             | List accounts, list transactions, financial summary, budget status, goal status, upcoming bills. Each requires its scope. Paginated, minimal fields.                         |
| FR-AI-004 | Draft tools            | Create draft, get draft status, cancel eligible draft. Requires the draft scope. A draft never posts on its own.                                                             |
| FR-AI-005 | Approvals              | User reviews, edits or approves, or rejects. Approval is idempotent and runs normal transaction validation.                                                                  |
| FR-AI-006 | Connected applications | Client, user, workspace, scopes, connected at, last successful use, expiry, status (authorized, revoked, expired). Doesn't claim to identify the AI model.                   |
| FR-AI-007 | Revocation and expiry  | Revoke or expire → calls rejected, pending drafts cancelled, already-approved records unaffected                                                                             |
| FR-AI-008 | Activity               | Audit of every tool call (tool, result Succeeded/Denied/Failed, time), without sensitive payloads                                                                            |
| FR-AI-009 | Rate limits            | Per grant and per user                                                                                                                                                       |
| FR-AI-010 | Tool explorer          | Lets the user test tools against their own grant (scoped)                                                                                                                    |

### 3.15 Settings and activity — `#settings`, `#activity`

| ID           | Requirement   | Acceptance criteria                                                          |
| ------------ | ------------- | ---------------------------------------------------------------------------- |
| FR-SET-001   | Profile       | Name, email (read-only from identity), language, theme                       |
| FR-SET-002   | Preferences   | Language (bn/en), theme (light/dark/system), number format                   |
| FR-SET-003   | Data          | Export, import, delete account                                               |
| FR-ACT-001   | Activity log  | Workspace audit events, filterable, paginated, without sensitive values      |
| FR-NOTIF-001 | Notifications | In-app list (bills due, pending AI drafts). External channels to be decided. |

### 3.16 Localization

| ID          | Requirement | Acceptance criteria                                                           |
| ----------- | ----------- | ----------------------------------------------------------------------------- |
| FR-L10N-001 | Languages   | All UI strings available in bn and en. Language switch persists.              |
| FR-L10N-002 | Digits      | Input accepts Bangla (০–৯) and Latin digits. Output digits follow the locale. |
| FR-L10N-003 | Money       | ৳ formatting, poisha precision, negative shown as −৳                          |
| FR-L10N-004 | Dates       | Asia/Dhaka calendar dates. Locale-aware display.                              |
| FR-L10N-005 | Fiscal year | Income year 1 July–30 June. Assessment year = income year + 1.                |

### 3.17 Marketing site

| ID         | Requirement                         | Acceptance criteria                                                                                                                                                                         |
| ---------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-MKT-001 | Landing page per prototype sections | Static Astro output, bn/en, light/dark, responsive                                                                                                                                          |
| FR-MKT-002 | Public calculators                  | React islands, shared package, no persistence                                                                                                                                               |
| FR-MKT-003 | Coming Soon                         | 6 grouped cards (Family Finance; Business & POS; Freelance & Invoicing; Property Management; Mess & Restaurant; Automations) mapped to catalog features. Notify me needs a decision (Q-08). |
| FR-MKT-004 | SEO                                 | Metadata, Open Graph, sitemap, robots, canonical domain                                                                                                                                     |
| FR-MKT-005 | Legal                               | Privacy policy and terms pages                                                                                                                                                              |
| FR-MKT-006 | No private data                     | Build contains no authenticated or user data                                                                                                                                                |
