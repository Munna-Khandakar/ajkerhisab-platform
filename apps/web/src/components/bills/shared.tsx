'use client';

import type { Bill, BillStatus } from '@ajkerhisab/contracts';
import { Badge } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';

const TONES: Record<BillStatus, 'neutral' | 'success' | 'warning' | 'danger'> = {
  upcoming: 'neutral',
  partial: 'warning',
  overdue: 'danger',
  paid: 'success',
  closed: 'neutral',
};

/** Upcoming, Partly paid, Overdue, Paid or Closed; plus "Due soon" for an open bill. */
export function BillStatusBadge({ bill }: { bill: Pick<Bill, 'status' | 'dueSoon'> }) {
  const tr = useT();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={TONES[bill.status]}>{tr(`bills.status.${bill.status}`)}</Badge>
      {bill.dueSoon && bill.status === 'upcoming' ? (
        <Badge tone="warning">{tr('bills.dueSoon')}</Badge>
      ) : null}
    </span>
  );
}
