# 0004: Money as bigint minor units

- **Status:** Accepted (2026-12-20)

## Context

Financial accuracy is a critical requirement. JavaScript `number` arithmetic is binary floating
point (0.1 + 0.2 ≠ 0.3), and it loses integer precision above 2^53. BDT has 2 minor-unit digits
(poisha).

## Decision

- **Storage:** PostgreSQL `bigint` minor units, plus an explicit `currency` column (Phase 3 ledger).
- **In code:** `Money { minor: bigint; currency: CurrencyCode }` from `@ajkerhisab/money`. All
  arithmetic is integer: `add`, `subtract`, `sum`, `multiplyRatio`, and `allocate`
  (largest-remainder, so parts always sum to the whole). Mixing currencies throws `CurrencyMismatchError`.
- **Rounding:** division always names its mode: `half-even` (the default for derived amounts),
  `half-up`, `floor`, `ceil` or `trunc`. Tax rules state their own rounding when they are
  implemented and verified (Phase 5).
- **Parsing:** user input is parsed exactly (English or Bangla digits, `৳`/`Tk` prefixes, lakh
  grouping). More decimal places than the currency allows are **rejected**, never silently rounded.
- **Transport:** an integer **string** of minor units (`"125050"`), validated by `moneyMinorSchema`.
- **Display:** `formatMoney` gives South Asian grouping (৳12,34,567.50) with optional Bangla
  digits. It's deterministic and independent of the runtime's ICU data. Formatted strings are
  never parsed back.
- V1 supports BDT only. The currency type keeps future currencies explicit.

## Consequences

- Clients convert at the edges. Drizzle columns use `bigint({ mode: 'bigint' })`.
- `parseFloat` is lint-banned in shared code.
