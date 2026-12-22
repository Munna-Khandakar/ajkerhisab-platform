import { addDays } from '../../common/dates.js';
import { BILL_DUE_SOON_DAYS, type BillStatus } from '@ajkerhisab/contracts';

/** A bill's derived figures (FR-BILL-002); amounts in minor units, dates as YYYY-MM-DD. */
export function billFigures(input: {
  amount: bigint;
  paid: bigint;
  dueDate: string;
  closed: boolean;
  today: string;
}): { status: BillStatus; outstanding: bigint; dueSoon: boolean } {
  const { amount, paid, dueDate, closed, today } = input;
  const status: BillStatus = closed
    ? 'closed'
    : paid >= amount
      ? 'paid'
      : dueDate < today
        ? 'overdue'
        : paid > 0n
          ? 'partial'
          : 'upcoming';
  const open = status !== 'closed' && status !== 'paid';
  return {
    status,
    outstanding: open ? amount - paid : 0n,
    dueSoon: open && dueDate <= addDays(today, BILL_DUE_SOON_DAYS - 1),
  };
}
