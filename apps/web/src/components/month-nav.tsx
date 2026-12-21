'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Input } from '@ajkerhisab/ui';
import { useT } from './i18n-provider';

/** Shift a YYYY-MM month by whole months (calendar arithmetic, no time zones involved). */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/**
 * Previous month · month picker · next month. `month` null means no month is selected (e.g. all
 * dates): the arrows then start from `max`. Months after `max` can't be chosen.
 */
export function MonthNav({
  month,
  max,
  onChange,
}: {
  month: string | null;
  max: string;
  onChange: (month: string | null) => void;
}) {
  const tr = useT();
  return (
    <>
      <Button
        size="icon"
        variant="secondary"
        aria-label={tr('transactions.prevMonth')}
        onClick={() => onChange(shiftMonth(month ?? max, -1))}
      >
        <ChevronLeft />
      </Button>
      <Input
        type="month"
        aria-label={tr('transactions.month')}
        className="w-auto"
        value={month ?? ''}
        max={max}
        onChange={(e) => onChange(e.target.value || null)}
      />
      <Button
        size="icon"
        variant="secondary"
        aria-label={tr('transactions.nextMonth')}
        disabled={month !== null && month >= max}
        onClick={() => onChange(shiftMonth(month ?? max, 1))}
      >
        <ChevronRight />
      </Button>
    </>
  );
}
