import { describe, expect, it } from 'vitest';
import { financialSummarySchema, summaryQuerySchema } from './index.js';

describe('summary', () => {
  it('takes an optional YYYY-MM month', () => {
    expect(summaryQuerySchema.parse({})).toEqual({});
    expect(summaryQuerySchema.parse({ month: '2026-12' })).toEqual({ month: '2026-12' });
    for (const month of ['2026-13', '2026-1', 'december', '2026-12-01']) {
      expect(summaryQuerySchema.safeParse({ month }).success).toBe(false);
    }
  });

  it('carries signed integer amounts (a refund-only month has negative expenses)', () => {
    const summary = {
      month: '2026-12',
      asOf: '2026-12-21',
      income: '0',
      expenses: '-3000',
      netCashFlow: '3000',
      balances: { liquid: '3000', assets: '3000', liabilities: '0', netWorth: '3000' },
    };
    expect(financialSummarySchema.parse(summary)).toEqual(summary);
    expect(financialSummarySchema.safeParse({ ...summary, income: '1.5' }).success).toBe(false);
  });
});
