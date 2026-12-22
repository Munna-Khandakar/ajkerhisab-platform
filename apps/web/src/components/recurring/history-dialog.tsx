'use client';

import type { RecurringTemplate } from '@ajkerhisab/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { useOccurrences } from '@/lib/queries';
import { useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useTransactionDialogs } from '../transactions/transaction-dialogs';

/** Recorded and skipped occurrences, newest first, linking to each transaction. */
export function OccurrenceHistoryDialog({
  template,
  onClose,
}: {
  template: RecurringTemplate | null;
  onClose: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const dialogs = useTransactionDialogs();
  const history = useOccurrences(workspace.id, template?.id ?? null);
  const rows = history.data?.occurrences ?? [];

  return (
    <Dialog open={template !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {template ? (
          <div className="grid gap-4">
            <div className="grid gap-1">
              <DialogTitle>{tr('recurring.historyTitle')}</DialogTitle>
              <DialogDescription>{template.name}</DialogDescription>
            </div>
            {history.isError ? (
              <ErrorState error={history.error} onRetry={() => void history.refetch()} />
            ) : history.isPending ? (
              <LoadingCards count={1} />
            ) : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tr('recurring.historyEmpty')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('recurring.history.scheduled')}
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('recurring.history.result')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        {tr('recurring.col.amount')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className="border-b border-line/60">
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {formatDay(row.occurrenceDate)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {row.transaction ? (
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                className="font-semibold underline-offset-4 hover:underline"
                                onClick={() => {
                                  const id = row.transaction!.id;
                                  onClose();
                                  dialogs.openDetail(id);
                                }}
                              >
                                {tr('recurring.history.recorded')}
                              </button>
                              <span className="text-xs text-muted-foreground">
                                {tr('recurring.history.on', {
                                  date: formatDay(row.transaction.date),
                                })}
                              </span>
                              {row.transaction.status === 'reversed' ? (
                                <Badge tone="warning">{tr('recurring.history.reversed')}</Badge>
                              ) : null}
                            </span>
                          ) : (
                            <Badge>{tr('recurring.history.skipped')}</Badge>
                          )}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap tabular-nums">
                          {row.transaction ? formatBdt(row.transaction.amount, locale) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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
