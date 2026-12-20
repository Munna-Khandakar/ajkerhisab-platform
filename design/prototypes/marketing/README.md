# AjkerHisab — launch landing UI
**আজকের হিসাব, আগামীর সঞ্চয়।**

A product-led marketing prototype based on the previously supplied AjkerHisab landing design and accepted Personal Finance application. Forest/emerald/lime, original branding, neutral-charcoal dark mode, mobile-friendly layout. No pricing or billing section.

## Open
- Open `index.html` in a browser. The sign-in and product buttons open `app-preview.html` in a new tab at the selected route.
- The separate standalone delivery embeds the entire application preview and opens in-memory browser tabs, so it needs no neighboring files. Download and open in a regular browser. A file previewer or restrictive browser may block new tabs; use the ZIP version in that case.
- Toggle the moon/sun and বাংলা/EN controls. Select a dashboard tab, click AI examples, try the three calculators, toggle interest on upcoming features and open FAQ details.
- No external CDN is required. Font rendering depends on installed fonts (Manrope/Hind Siliguri/Noto Sans Bengali when available, with system fallbacks).

## Source structure
- `index.html` — semantic, responsive marketing page with no pricing.
- `assets/landing.css` — layout, theme, product visuals and responsive styles.
- `assets/landing.js` — localized interaction, preview navigation, example AI requests, interest toggles, calculators.
- `assets/icons.js` — existing application UI icons.
- `app-preview.html` — unchanged accepted Personal Finance / AI Connect / tax calculator UI prototype.
- `tests/smoke.cjs` — dependency-free logic and simulated-render checks.

Run `node tests/smoke.cjs` from this folder.

## Prototype and launch boundaries
- The dashboard uses fictional December 2026 data matching the accepted product sample; dashboard controls switch views and product links open the actual local app prototype.
- All AI requests, application authorization and draft approvals are illustrative only. There is no real MCP/OAuth exchange, AI service, bank access or ledger mutation from this landing page.
- The public income tax calculator implements simplified ordinary individual progressive slabs and general/new-taxpayer minimums for assessment years 2026–27 and 2027–28 (income years 2025–26 and 2026–27), based on the [Finance Act 2026, Schedule 2](https://taxeszone9dhaka.gov.bd/uploads/Finance_Act_2026_1786177371_0.pdf#page=142). It expects already-adjusted taxable income, and does not automatically determine exemptions, rebates, special rates, surcharges or filing obligations. Not a filing calculation; independently verify applicable rules in production.
- Savings and loan calculations are arithmetic estimates; there are no investment or loan offers.
- Signup leads to the unchanged local application sign-in preview; no real account creation, payment, or authentication occurs.
- Coming Soon interest is browser-local only, not a delivered waitlist or notification. The design groups future features into the six customer-facing categories.
- Privacy content communicates intended behavior, not a claim of completed infrastructure. Legal pages, actual security controls, route setup, analytics and production SEO are still required before deployment.
- The two language choices translate landing content and calculator labels; the embedded app preserves its existing partial localization.
- Automated logic/route/markup tests passed, but a Chromium executable was unavailable, so live browser visual and accessibility QA remain outstanding.
