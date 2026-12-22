'use client';

import type { RecurringTemplate } from '@ajkerhisab/contracts';
import type { MessageKey } from '@ajkerhisab/i18n';
import { Badge } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';

/** "Monthly", or "Every 2 months". */
export function useScheduleLabel() {
  const tr = useT();
  return (t: Pick<RecurringTemplate, 'frequency' | 'interval'>) =>
    t.interval === 1
      ? tr(`recurring.frequency.${t.frequency}` as MessageKey)
      : tr(`recurring.every.${t.frequency}` as MessageKey, { count: t.interval });
}

/** Due (with how many), Active or Paused. */
export function RecurringBadge({ template }: { template: RecurringTemplate }) {
  const tr = useT();
  if (template.status === 'paused') return <Badge>{tr('recurring.status.paused')}</Badge>;
  if (template.due) {
    return (
      <Badge tone="warning">
        {template.dueCount > 1
          ? tr(template.dueCount >= 12 ? 'recurring.dueCountMax' : 'recurring.dueCount', {
              count: template.dueCount,
            })
          : tr('recurring.status.due')}
      </Badge>
    );
  }
  return <Badge tone="success">{tr('recurring.status.active')}</Badge>;
}
