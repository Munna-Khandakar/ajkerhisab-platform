import type { ReactNode } from 'react';
import { Card, cn } from '@ajkerhisab/ui';

export interface Kpi {
  label: string;
  value: ReactNode;
  hint: string;
}

/** A row of headline figures; the first is highlighted. */
export function KpiGrid({ items, className }: { items: readonly Kpi[]; className?: string }) {
  return (
    <dl className={cn('grid gap-3 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {items.map(({ label, value, hint }, i) => (
        <Card
          key={label}
          // `glass` sets its own background, so the highlight needs `!` to win over it.
          className={cn(
            'grid gap-1',
            i === 0 && 'border-transparent bg-brand-deep! text-brand-bright',
          )}
        >
          <dt className="text-xs font-bold tracking-wide uppercase opacity-80">{label}</dt>
          <dd className="text-2xl font-extrabold tracking-tight">{value}</dd>
          <dd className="text-xs opacity-75">{hint}</dd>
        </Card>
      ))}
    </dl>
  );
}
