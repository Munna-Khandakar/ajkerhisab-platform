# AjkerHisab — Bangladesh-first Personal Finance launch prototype — workspace-connected Bangladesh tax planning
**আজকের হিসাব, আগামীর সঞ্চয়।**  
**Built primarily for people in Bangladesh.**

This revision preserves the accepted AI Connect UI and charcoal/light glass themes. Daily actions are first in the sidebar, and customer-facing module terminology has changed to Explore Features. It adds a workspace-connected Bangladesh income tax estimate and forecast.

This version combines the previous planned V1.0 and V1.1 Personal Finance features, plus the onboarding and organization improvements discussed during the MoneyMatter comparison. It retains AjkerHisab's original green glass visual language, nested navigation, original light theme, neutral charcoal glass dark theme, and module marketplace.

## Open and explore
- Open `index.html` in a browser, or use `python3 -m http.server 8080` from this folder and open http://localhost:8080.
- For direct review, `preview.html` is an equivalent standalone file without external dependencies. Download and open in a browser rather than a static document viewer.
- The app starts in a fictional guest demo. Use **Sign-in preview** or **Create your own workspace** to explore simulated Google/passwordless email and the four-step onboarding. A private local walkthrough is kept separate from guest sample state.
- Use the বাংলা / EN control at the top to switch key UI labels and number formatting. The new-workspace flow defaults to Bangla, BDT and Asia/Dhaka. Many secondary descriptions and error messages remain in English; full translation is production work.
- Both Bengali and Latin digits are accepted in BDT amounts (e.g. ১,২৫০.৫০). BDT is stored as integer poisha.
- Use the top-bar theme control to switch between the preserved light design and near-black charcoal glass dark mode.
- Open **AI Connect → Connection guide → Preview consent**, choose scopes, and authorize the local fixture. Inspect **Connected applications**, test scoped requests in **Tool explorer**, review pending drafts, and disconnect the grant. The proposed MCP URL is illustrative and does not provide a live connection.
- Open **Calculators → Income Tax Calculator**. Current income year defaults to 2026–27 (assessment year 2027–28). Recognized posted salary/freelance entries through the demo date are automatically included. Review other/unclassified income, select individual records or categories, or enter income manually. Change taxpayer category, eligible dependants, first-time status, verified gross adjustments, exemptions, deductions, tax rebate, TDS/advance credits and surcharge. Forecast uses only future active recurring income in included categories plus manual expected income. No ledger mutation occurs. A tax goal is optional and creates a savings target, not a tax payment. Use Print / Save PDF in a browser.
- This updated prototype uses a fresh browser-local storage namespace; records changed in the previous prototype are not migrated.
- Demo effective date is 19 December 2026, for repeatable examples. All sample data is fictional; do not enter real financial information.

## Included Personal Finance launch capabilities
1. **Personalized onboarding:** profile/language/theme, objectives, cash/bank/bKash/Nagad/Rocket/card choices and optional opening balances, final review. Based on objectives, selects dashboard widgets and opens relevant navigation groups (all released core pages remain accessible).
2. **Dashboard:** liquid balance, income, expenses, cash flow, trend, breakdown, budgets, goals, upcoming bills, spending pace, top payees, customizable widgets and a dismissible getting-started checklist.
3. **Accounts:** cash, banks, mobile wallets, cards, liabilities; account group management, balances, transfer history and simple statement comparison.
4. **Transactions:** income/expense, account transfers, card payments, linked refunds for unsplit expenses, reversal, multi-category expense splits (2–4 lines), notes, payees, multiple tags, filters and details.
5. **Organization:** categories, payees, tags, account groups, archive/restore payees and tags; historical references remain.
6. **Planning:** monthly/category budgets, virtual savings allocations, bills/subscriptions with partial/full payments and next occurrences, recurring templates and manual due occurrence recording.
7. **Debt & lending:** principal borrowing/lending and repayment/collection, optional separate interest income/expense, due dates and outstanding balances.
8. **Reports:** income/spending, cash flow, category breakdown, net worth and budget performance. Category split sums are computed from the one transaction's category lines. Transfers and principal payments do not become ordinary income/expense.
9. **Data:** CSV export includes payees, tags, split breakdown and source; small income/expense-only CSV import via paste or file (date,type,amount_bdt,category,description), preview and conservative duplicate matching. This import format is not a full backup/restore format.
10. **AI Connect:** OAuth-style connection guide, separately modeled registered clients and workspace-scoped authorization grants, preview consent/deny, authorized/revoked/expired states, last successful use, permission review, local activity audit, revoke, draft review/approve/reject, and tool explorer with simulated read and draft requests. No manual agent registration; the connection originates from the external client.
11. **Explore Features:** Personal Finance and optional AI Connect available; eleven future features locked with Coming soon / শীঘ্রই আসছে and local Notify me interest.
12. **Calculators:** workspace-linked income tax estimate/forecast, manual savings target and fixed-rate loan repayment arithmetic.
13. **Settings:** profile, theme/language, activity, export, guest reset and separate guest/local-workspace switching.

