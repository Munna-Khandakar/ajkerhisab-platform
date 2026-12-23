# Design system

**Source of truth:** the approved prototypes in `design/prototypes/` (unchanged reference
files). The production implementation lives in `@ajkerhisab/ui`.

| Prototype file                             | What it defines                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| `dashboard/assets/glass.css`               | Light "green glass" theme tokens, glass surfaces, sidebar, cards, buttons   |
| `dashboard/assets/connect.css`             | Near-black **charcoal** dark theme (overrides the earlier green dark theme) |
| `dashboard/assets/bangladesh.css`          | Bangla font stack, onboarding tiles, widgets                                |
| `dashboard/assets/personal.js` (`shell()`) | Navigation hierarchy (below)                                                |
| `marketing/assets/landing.css`             | Marketing layout, which uses the same palette                               |

## Tokens

`packages/ui/src/styles/tokens.css` holds raw tokens (`--ah-*`), copied from the prototypes, in
two themes selected by `<html data-theme="light|dark">`:

| Group          | Light                                                                | Dark (charcoal)                           |
| -------------- | -------------------------------------------------------------------- | ----------------------------------------- |
| Canvas         | `#edf4ee` + green halos                                              | `#0c0e11` + neutral halos (**not green**) |
| Glass          | `rgb(255 255 255 / .72)`, blur 22px                                  | `rgb(24 27 33 / .86)`, blur 20px          |
| Ink / muted    | `#20322a` / `#5d7065`                                                | `#eef0f3` / `#adb1bc`                     |
| Primary button | forest `#123b2f` on white                                            | mint `#a4e9c5` on `#14241d`               |
| Brand          | forest `#123b2f`, emerald `#14815b`, lime `#c5f175`                  | emerald `#70d4a8`, lime `#c5f175`         |
| Status         | success `#127652`, danger `#b14a4a`, warning `#985711`               | `#82dab3`, `#f3a3a8`, `#f0c28c`           |
| Text on danger | `--color-danger-foreground`: `#ffffff`                               | `#14241d`                                 |
| Radius         | 10 / 14 / 18 / 25 px                                                 | same                                      |
| Type           | Manrope, then system fonts; Bangla: Noto Sans Bengali, Hind Siliguri | same                                      |

`theme.css` maps the tokens to the **shadcn/ui semantic variables** (`--background`,
`--primary`, `--muted-foreground`, …) and to Tailwind v4 utilities via `@theme inline`
(`bg-primary`, `text-muted-foreground`, `bg-glass`, `rounded-lg`, `font-bangla`, …). It also adds:

- `glass` utility: translucent surface, stroke, shadow and backdrop blur.
- `tabular` utility: tabular numerals for amounts.
- `dark:` variant bound to `[data-theme='dark']`.
- Visible focus ring, `prefers-reduced-motion` handling, and Bangla font when `lang="bn"`.

## Using it in an app

```css
@import 'tailwindcss';
@import '@ajkerhisab/ui/theme.css';
@source '<relative path>/packages/ui/src';
```

Put `themeInitScript` from `@ajkerhisab/ui` inline in `<head>`. It applies the stored or OS
theme before first paint, so there is no flash.

## Components

shadcn/ui ("new-york" style, `packages/ui/components.json`) on Radix primitives. Components
must stay framework-agnostic: no `next/*` or `astro:*` imports, so Next.js and Astro islands
can share them. Framework links are passed in through `asChild`.

| Component                                                                            | Status                       |
| ------------------------------------------------------------------------------------ | ---------------------------- |
| `Button` (primary, secondary, ghost, destructive; sizes sm, md, lg, icon; `asChild`) | Phase 1                      |
| `Card`, `CardTitle`, `CardDescription` (glass)                                       | Phase 1                      |
| `Brand`, `Brandmark` (three-bar mark)                                                | Phase 1                      |
| `ThemeToggle`                                                                        | Phase 1                      |
| Inputs, Select, Dialog, Dropdown, Tabs, Toast, Table, Sidebar                        | Phase 2 (with the app shell) |

