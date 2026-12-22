'use client';

import type { DebtStatus } from '@ajkerhisab/contracts';
import { Badge } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';

const TONES: Record<DebtStatus, 'neutral' | 'success' | 'danger'> = {
  open: 'neutral',
  overdue: 'danger',
  settled: 'success',
  cancelled: 'neutral',
};

/** Open, Overdue, Settled or Cancelled. */
export function DebtStatusBadge({ status }: { status: DebtStatus }) {
  const tr = useT();
  return <Badge tone={TONES[status]}>{tr(`debt.status.${status}`)}</Badge>;
}
