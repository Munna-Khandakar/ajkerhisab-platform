/**
 * Rounding modes for integer division. Every place that divides money must pick one explicitly.
 * - `half-even`: banker's rounding; default for derived amounts (interest, ratios) to avoid bias.
 * - `half-up`: ties away from zero; use only where a rule (e.g. a tax rule) requires it.
 * - `floor` / `ceil`: towards −∞ / +∞.
 * - `trunc`: towards zero.
 */
export type RoundingMode = 'half-even' | 'half-up' | 'floor' | 'ceil' | 'trunc';

/** Divide two bigints and round the quotient using `mode`. */
export function divRound(numerator: bigint, denominator: bigint, mode: RoundingMode): bigint {
  if (denominator === 0n) throw new RangeError('Division by zero');
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  const q = numerator / denominator; // truncates toward zero
  const r = numerator % denominator; // same sign as numerator
  if (r === 0n) return q;

  const negative = numerator < 0n;
  const absR2 = (r < 0n ? -r : r) * 2n;
  const awayFromZero = negative ? q - 1n : q + 1n;

  switch (mode) {
    case 'trunc':
      return q;
    case 'floor':
      return negative ? q - 1n : q;
    case 'ceil':
      return negative ? q : q + 1n;
    case 'half-up':
      return absR2 >= denominator ? awayFromZero : q;
    case 'half-even':
      if (absR2 > denominator) return awayFromZero;
      if (absR2 < denominator) return q;
      return q % 2n === 0n ? q : awayFromZero;
  }
}
