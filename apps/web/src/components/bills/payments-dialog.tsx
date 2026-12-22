'use client';

import type { Bill } from '@ajkerhisab/contracts';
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
import { useBillPayments } from '@/lib/queries';
import { useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from '../transactions/lookups';
import { useTransactionDialogs } from '../transactions/transaction-dialogs';

/** A bill's payments, newest first; each opens its transaction (where it can be reversed). */
export function PaymentsDialog({ bill, onClose }: { bill: Bill | null; onClose: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const lookups = useLookups();
  const dialogs = useTransactionDialogs();
  const payments = useBillPayments(workspace.id, bill?.id ?? null);
  const rows = payments.data?.payments ?? [];

  return (
    <Dialog open={bill !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {bill ? (
          <div className="grid gap-4">
            <div className="grid gap-1">
              <DialogTitle>{tr('bills.paymentsTitle')}</DialogTitle>
              <DialogDescription>{bill.name}</DialogDescription>
            </div>
            {payments.isError ? (
              <ErrorState error={payments.error} onRetry={() => void payments.refetch()} />
            ) : payments.isPending ? (
              <LoadingCards count={1} />
            ) : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tr('bills.paymentsEmpty')}</p>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('bills.payments.date')}
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('bills.payments.account')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        {tr('bills.col.amount')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.id} className="border-b border-line/60">
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              className="font-semibold underline-offset-4 hover:underline"
                              aria-label={tr('bills.payments.view', { date: formatDay(p.date) })}
                              onClick={() => {
                                onClose();
                                dialogs.openDetail(p.transactionId);
                              }}
                            >
                              {formatDay(p.date)}
                            </button>
                            {p.status === 'reversed' ? (
                              <Badge tone="warning">{tr('bills.payments.reversed')}</Badge>
                            ) : null}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          {lookups.account.get(p.accountId)?.name ?? '—'}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap tabular-nums">
                          <span className={p.status === 'reversed' ? 'line-through' : undefined}>
                            {formatBdt(p.amount, locale)}
                          </span>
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
