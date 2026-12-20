import { UnprocessableEntityException } from '@nestjs/common';

/**
 * Pure ledger rules (no I/O), shared by LedgerService and its tests. Amounts are signed
 * integer minor units: positive = debit, negative = credit. No floating point anywhere.
 */

/** Hard ceiling for one entry. The UI caps split transactions lower (10 lines). */
export const MAX_LINES_PER_ENTRY = 100;

export type LedgerRuleCode =
  | 'too_few_lines'
  | 'too_many_lines'
  | 'zero_amount'
  | 'unbalanced'
  | 'account_not_found'
  | 'currency_mismatch'
  | 'account_archived'
  | 'entry_not_found'
  | 'already_reversed'
  | 'cannot_reverse_reversal';

const messages: Record<LedgerRuleCode, string> = {
  too_few_lines: 'A journal entry needs at least two lines.',
  too_many_lines: `A journal entry can have at most ${MAX_LINES_PER_ENTRY} lines.`,
  zero_amount: 'Journal line amounts cannot be zero.',
  unbalanced: 'Debits and credits must be equal.',
  account_not_found: 'Account not found.',
  currency_mismatch: 'All amounts in one transaction must use the same currency.',
  account_archived: 'This account is archived. Restore it before recording new transactions.',
  entry_not_found: 'Transaction not found.',
  already_reversed: 'This transaction has already been reversed.',
  cannot_reverse_reversal: 'A reversal cannot itself be reversed.',
};

/** A business-rule violation: HTTP 422 with a stable machine-readable `code`. */
export class LedgerRuleError extends UnprocessableEntityException {
  constructor(readonly code: LedgerRuleCode) {
    super({ error: 'Unprocessable Entity', message: messages[code], code });
  }
}

export interface LineInput {
  accountId: string;
  amount: bigint;
  memo?: string | null;
}

/** Structural checks that need no database: line count, non-zero amounts, balance. */
export function assertBalanced(lines: readonly LineInput[]): void {
  if (lines.length < 2) throw new LedgerRuleError('too_few_lines');
  if (lines.length > MAX_LINES_PER_ENTRY) throw new LedgerRuleError('too_many_lines');
  let total = 0n;
  for (const line of lines) {
    if (line.amount === 0n) throw new LedgerRuleError('zero_amount');
    total += line.amount;
  }
  if (total !== 0n) throw new LedgerRuleError('unbalanced');
}

/** The lines of a reversal: same accounts, opposite signs, same order. */
export function mirrorLines(lines: readonly LineInput[]): LineInput[] {
  return lines.map((l) => ({ accountId: l.accountId, amount: -l.amount, memo: l.memo ?? null }));
}
