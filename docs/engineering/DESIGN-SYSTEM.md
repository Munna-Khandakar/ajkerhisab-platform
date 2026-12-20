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

## Not yet done

- Self-hosted web fonts (Manrope, Noto Sans Bengali). The current font stacks fall back to system fonts.
- Full component inventory and a visual QA pass of both themes against the prototypes (Phase 2 and 7).
