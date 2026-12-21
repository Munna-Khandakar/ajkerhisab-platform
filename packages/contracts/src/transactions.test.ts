import { describe, expect, it } from 'vitest';
import {
  createRefundSchema,
  createTransactionSchema,
  transactionAmountSchema,
  transactionExportQuerySchema,
  transactionListQuerySchema,
  transactionCsvColumns,
  updateTransactionSchema,
} from './index.js';

const valid = {
  kind: 'expense',
  amount: '125050',
  date: '2026-12-01',
  accountId: '0b6f5c5e-6d8a-4c1e-9a52-3f0b8f0d2a11',
  categoryId: '6a1f7b1c-2d3e-4f50-8a9b-0c1d2e3f4a5b',
  description: ' Weekly groceries ',
};

describe('transactionAmountSchema', () => {
  it.each(['1', '125050', '100000000000'])('accepts %s', (v) => {
    expect(transactionAmountSchema.safeParse(v).success).toBe(true);
  });
  it.each(['0', '-100', '100000000001', '1.5', '007', ''])('rejects %s', (v) => {
    expect(transactionAmountSchema.safeParse(v).success).toBe(false);
  });
});

describe('createTransactionSchema', () => {
  it('trims the description and accepts optional payee, tags and note', () => {
    expect(createTransactionSchema.parse(valid).description).toBe('Weekly groceries');
    expect(
      createTransactionSchema.safeParse({ ...valid, payeeId: null, tagIds: [], note: 'x' }).success,
    ).toBe(true);
  });

  it('requires a description and rejects unknown kinds, duplicate tags and extra fields', () => {
    expect(createTransactionSchema.safeParse({ ...valid, description: ' ' }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...valid, kind: 'refund' }).success).toBe(false);
    // A transfer has a destination account, never a category.
    expect(createTransactionSchema.safeParse({ ...valid, kind: 'transfer' }).success).toBe(false);
    const tag = valid.accountId;
    expect(createTransactionSchema.safeParse({ ...valid, tagIds: [tag, tag] }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...valid, workspaceId: tag }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...valid, date: '2026-13-01' }).success).toBe(false);
  });
});

describe('transfers and card payments', () => {
  const transfer = {
    kind: 'transfer',
    amount: '50000',
    date: '2026-12-01',
    accountId: valid.accountId,
    toAccountId: valid.categoryId,
    description: 'Move to savings',
  };
  it('accepts a transfer or card payment with a destination account', () => {
    expect(createTransactionSchema.parse(transfer)).toMatchObject({ kind: 'transfer' });
    expect(
      createTransactionSchema.safeParse({ ...transfer, kind: 'card_payment', tagIds: [] }).success,
    ).toBe(true);
  });
  it('rejects categories, payees or a missing destination on a transfer', () => {
    const { toAccountId: _, ...noDestination } = transfer;
    expect(createTransactionSchema.safeParse(noDestination).success).toBe(false);
    expect(
      createTransactionSchema.safeParse({ ...transfer, categoryId: valid.categoryId }).success,
    ).toBe(false);
    expect(createTransactionSchema.safeParse({ ...transfer, payeeId: null }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...transfer, description: '' }).success).toBe(false);
    // And an income/expense never takes a destination.
    expect(
      createTransactionSchema.safeParse({ ...valid, toAccountId: valid.accountId }).success,
    ).toBe(false);
  });
});

