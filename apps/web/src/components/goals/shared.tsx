'use client';

import type { Goal } from '@ajkerhisab/contracts';
import { Badge, cn } from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { useLocale, useT } from '../i18n-provider';

/** In progress, Target reached (not yet marked completed), Completed or Archived. */
export function GoalBadge({ goal }: { goal: Goal }) {
  const tr = useT();
  if (goal.status === 'archived') return <Badge>{tr('goals.status.archived')}</Badge>;
  if (goal.status === 'completed')
    return <Badge tone="brand">{tr('goals.status.completed')}</Badge>;
  if (goal.reached) return <Badge tone="success">{tr('goals.status.reached')}</Badge>;
  return <Badge tone="neutral">{tr('goals.status.active')}</Badge>;
}

/** Saved of target with a progress bar (capped at 100% wide; the label keeps the real %). */
export function GoalProgress({ goal, compact = false }: { goal: Goal; compact?: boolean }) {
  const tr = useT();
  const locale = useLocale();
  const shown = Math.min(goal.percent, 100);
  const percent = tr('goals.percent', { percent: goal.percent });
  return (
    <div className="grid gap-1.5">
      {compact ? (
        <div className="flex items-baseline justify-between gap-3">
          <strong className="min-w-0 truncate">{goal.name}</strong>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {formatBdt(goal.saved, locale)} / {formatBdt(goal.target, locale)}
          </span>
        </div>
      ) : null}
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={goal.name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={percent}
      >
        <div
          className={cn(
            'h-full rounded-full',
            goal.status === 'archived'
              ? 'bg-subtle'
              : goal.overdue
                ? 'bg-warning'
                : 'bg-brand-accent',
          )}
          style={{ width: `${shown}%` }}
        />
      </div>
    </div>
  );
}
