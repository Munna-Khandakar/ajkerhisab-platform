import {
  accountTypes,
  isLiabilityType,
  liquidAccountTypes,
  type AccountSummary,
  type AccountType,
} from '@ajkerhisab/contracts';

/**
 * Pure account arithmetic (bigint minor units, no floating point).
 *
 * The ledger stores debit-positive amounts. Users see an asset's balance as what it holds and a
 * liability's balance as what is owed, so liabilities flip the sign for display.
 */

export const isAccountType = (subtype: string): subtype is AccountType =>
  (accountTypes as readonly string[]).includes(subtype);

export const classOf = (type: AccountType): 'asset' | 'liability' =>
  isLiabilityType(type) ? 'liability' : 'asset';

/** Ledger (debit-positive) amount → the account's natural sign. */
export const toNatural = (ledgerAmount: bigint, cls: 'asset' | 'liability'): bigint =>
  cls === 'liability' ? -ledgerAmount : ledgerAmount;

/**
 * The opening-balance journal lines for a new account: assets are debited and liabilities
 * credited, against Opening Balance Equity. Never income or expense (FR-ACC-002).
 */
export function openingLines(
  accountId: string,
  equityAccountId: string,
  type: AccountType,
  amount: bigint,
): { accountId: string; amount: bigint }[] {
  if (amount <= 0n) return [];
  return classOf(type) === 'asset'
    ? [
        { accountId, amount },
        { accountId: equityAccountId, amount: -amount },
      ]
    : [
        { accountId: equityAccountId, amount },
        { accountId, amount: -amount },
      ];
}

export interface BalanceRow {
  subtype: string;
  cls: 'asset' | 'liability';
  /** Ledger (debit-positive) balance. */
  ledgerBalance: bigint;
}

/**
 * KPIs for the accounts page. Archived accounts still count: archiving hides an account from
 * pickers, it doesn't make its money disappear.
 */
export function summarize(rows: readonly BalanceRow[]): AccountSummary {
  let liquid = 0n;
  let assets = 0n;
  let liabilities = 0n;
  for (const row of rows) {
    const natural = toNatural(row.ledgerBalance, row.cls);
    if (row.cls === 'asset') {
      assets += natural;
      if (isAccountType(row.subtype) && liquidAccountTypes.includes(row.subtype)) liquid += natural;
    } else {
      liabilities += natural;
    }
  }
  return {
    liquid: liquid.toString(),
    assets: assets.toString(),
    liabilities: liabilities.toString(),
    netWorth: (assets - liabilities).toString(),
  };
}
