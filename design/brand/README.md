# AjkerHisab brand

Adopted 2026-12-23, replacing the prototypes' green three-bar mark.

| File                          | Use                                                        |
| ----------------------------- | ---------------------------------------------------------- |
| `ajkerhisab-mark.svg`         | The mark on light backgrounds: deep-blue ring, sky-blue "t" |
| `ajkerhisab-mark-inverse.svg` | The mark on dark or deep-blue backgrounds: sky ring, white "t" |

- **Colours:** deep blue `#1258a2`, sky blue `#2dadde` (measured from the brand sheet; the
  sheet was a compressed image, so these are close, not certified values).
- **Drawing:** an open ring (radius 40.3, stroke 9.3, round ends, opening centred at −39.6°)
  with a dot in the opening, and a stylised taka "t" (stem with a hooked top, crossbar, bowl
  ending in a round terminal). Redrawn as geometry fitted to the designer's brand sheet, not
  traced: replace these files if the designer supplies the original vectors.
- **Wordmark:** "Ajker" in deep blue and "Hisab" in sky blue (white for both on dark), set in
  the site font (Manrope ExtraBold) because the designer's font is not available. The sheet's
  English tagline ("Track every taka in one place.") is not used yet; the app keeps the Bangla
  slogan.
- **In code:** `Brandmark` and `Brand` in `packages/ui/src/components/brand.tsx` (tone
  `default` or `inverse`), `apps/web/src/app/icon.svg`, `apps/marketing/public/favicon.svg`
  (both switch to the inverse colours in dark mode), and the social images
  (`pnpm --filter @ajkerhisab/marketing generate:social`). Colour tokens: `--ah-logo-*` in
  `packages/ui/src/styles/tokens.css`.