describe('updateTransactionSchema and list query', () => {
  it('rejects empty edits and allows clearing payee and note', () => {
    expect(updateTransactionSchema.safeParse({}).success).toBe(false);
    expect(updateTransactionSchema.parse({ payeeId: null, note: null })).toEqual({
      payeeId: null,
      note: null,
    });
  });

  it('validates month and limit', () => {
    expect(transactionListQuerySchema.parse({ month: '2026-12' })).toMatchObject({
      month: '2026-12',
      limit: 50,
    });
    expect(transactionListQuerySchema.safeParse({ month: '2026-13' }).success).toBe(false);
    expect(transactionListQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
    expect(transactionListQuerySchema.parse({ kind: 'transfer,card_payment' }).kind).toEqual([
      'transfer',
      'card_payment',
    ]);
    expect(transactionListQuerySchema.parse({}).kind).toBeUndefined();
    expect(transactionListQuerySchema.safeParse({ kind: 'transfer,reversal' }).success).toBe(false);
  });

  it('trims the search and treats a blank one as none', () => {
    expect(transactionListQuerySchema.parse({ q: '  bazar  ' }).q).toBe('bazar');
    expect(transactionListQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
    expect(transactionListQuerySchema.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
  });

  it('accepts a date range with either end open, but not with a month', () => {
    expect(
      transactionListQuerySchema.parse({ from: '2026-11-01', to: '2026-11-30' }),
    ).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(transactionListQuerySchema.safeParse({ from: '2026-11-01' }).success).toBe(true);
    expect(transactionListQuerySchema.safeParse({ to: '2026-11-30' }).success).toBe(true);
    expect(
      transactionListQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success,
    ).toBe(false);
    expect(
      transactionListQuerySchema.safeParse({ month: '2026-12', from: '2026-12-01' }).success,
    ).toBe(false);
    expect(transactionListQuerySchema.safeParse({ from: '2026-02-30' }).success).toBe(false);
  });

  it('takes ids for the account, category, payee and tag filters', () => {
    const id = valid.accountId;
    expect(
      transactionListQuerySchema.parse({ accountId: id, categoryId: id, payeeId: id, tagId: id }),
    ).toMatchObject({ accountId: id, categoryId: id, payeeId: id, tagId: id });
    for (const key of ['accountId', 'categoryId', 'payeeId', 'tagId']) {
      expect(transactionListQuerySchema.safeParse({ [key]: 'nope' }).success).toBe(false);
    }
  });
});

describe('CSV export query', () => {
  it('takes the list filters, without paging, and the same period rules', () => {
    const id = valid.accountId;
    expect(
      transactionExportQuerySchema.parse({
        month: '2026-12',
        kind: 'expense,refund',
        q: ' x ',
        tagId: id,
      }),
    ).toEqual({ month: '2026-12', kind: ['expense', 'refund'], q: 'x', tagId: id });
    expect(transactionExportQuerySchema.parse({ cursor: 'abc', limit: '5' })).toEqual({});
    expect(
      transactionExportQuerySchema.safeParse({ month: '2026-12', to: '2026-12-31' }).success,
    ).toBe(false);
    expect(
      transactionExportQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success,
    ).toBe(false);
  });

  it('has fixed, unique English column names starting with date, type and amount', () => {
    expect(transactionCsvColumns.slice(0, 3)).toEqual(['date', 'type', 'amount_bdt']);
    expect(new Set(transactionCsvColumns).size).toBe(transactionCsvColumns.length);
  });
});

describe('split expenses', () => {
  const cat = (n: number) => `6a1f7b1c-2d3e-4f50-8a9b-0c1d2e3f4a${String(n).padStart(2, '0')}`;
  const { categoryId: _category, ...noCategory } = valid;
  const split = {
    ...noCategory,
    amount: '100000',
    splits: [
      { categoryId: cat(1), amount: '75000' },
      { categoryId: cat(2), amount: '25000' },
    ],
  };

  it('accepts 2–10 lines with different categories that add up to the total', () => {
    expect(createTransactionSchema.safeParse(split).success).toBe(true);
    const ten = Array.from({ length: 10 }, (_, i) => ({ categoryId: cat(i), amount: '10000' }));
    expect(createTransactionSchema.safeParse({ ...split, splits: ten }).success).toBe(true);
  });

  it('rejects a breakdown that does not add up exactly', () => {
    const result = createTransactionSchema.safeParse({
      ...split,
      splits: [split.splits[0], { ...split.splits[1], amount: '24999' }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['splits']);
  });

  it('rejects too few or too many lines, repeated categories and zero amounts', () => {
    const one = [{ categoryId: cat(1), amount: '100000' }];
    expect(createTransactionSchema.safeParse({ ...split, splits: one }).success).toBe(false);
    const eleven = Array.from({ length: 11 }, (_, i) => ({ categoryId: cat(i), amount: '1' }));
    expect(
      createTransactionSchema.safeParse({ ...split, amount: '11', splits: eleven }).success,
    ).toBe(false);
    const same = [split.splits[0], { ...split.splits[1], categoryId: cat(1) }];
    expect(createTransactionSchema.safeParse({ ...split, splits: same }).success).toBe(false);
    const zero = [
      { ...split.splits[0], amount: '100000' },
      { ...split.splits[1], amount: '0' },
    ];
    expect(createTransactionSchema.safeParse({ ...split, splits: zero }).success).toBe(false);
  });

  it('needs a category or splits, never both, and splits only expenses', () => {
    expect(createTransactionSchema.safeParse(noCategory).success).toBe(false);
    expect(
      createTransactionSchema.safeParse({ ...split, categoryId: valid.categoryId }).success,
    ).toBe(false);
    expect(createTransactionSchema.safeParse({ ...split, kind: 'income' }).success).toBe(false);
    expect(
      createTransactionSchema.safeParse({
        ...split,
        kind: 'transfer',
        toAccountId: cat(9),
      }).success,
    ).toBe(false);
  });

  it('lets an edit replace the breakdown or go back to one category, not both at once', () => {
    expect(updateTransactionSchema.safeParse({ splits: split.splits }).success).toBe(true);
    expect(updateTransactionSchema.safeParse({ categoryId: cat(1) }).success).toBe(true);
    expect(
      updateTransactionSchema.safeParse({ categoryId: cat(1), splits: split.splits }).success,
    ).toBe(false);
  });
});

describe('refunds', () => {
  const refund = { amount: '5000', date: '2026-12-01', description: ' Returned shirt ' };

  it('takes an amount, date and description, plus optional tags and note', () => {
    expect(createRefundSchema.parse(refund).description).toBe('Returned shirt');
    expect(createRefundSchema.safeParse({ ...refund, tagIds: [], note: 'x' }).success).toBe(true);
  });

  it('never takes an account, category or link from the body: they come from the expense', () => {
    for (const extra of [
      { accountId: valid.accountId },
      { categoryId: valid.categoryId },
      { refundOfId: valid.categoryId },
      { kind: 'refund' },
    ]) {
      expect(createRefundSchema.safeParse({ ...refund, ...extra }).success).toBe(false);
    }
    expect(createRefundSchema.safeParse({ ...refund, amount: '0' }).success).toBe(false);
    expect(createRefundSchema.safeParse({ ...refund, description: '' }).success).toBe(false);
  });

  it('is not recorded through POST /transactions, but can be listed', () => {
    expect(createTransactionSchema.safeParse({ ...valid, kind: 'refund' }).success).toBe(false);
    expect(transactionListQuerySchema.parse({ kind: 'expense,refund' }).kind).toEqual([
      'expense',
      'refund',
    ]);
  });
});
