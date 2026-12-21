'use client';

import type { Goal } from '@ajkerhisab/contracts';
import {
  Button,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { useGoalAllocations } from '@/lib/queries';
import { useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';

/** A goal's allocations, newest first, with the savings after each. Read-only by design. */
export function HistoryDialog({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const history = useGoalAllocations(workspace.id, goal?.id ?? null);
  const rows = history.data?.allocations ?? [];
  const signed = (minor: string) =>
    minor.startsWith('-')
      ? `−${formatBdt(minor.slice(1), locale)}`
      : `+${formatBdt(minor, locale)}`;

  return (
    <Dialog open={goal !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {goal ? (
          <div className="grid gap-4">
            <div className="grid gap-1">
              <DialogTitle>{tr('goals.history.title')}</DialogTitle>
              <DialogDescription>{goal.name}</DialogDescription>
            </div>
            {history.isError ? (
              <ErrorState error={history.error} onRetry={() => void history.refetch()} />
            ) : history.isPending ? (
              <LoadingCards count={1} />
            ) : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tr('goals.history.empty')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('goals.history.date')}
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('goals.history.note')}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">
                        {tr('goals.history.amount')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        {tr('goals.history.savedAfter')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className="border-b border-line/60">
                        <td className="py-2.5 pr-3 whitespace-nowrap">{formatDay(row.date)}</td>
                        <td className="py-2.5 pr-3 text-muted-foreground">{row.note ?? '—'}</td>
                        <td
                          className={cn(
                            'py-2.5 pr-3 text-right font-semibold whitespace-nowrap tabular-nums',
                            row.amount.startsWith('-') ? 'text-danger' : 'text-success',
                          )}
                        >
                          {signed(row.amount)}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap tabular-nums">
                          {formatBdt(row.savedAfter, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{tr('goals.history.hint')}</p>
            <div className="flex justify-end">
              <DialogClose asChild>
                <Button variant="ghost">{tr('common.close')}</Button>
              </DialogClose>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
