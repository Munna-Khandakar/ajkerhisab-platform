import { calculateLoan } from '@ajkerhisab/calculators';
import { annualRateTextSchema, loanCalculatorSchema, monthTextSchema } from '@ajkerhisab/contracts';
import { toLatinDigits } from '@ajkerhisab/i18n';
import { money } from '@ajkerhisab/money';
import { shiftMonth } from './report-period';
import { monthsBetween } from './savings-plan';

/**
 * The in-app loan calculator (P5-04, FR-CALC-003). Pure, so it can be tested without a page.
 * Amounts are minor-unit strings, as the API sends them; months are YYYY-MM in Asia/Dhaka.
 */

/** The longest term the shared calculator accepts. */
export const MAX_LOAN_MONTHS = 360;

/** "9.5", "৯.৫", "12%" → basis points (950); null unless 0–100 with at most two decimals. */
export function parseRateBps(text: string): number | null {
  const rate = toLatinDigits(text.trim()).replace(/\s*%$/, '');
  if (!annualRateTextSchema.safeParse(rate).success) return null;
  const [whole, fraction = ''] = rate.split('.');
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return bps <= 10_000 ? bps : null;
}

/** Basis points as a plain percentage for display: 1150 → "11.5", 1200 → "12", 5 → "0.05". */
export function formatRate(bps: number): string {
  const fraction = String(bps % 100)
    .padStart(2, '0')
    .replace(/0+$/, '');
  return fraction ? `${Math.trunc(bps / 100)}.${fraction}` : String(Math.trunc(bps / 100));
}

/** "36", "৩৬" → 36; null unless a whole number of months from 1 to 360. */
export function parseTermMonths(text: string): number | null {
  const months = toLatinDigits(text.trim());
  if (!monthTextSchema.safeParse(months).success) return null;
  const n = Number(months);
  return n <= MAX_LOAN_MONTHS ? n : null;
}

/**
 * Monthly payments left before a due date, the first next month and the last in the due
 * date's month. Null without a due date, or when it is this month or earlier, or too far.
 */
export function monthsUntil(dueDate: string | null, today: string): number | null {
  if (!dueDate) return null;
  const n = monthsBetween(today.slice(0, 7), dueDate.slice(0, 7));
  return n >= 1 && n <= MAX_LOAN_MONTHS ? n : null;
}

export interface ScheduleRow {
  /** The calendar month of the payment (YYYY-MM). */
  month: string;
  payment: string;
  principal: string;
  interest: string;
  balance: string;
}

export interface LoanPlan {
  monthly: string;
  total: string;
  interest: string;
  finalPayment: string;
  /**
   * Number of payments: fewer than the term with an extra payment, or when rounding the payment
   * up to the poisha ends it early (a high rate over a long term).
   */
  payments: number;
  firstMonth: string;
  lastMonth: string;
  schedule: ScheduleRow[];
  /** With an extra payment: what it saves against the plain schedule. */
  saving: { months: number; interest: string } | null;
}

/**
 * EMI, totals and a calendar schedule, the first payment next month. Rounding comes from the
 * shared calculator: the EMI rounds up to the poisha, monthly interest half-even, and the last
 * payment clears the exact balance.
 */
export function loanPlan(input: {
  principal: string;
  annualRateBps: number;
  months: number;
  /** Paid on top of the EMI each month; "0" for none. */
  extra: string;
  thisMonth: string;
}): LoanPlan {
  const parsed = loanCalculatorSchema.parse({
    principal: input.principal,
    annualRateBps: input.annualRateBps,
    months: input.months,
  });
  const base = {
    principal: money(BigInt(parsed.principal)),
    annualRateBps: parsed.annualRateBps,
    months: parsed.months,
  };
  const extra = BigInt(input.extra);
  const result = calculateLoan({ ...base, extraPayment: money(extra) });
  const plain = extra > 0n ? calculateLoan(base) : null;
  const firstMonth = shiftMonth(input.thisMonth, 1);
  const schedule = result.schedule.map((p) => ({
    month: shiftMonth(firstMonth, p.month - 1),
    payment: p.payment.minor.toString(),
    principal: p.principal.minor.toString(),
    interest: p.interest.minor.toString(),
    balance: p.balance.minor.toString(),
  }));
  return {
    monthly: result.monthly.minor.toString(),
    total: result.total.minor.toString(),
    interest: result.interest.minor.toString(),
    finalPayment: result.finalPayment.minor.toString(),
    payments: schedule.length,
    firstMonth,
    lastMonth: schedule.at(-1)!.month,
    schedule,
    saving: plain
      ? {
          months: plain.schedule.length - result.schedule.length,
          interest: (plain.interest.minor - result.interest.minor).toString(),
        }
      : null,
  };
}

/** Minor units as a plain decimal for a spreadsheet: "-1250.50". */
function decimal(minor: string): string {
  const value = BigInt(minor);
  const abs = value < 0n ? -value : value;
  const text = `${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
  return value < 0n ? `-${text}` : text;
}

/** The schedule as CSV (UTF-8 with BOM, CRLF), the same conventions as the data exports. */
export function scheduleCsv(schedule: ScheduleRow[]): string {
  const lines = [
    'payment_month,payment,principal,interest,balance',
    ...schedule.map((r) =>
      [
        r.month,
        decimal(r.payment),
        decimal(r.principal),
        decimal(r.interest),
        decimal(r.balance),
      ].join(','),
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
