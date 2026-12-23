import { divRound, money, type Money } from '@ajkerhisab/money';

export interface LoanInput {
  principal: Money;
  /** Nominal annual percentage in basis points: 950 = 9.50%. */
  annualRateBps: number;
  months: number;
  /**
   * Paid on top of the regular EMI every month (an early-repayment what-if). The EMI itself is
   * unchanged; the loan just ends sooner. Defaults to zero.
   */
  extraPayment?: Money;
}
export interface LoanPayment {
  month: number;
  payment: Money;
  principal: Money;
  interest: Money;
  balance: Money;
}

/** Fixed nominal rate, monthly reducing balance; excludes fees, insurance and day-count accrual. */
export function calculateLoan({ principal, annualRateBps, months, extraPayment }: LoanInput) {
  if (
    principal.currency !== 'BDT' ||
    principal.minor <= 0n ||
    principal.minor > 99_999_999_999_999_999_999n
  )
    throw new RangeError('Expected a positive BDT principal of at most 20 minor-unit digits');
  if (!Number.isInteger(annualRateBps) || annualRateBps < 0 || annualRateBps > 10_000)
    throw new RangeError('annualRateBps must be an integer between 0 and 10000');
  if (!Number.isInteger(months) || months < 1 || months > 360)
    throw new RangeError('months must be an integer between 1 and 360');
  const extra = extraPayment?.minor ?? 0n;
  if (extraPayment && (extraPayment.currency !== 'BDT' || extra < 0n))
    throw new RangeError('Expected a non-negative BDT extra payment');
  // r = annualRateBps / 120000. Evaluate P*r*(1+r)^n/((1+r)^n-1)
  // as an exact ratio; round the regular payment UP to the next poisha.
  const rate = BigInt(annualRateBps);
  const denominator = 120_000n;
  const power = (denominator + rate) ** BigInt(months);
  const exact =
    rate === 0n
      ? divRound(principal.minor, BigInt(months), 'ceil')
      : divRound(
          principal.minor * rate * power,
          denominator * (power - denominator ** BigInt(months)),
          'ceil',
        );
  // Whole poisha can't always end exactly on the term: at a high rate over a long term, a
  // fraction of a poisha compounds. Rounding up ends the loan early instead. Where monthly
  // interest rounding would still eat the repayment and leave a balloon last payment, raise the
  // payment a poisha at a time until the last payment is no bigger than the others.
  let monthly = exact;
  let plan = schedule(principal.minor, rate, months, monthly, extra);
  for (let bumps = 0; plan.balloon; bumps++) {
    if (bumps >= MAX_BUMPS) throw new RangeError('This rate and term never pay the loan down');
    monthly += 1n;
    plan = schedule(principal.minor, rate, months, monthly, extra);
  }
  return {
    monthly: money(monthly),
    total: money(plan.total),
    interest: money(plan.totalInterest),
    finalPayment: plan.rows.at(-1)!.payment,
    schedule: plan.rows,
  };
}

/** Raising the payment this many poisha always clears a balloon within the input limits. */
const MAX_BUMPS = 10_000;

function schedule(
  principal: bigint,
  rate: bigint,
  months: number,
  monthly: bigint,
  extra: bigint,
): { rows: LoanPayment[]; total: bigint; totalInterest: bigint; balloon: boolean } {
  const denominator = 120_000n;
  let balance = principal;
  let total = 0n;
  let totalInterest = 0n;
  const rows: LoanPayment[] = [];
  for (let month = 1; month <= months && balance > 0n; month++) {
    // Monthly interest rounds half-even to poisha. The last payment clears the
    // actual balance; totals come from the schedule, never rounded EMI × term.
    const interest = divRound(balance * rate, denominator, 'half-even');
    const due = balance + interest;
    const planned = monthly + extra;
    const payment = month === months || planned > due ? due : planned;
    const repaid = payment - interest;
    balance -= repaid;
    total += payment;
    totalInterest += interest;
    rows.push({
      month,
      payment: money(payment),
      principal: money(repaid),
      interest: money(interest),
      balance: money(balance),
    });
  }
  const last = rows.at(-1)!.payment.minor;
  return { rows, total, totalInterest, balloon: rows.length > 1 && last > monthly + extra };
}
