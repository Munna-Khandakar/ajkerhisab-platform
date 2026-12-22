import type { DebtStatus } from '@ajkerhisab/contracts';

/** A debt's status (FR-DEBT-005): cancelled › settled (nothing outstanding) › overdue › open. */
export function debtFigures(input: {
  /** Natural sign: owed (borrowed) or to collect (lent), in minor units. */
  outstanding: bigint;
  dueDate: string | null;
  cancelled: boolean;
  today: string;
}): DebtStatus {
  if (input.cancelled) return 'cancelled';
  if (input.outstanding <= 0n) return 'settled';
  if (input.dueDate && input.dueDate < input.today) return 'overdue';
  return 'open';
}
