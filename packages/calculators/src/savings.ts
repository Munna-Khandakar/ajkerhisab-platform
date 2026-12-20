import { divRound, money, subtract, type Money } from '@ajkerhisab/money';

export interface MonthlySavingInput {
  /** The goal amount. */
  target: Money;
  /** Already saved towards the goal. */
  saved: Money;
  /** Whole months remaining until the target date (≥ 1). */
  months: number;
}

export interface MonthlySavingResult {
  /** Amount still needed (never negative). */
  remaining: Money;
  /** Contribution per month, rounded up to the next poisha so the goal is always reached. */
  monthly: Money;
  months: number;
}

/**
 * How much to save each month to reach a target. Pure integer arithmetic: no interest,
 * no floating point. Rounds the monthly amount up (ceil) so n × monthly ≥ remaining.
 */
export function monthlySavingRequired(input: MonthlySavingInput): MonthlySavingResult {
  const { target, saved, months } = input;
  if (!Number.isInteger(months) || months < 1) {
    throw new RangeError(`months must be a positive integer, got ${months}`);
  }
  let remaining = subtract(target, saved);
  if (remaining.minor < 0n) remaining = money(0n, remaining.currency);
  const monthly = money(divRound(remaining.minor, BigInt(months), 'ceil'), remaining.currency);
  return { remaining, monthly, months };
}
