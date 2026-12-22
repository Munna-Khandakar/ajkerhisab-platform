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
  const monthly =
    rate === 0n
      ? divRound(principal.minor, BigInt(months), 'ceil')
      : divRound(
          principal.minor * rate * power,
          denominator * (power - denominator ** BigInt(months)),
          'ceil',
        );
  let balance = principal.minor;
  let total = 0n;
  let totalInterest = 0n;
  const schedule: LoanPayment[] = [];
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
    schedule.push({
      month,
      payment: money(payment),
      principal: money(repaid),
      interest: money(interest),
      balance: money(balance),
    });
  }
  return {
    monthly: money(monthly),
    total: money(total),
    interest: money(totalInterest),
    finalPayment: schedule.at(-1)!.payment,
    schedule,
  };
}
