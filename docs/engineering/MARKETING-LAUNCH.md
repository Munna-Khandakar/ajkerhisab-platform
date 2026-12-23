# Marketing completion and launch review

Scope: public Astro landing pages only. Bangla is `/`, English is `/en/`. No deployment,
database, authentication or ledger behavior changes are part of this increment.

## Sharing and indexing

- `Base.astro` supplies canonical, matching bilingual alternates, Open Graph and Twitter
  summary images (1200 × 630 PNG, localized alt text). Legal alternates point to the matching
  document rather than the home page.
- Images are committed under `apps/marketing/public/social`. Regenerate offline with
  `pnpm --filter @ajkerhisab/marketing generate:social` after installing Playwright Chromium.
  The generator uses shared tokens and the existing licensed local fonts.
- `robots.txt` is generated from `PUBLIC_SITE_URL`; its sitemap host matches canonical URLs.
  `/bn/` redirects to `/`. Draft legal pages and the legacy redirect are excluded from sitemap.
- Canonical host decided 2026-12-23: `https://ajkerhisab.com` (apex); `www.ajkerhisab.com`
  redirects to it. Build defaults: `PUBLIC_SITE_URL=https://ajkerhisab.com`,
  `PUBLIC_APP_URL=https://app.ajkerhisab.com`.

## Public calculators

All calculations are pure functions in `@ajkerhisab/calculators`. External normalized inputs
use shared Zod contracts. Amounts use bigint poisha, rates use integer basis points, and
decimal rate strings are parsed as exact ratios. English and Bangla digits are accepted.
No calculator input is posted, logged, sent to analytics or stored between visits. Download
creates an explicit local JSON scenario; Print / Save PDF uses the browser print dialog.
The form and result reset on switching tools; saved scenarios do not imply an app record.

- **Savings:** no interest, fees or inflation; monthly contribution rounds upward to poisha.
- **Loan:** fixed nominal annual rate, monthly reducing balance, 1–360 months, 0–100% annual
  rate with two decimal places. No fees, insurance or day-count conventions. Exact rational
  amortization formula; regular EMI rounds upward to poisha; monthly interest rounds
  half-even. The final instalment clears the balance. Repayment/interest totals come from
  that schedule, including a smaller final payment or early payoff for tiny amounts. It is
  explicitly labelled “Not a lender quote.”
- **Tax:** manual ordinary taxable income after separately verified exemptions/deductions;
  resident individuals and non-resident Bangladeshis only. Income years July 2025–June 2026
  and July 2026–June 2027 map to assessment years 2026–27 and 2027–28. Categories, eligible
  dependants and new-taxpayer minimums are supported. Users enter any verified rebate,
  surcharge and adjustable TDS/advance tax; eligibility is not inferred. Rebate cannot exceed
  band tax, minimum tax is a floor, surcharge is added, and paid credits are then deducted.
  Excess paid is shown separately, never described as an approved refund. Each band's tax
  rounds half-even to poisha as an estimate convention, not a tax-return rounding rule.
  Special-rate/final/turnover taxes, gross salary rules, automatic rebate/surcharge eligibility,
  filing-time concessions/additions and filing obligations are excluded and disclosed.

### Verified tax sources

Rule version: `bd-individual-finance-act-2026-v1`, checked 2026-12-20. The government-hosted
gazette was downloaded and the relevant pages visually inspected because text extraction
uses a legacy Bengali font. Budget proposals were not used as enacted law.

- [Finance Act 2026, s160, Schedule 2, Part 1, paragraph A](https://taxeszone9dhaka.gov.bd/uploads/Finance_Act_2026_1786177371_0.pdf#page=142):
  gazette printed pages 20424–20425, PDF pages 142–143. Source for the two supported years,
  thresholds, progressive bands, dependant allowance and minimums.
- [Income Tax Act 2023, section 78, current amended text](https://bdlaws.minlaw.gov.bd/act-1429/section-51908.html):
  reference for user-verified investment rebate. This calculator does not determine investment
  eligibility or calculate that rebate automatically.

Re-check enacted amendments before adding years or expanding the supported circumstances.
The broader FR-CALC-006 tax-preparation scope is not claimed complete by this public estimate.

## Legal drafts requiring owner decisions

Review at `/privacy/`, `/terms/`, `/en/privacy/`, `/en/terms/`. Each page says **review draft,
not yet effective**, has noindex/nofollow metadata, and has matching language navigation.
Footer links identify them as drafts. No effective date or invented operator contact appears.

Before removing draft labels or publishing final policies, confirm:

1. Operator legal/business identity and public contact email.
2. Hosting, email and other processors, processing locations, infrastructure log fields and
   any applicable transfer arrangements.
3. Data, access-log and backup retention, deletion timelines and justified exceptions.
4. Eligibility, service/account closure, intellectual property, responsibility and dispute
   provisions in Terms, with appropriate owner/legal review.

The root AGENTS.md separately requires explicit approval before staging/production deployment
or live DNS/Dokploy changes. No deployment has been performed.

## Verification

Run the repository checks (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`), then:

```sh
pnpm --filter @ajkerhisab/marketing exec playwright install chromium firefox webkit
MARKETING_PORT=3011 pnpm --filter @ajkerhisab/marketing test:e2e --workers=2
node infrastructure/docker/watch-paths.mjs --check
```

The marketing suite uses desktop Chromium, Firefox, WebKit, Pixel 7 Chromium and iPhone
WebKit. Coverage includes both locales, themes, keyboard interaction, narrow layouts,
metadata/assets, legal draft status, calculator validation, tax assumptions/bands, local
download, print layout, no persistence/network calls, no-JavaScript safety and font loading.
Calculation tests cover band boundaries, minimums, rounding, invalid combinations and
loan reconciliation. Integration suites are unaffected because this increment adds no DB or
authenticated endpoints.

Local results (2026-12-21): repository lint/typecheck passed (15 tasks each), unit tests
passed (210), and build passed (9 tasks). The full marketing browser suite passed 107 checks
with 3 desktop skips of the mobile-menu test. The final targeted regression covers sharing,
legal pages, calculators and responsive layout across all five projects.
All 35 targeted checks passed after the final layout, contrast and canonical URL fixes.

A one-off axe-core audit checked WCAG A/AA rules in 36 combinations (three calculators ×
two languages × two themes × empty/error/success), with zero reported violations after
fixing AI caption contrast and calculator result colours. This is automated coverage,
not a claim of complete accessibility certification. Visual checks also covered mobile tax
forms and result tables in both themes.

Cold local mobile Chromium samples (390px, 4× CPU, 150ms latency, 4Mbps, reduced motion)
measured Bangla LCP 1.38s and English LCP 0.96s, with CLS 0 for both. Production/CDN and
real-user performance still need observation after an approved deployment.