## Bangladesh tax reference and scope

The tax UI uses the officially gazetted Finance Act 2026, Schedule 2, Part 1, paragraph A, for assessment years 2026–27 and 2027–28. [Official gazette (30 June 2026)](https://taxeszone9dhaka.gov.bd/uploads/Finance_Act_2026_1786177371_0.pdf#page=142). The enacted general threshold is BDT 400,000, not the earlier proposed BDT 375,000. The prototype implements the standard progressive rate bands, applicable category thresholds, eligible dependant allowance, and general/new taxpayer minimum. Verified exemptions, gross-income adjustments, rebate, TDS/advance payments and surcharge are user-supplied. The calculation is only an **illustrative ordinary individual planning estimate**: complex/special-rate income, eligibility checks, additional statutory minimum taxes, surcharge calculation, filing obligations, tax return preparation, and exact rounding rules are not fully modeled. Not suitable for filing or determining actual tax liability without independent professional verification and production validation. Manual source and forecast never post financial transactions. The print control opens the browser print dialog (save as PDF is a browser option). Only the two listed income years are supported.

## Prototype limitations
No real Google authentication, passwordless email, OAuth exchange, token issuance, validated external application identity, user accounts, actual tenant security, provider credentials, bank/mobile-wallet sync, payment processing, scheduled jobs, external MCP, AI model or notification delivery. This is UI and browser-local demo logic, not a production financial ledger. Reversals preserve original records with a reversed state; full double-entry journals, linked split refunds, reconciliation checkpoints, simultaneous operations, exact tenant authorization and durable idempotency need a backend. The loan interest flow records separate linked events in local storage, not a database transaction. All unreleased modules remain locked; no real waitlist email is sent. Dates, labels, graphs and user data are illustrative. Full Bangla localization and browser accessibility/visual QA must be completed before launch.

## Source layout
- `index.html`: application entry
- `assets/styles.css`, `assets/glass.css`, `assets/personal.css`: original preferred design foundation
- `assets/bangladesh.css`: onboarding, localized layout, organization, widgets
- `assets/icons.js`: interface icons
- `assets/personal.js`: state, finance events, routes, reusable UI
- `assets/enhanced.js`: Bangladesh launch enhancements
- `assets/connect.js`: OAuth-style local UI and grant simulation
- `assets/connect.css`: Connect screens and dark-only charcoal theme overrides
- `assets/tax.js`: calculators, versioned reference slabs, source selection, scenario logic, forecast and tax savings goal
- `assets/tax.css`: navigation refinements, responsive calculator and print report styling
- `preview.html`: bundled standalone copy
- `tests/smoke.cjs`: dependency-free VM smoke/logic checks

Run `node tests/smoke.cjs`. The suite checks 38 route renders and empty states, transfers, card payments, split total/category sums, Bengali-digit amount validation, partial/full bill settlement, recurrence anchors, principal and interest, savings allocations, OAuth consent/deny, scoped read/draft permissions, last-use tracking, draft approval/revoke, grant expiry, module disable/re-enable, theme switching, payee/tag filtering, grouping, widget personalization, guest/private storage and onboarding, income-year boundaries, draft/reversed/future exclusion, manual and selected income, Bengali input, slab and minimum tax boundaries, declared adjustments and tax paid, forecast, loan arithmetic and no ledger mutation. These are simulated DOM and logic checks, not a real browser or end-to-end security test. The local Chromium executable was unavailable for live visual testing.
