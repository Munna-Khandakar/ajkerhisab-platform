import { describe, expect, it } from 'vitest';
import {
  createTransactionSchema,
  transactionAmountSchema,
  transactionListQuerySchema,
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
    expect(transactionListQuerySchema.safeParse({ kind: 'transfer,refund' }).success).toBe(false);
  });
});
