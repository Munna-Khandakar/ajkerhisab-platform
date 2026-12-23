import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { recordTransactionInputSchema } from '@ajkerhisab/contracts';
import { toCreateTransaction } from './ai-write-tools.js';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const C = '00000000-0000-4000-8000-000000000003';
const input = (over: Record<string, unknown> = {}) =>
  recordTransactionInputSchema.parse({
    type: 'expense',
    amount: '1500.50',
    account_id: A,
    category_id: C,
    description: 'Lunch',
    idempotency_key: 'key-12345678',
    ...over,
  });
const message = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as Error).message;
  }
  throw new Error('expected a refusal');
};

describe('toCreateTransaction', () => {
  it('converts taka to poisha exactly and defaults the date to today', () => {
    expect(toCreateTransaction(input(), '2026-12-23')).toEqual({
      kind: 'expense',
      amount: '150050',
      date: '2026-12-23',
      accountId: A,
      categoryId: C,
      description: 'Lunch',
    });
    for (const [typed, minor] of [
      ['৳ 1,25,000', '12500000'],
      ['১২০.৫', '12050'],
      ['0.01', '1'],
    ]) {
      expect(toCreateTransaction(input({ amount: typed }), '2026-12-23').amount).toBe(minor);
    }
  });

  it('maps movements to the app’s fields', () => {
    expect(
      toCreateTransaction(
        input({
          type: 'card_payment',
          category_id: undefined,
          to_account_id: B,
          date: '2026-12-01',
        }),
        '2026-12-23',
      ),
    ).toEqual({
      kind: 'card_payment',
      amount: '150050',
      date: '2026-12-01',
      accountId: A,
      toAccountId: B,
      description: 'Lunch',
    });
  });

  it('refuses rounding, signs and zero instead of guessing', () => {
    for (const amount of ['10.555', '-5', '0', '0.00', 'abc']) {
      expect(message(() => toCreateTransaction(input({ amount }), '2026-12-23'))).toMatch(
        /^amount:/,
      );
    }
  });

  it('applies the app’s rules and names the tool’s fields', () => {
    expect(
      message(() => toCreateTransaction(input({ category_id: undefined }), '2026-12-23')),
    ).toContain('category_id: Choose a category');
    expect(
      message(() =>
        toCreateTransaction(input({ type: 'transfer', to_account_id: B }), '2026-12-23'),
      ),
    ).toContain('category_id: not used for this type');
    expect(
      message(() =>
        toCreateTransaction(input({ type: 'transfer', category_id: undefined }), '2026-12-23'),
      ),
    ).toContain('to_account_id');
    expect(
      message(() => toCreateTransaction(input({ amount: '1000000000.01' }), '2026-12-23')),
    ).toContain('amount');
  });
});