## Navigation hierarchy (from the prototype; built in Phase 2)

Primary actions come before secondary options ("Add transaction" sits above the navigation).

- **Main menu:** Dashboard · Transactions (All, Income, Expenses, Transfers, Recurring) · Accounts (Accounts & wallets, Account transfers)
- **Financial planning:** Budgets · Savings goals · Bills & subscriptions · Debt & lending (Overview, Money borrowed, Money lent)
- **Insights & tools:** Reports (Overview, Cash flow, Spending, Net worth) · Calculators (All, Income Tax, Savings, Loan) · AI Connect · Automations _(Soon)_
- **Manage:** Organization (Categories, Payees, Tags, Account groups) · Explore Features · Activity log · Settings

User-facing copy says **"Features"**, never "Modules".

## Principles

Subtle glass, restrained gradients and blur, near-black dark mode, consistent spacing, nested
navigation, keyboard access and visible focus everywhere. Every data view gets designed empty,
loading, error and success states. Light and dark themes are both first-class.

## Language

Every string a person reads in `apps/web` comes from `@ajkerhisab/i18n` through `tr()`, in
English and Bangla. `pnpm lint` enforces this: literal text in JSX, a braced literal phrase, and
literal `aria-label`, `placeholder`, `title` or `alt` values are errors. Allowed as they are:
punctuation and symbols, `BDT · ৳`, `Asia/Dhaka`, and each language's own name. Number examples
(such as the amount placeholder) come from the catalogue too, so their digits follow the
language. The brand name and the Bangla slogan are constants (`BRAND_NAME`, `BRAND_SLOGAN`); on
an English page, mark the slogan `lang="bn"`. Pages that render before the language is known
(the error and not-found pages) and the sign-in brand panel are deliberately bilingual and say
so in a file-level exemption. A catalogue test fails when a Bangla message is empty or copies
the English one, apart from a short list of names and formats.

Numbers: pass numbers to `tr()` as numbers (it localizes their digits; lint rejects
`String(n)` there) and format counts with `formatInteger`. Amounts use `formatBdt`/`Money`;
negatives show the minus sign, `−৳1,250.00`, which screen readers say as "minus". Amount
fields parse with the shared parsers, which take Bangla or Latin digits and parse back any
amount the app displays.

## Not yet done

- Self-hosted fonts in `apps/web`. Marketing now serves Manrope and Noto Sans Bengali locally;
  the web app still uses system fallbacks.
- Full component inventory and a visual QA pass of both themes against the prototypes (Phase 2 and 7).

## Marketing visual refinement

The user-approved refinement keeps the prototype palette and section flow, with a layered
hero preview and an asymmetric Personal Finance feature grid. The account story spans two
rows; spending and savings use distinct charts, sample records, stacked account cards and
goal rings. On mobile these become a single column; decorative hero cards are removed and
the dashboard remains upright and readable.

- Typography: `apps/marketing/src/styles/fonts.css` loads variable Manrope and Noto Sans
  Bengali WOFF2 subsets from `public/fonts`. The route preloads its primary fonts. Font
  provenance and SIL OFL copyright/license notices are included alongside the assets.
- `html:lang(bn)` explicitly selects the Bengali stack in the marketing stylesheet; mixed
  Bangla text on English pages has Noto Sans Bengali as its fallback.
- Samples remain fictional and planned features retain visible Coming Soon labels.
- Calculator results get a dedicated panel with reserved space; displayed amounts remain
  static, readable text and continue to use the shared integer calculation engine.
- Entrance effects run once on static Astro content. Tab changes have a short transition.
  Content stays visible without JavaScript, and reduced motion disables these effects.
- Colors, outlines, charts and shadows derive from shared UI tokens. No new animation
  framework, image runtime, or external browser font service is required.
- Report charts are hand-drawn SVG (no chart library). Two-series charts use `chart-in`
  (green) and `chart-out` (orange), checked for colour-blind separation, lightness and
  contrast on the light and dark card surfaces; single series use `chart-1`. Each chart has a
  hover tooltip and the same figures in a table, which is the keyboard and screen-reader view.
