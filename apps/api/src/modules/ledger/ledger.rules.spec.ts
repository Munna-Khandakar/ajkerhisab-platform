import {
  assertBalanced,
  LedgerRuleError,
  MAX_LINES_PER_ENTRY,
  mirrorLines,
} from './ledger.rules.js';

const line = (accountId: string, amount: bigint) => ({ accountId, amount });

function codeOf(fn: () => void): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof LedgerRuleError) return error.code;
    throw error;
  }
  return undefined;
}

describe('ledger rules', () => {
  it('accepts balanced entries, including splits', () => {
    expect(codeOf(() => assertBalanced([line('exp', 100n), line('cash', -100n)]))).toBeUndefined();
    expect(
      codeOf(() =>
        assertBalanced([
          line('a', 33_334n),
          line('b', 33_333n),
          line('c', 33_333n),
          line('cash', -100_000n),
        ]),
      ),
    ).toBeUndefined();
  });

  it('rejects structural problems with stable codes', () => {
    expect(codeOf(() => assertBalanced([]))).toBe('too_few_lines');
    expect(codeOf(() => assertBalanced([line('a', 1n)]))).toBe('too_few_lines');
    expect(codeOf(() => assertBalanced([line('a', 0n), line('b', 0n)]))).toBe('zero_amount');
    expect(codeOf(() => assertBalanced([line('a', 100n), line('b', -99n)]))).toBe('unbalanced');
    const many = Array.from({ length: MAX_LINES_PER_ENTRY + 2 }, (_, i) =>
      line(String(i), i % 2 ? -1n : 1n),
    );
    expect(codeOf(() => assertBalanced(many))).toBe('too_many_lines');
  });

  it('is exact beyond the float-safe integer range', () => {
    const big = 2n ** 62n;
    expect(codeOf(() => assertBalanced([line('a', big + 1n), line('b', -big)]))).toBe('unbalanced');
    expect(
      codeOf(() => assertBalanced([line('a', big + 1n), line('b', -(big + 1n))])),
    ).toBeUndefined();
  });

  it('mirrors lines for reversals so the pair nets to zero', () => {
    const original = [line('exp', 125_050n), line('cash', -125_050n)];
    const mirrored = mirrorLines(original);
    expect(mirrored.map((l) => l.amount)).toEqual([-125_050n, 125_050n]);
    expect(mirrored.map((l) => l.accountId)).toEqual(['exp', 'cash']);
    const net = [...original, ...mirrored].reduce((s, l) => s + l.amount, 0n);
    expect(net).toBe(0n);
  });

  it('maps to HTTP 422 with the code in the body', () => {
    const error = new LedgerRuleError('unbalanced');
    expect(error.getStatus()).toBe(422);
    expect(error.getResponse()).toMatchObject({ code: 'unbalanced' });
  });
});
