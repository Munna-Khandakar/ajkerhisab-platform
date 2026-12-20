import { openingLines, summarize, toNatural } from './account-math.js';

describe('account math', () => {
  it('posts opening balances against equity, debit for assets and credit for liabilities', () => {
    expect(openingLines('bank', 'equity', 'bank', 2_000_000n)).toEqual([
      { accountId: 'bank', amount: 2_000_000n },
      { accountId: 'equity', amount: -2_000_000n },
    ]);
    expect(openingLines('card', 'equity', 'credit_card', 450_000n)).toEqual([
      { accountId: 'equity', amount: 450_000n },
      { accountId: 'card', amount: -450_000n },
    ]);
    expect(openingLines('cash', 'equity', 'cash', 0n)).toEqual([]);
  });

  it('shows liabilities as amounts owed', () => {
    expect(toNatural(-450_000n, 'liability')).toBe(450_000n);
    expect(toNatural(-100n, 'asset')).toBe(-100n);
  });

  it('summarizes liquid balance, assets, liabilities and net worth exactly', () => {
    const summary = summarize([
      { subtype: 'cash', cls: 'asset', ledgerBalance: 125_050n },
      { subtype: 'bkash', cls: 'asset', ledgerBalance: 300_000n },
      { subtype: 'other_asset', cls: 'asset', ledgerBalance: 5_000_000n },
      { subtype: 'loan_receivable', cls: 'asset', ledgerBalance: 100_000n },
      { subtype: 'credit_card', cls: 'liability', ledgerBalance: -450_000n },
    ]);
    expect(summary).toEqual({
      liquid: '425050',
      assets: '5525050',
      liabilities: '450000',
      netWorth: '5075050',
    });
  });

  it('handles amounts beyond the float-safe range', () => {
    const big = 2n ** 60n;
    expect(summarize([{ subtype: 'bank', cls: 'asset', ledgerBalance: big + 1n }]).netWorth).toBe(
      (big + 1n).toString(),
    );
  });
});
