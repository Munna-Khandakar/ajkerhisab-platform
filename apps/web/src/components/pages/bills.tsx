'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Info, Plus } from 'lucide-react';
import { useState } from 'react';
import type { Bill } from '@ajkerhisab/contracts';
import type { MessageKey } from '@ajkerhisab/i18n';
import {
  Button,
  Card,
  CardTitle,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt } from '@/lib/money';
import { keys, useBills } from '@/lib/queries';
import { Money, useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { BillDialog } from '../bills/bill-dialog';
import { PayDialog } from '../bills/pay-dialog';
import { PaymentsDialog } from '../bills/payments-dialog';
import { BillStatusBadge } from '../bills/shared';
import { useLocale, useT } from '../i18n-provider';
import { KpiGrid } from '../kpis';
import { ErrorState, LoadingCards, PageHeader } from '../states';
import { useLookups } from '../transactions/lookups';

type View = 'open' | 'settled';
type Confirm = { kind: 'close' | 'delete'; bill: Bill };

/** Bills and subscriptions (FR-BILL-*): what is due, full and partial payments, close. */
export function BillsPage() {
  const tr = useT();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const [view, setView] = useState<View>('open');
  const bills = useBills(workspace.id, view);
  const lookups = useLookups();
  const [editing, setEditing] = useState<{ bill?: Bill } | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [viewing, setViewing] = useState<Bill | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const data = bills.data?.view === view ? bills.data : undefined;
  const summary = bills.data?.summary;
  const rows = data?.bills ?? [];
  // No bills at all, open or settled: the first-run empty state.
  const none = summary !== undefined && summary.openCount + summary.settledCount === 0;

  const details = (b: Bill) =>
    [
      tr(`bills.frequency.${b.frequency}`),
      lookups.categoryLabel(b.categoryId),
      b.payeeId ? lookups.payee.get(b.payeeId)?.name : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <>
      <PageHeader
        title={tr('bills.title')}
        subtitle={tr('bills.subtitle')}
        actions={
          canWrite ? (
            <Button variant="primary" onClick={() => setEditing({})}>
              <Plus />
              {tr('bills.create')}
            </Button>
          ) : null
        }
      />

      {bills.isError ? (
        <ErrorState error={bills.error} onRetry={() => void bills.refetch()} />
      ) : !summary ? (
        <LoadingCards count={2} />
      ) : (
        <div className="grid min-w-0 gap-4">
          <KpiGrid
            className="xl:grid-cols-3"
            items={[
              {
                label: tr('bills.kpi.outstanding'),
                value: <Money minor={summary.outstanding} />,
                hint: tr('bills.kpi.outstandingHint', { count: summary.openCount }),
              },
              {
                label: tr('bills.kpi.overdue'),
                value: <Money minor={summary.overdue} />,
                hint: tr('bills.kpi.overdueHint', { count: summary.overdueCount }),
              },
              {
                label: tr('bills.kpi.paid'),
                value: <Money minor={summary.paidThisMonth} />,
                hint: tr('bills.kpi.paidHint'),
              },
            ]}
          />

          <Card role="region" className="grid min-w-0 gap-3" aria-labelledby="bills-list">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <CardTitle id="bills-list">{tr('bills.title')}</CardTitle>
              <div className="flex gap-1" role="group" aria-label={tr('bills.view.label')}>
                {(['open', 'settled'] as const).map((v) => (
                  <Button
                    key={v}
                    size="sm"
                    variant={view === v ? 'primary' : 'ghost'}
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                  >
                    {tr(`bills.view.${v}`)}
                  </Button>
                ))}
              </div>
            </div>
            {!data ? (
              <LoadingCards count={1} />
            ) : rows.length === 0 ? (
              <div className="grid justify-items-start gap-3 py-2">
                <CalendarClock aria-hidden className="size-8 text-subtle" />
                <div className="grid gap-1">
                  <p className="font-semibold">
                    {tr(
                      none
                        ? 'bills.empty'
                        : view === 'open'
                          ? 'bills.openEmpty'
                          : 'bills.settledEmpty',
                    )}
                  </p>
                  {none ? (
                    <p className="text-sm text-muted-foreground">{tr('bills.emptyHint')}</p>
                  ) : null}
                </div>
                {none && canWrite ? (
                  <Button variant="primary" size="sm" onClick={() => setEditing({})}>
                    <Plus />
                    {tr('bills.create')}
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="relative min-w-0 overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('bills.col.bill')}
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('bills.col.due')}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">
                        {tr('bills.col.amount')}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">
                        {tr('bills.col.outstanding')}
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('bills.col.status')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        <span className="sr-only">{tr('bills.col.actions')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((b) => (
                      <BillRow
                        key={b.id}
                        bill={b}
                        canWrite={canWrite}
                        details={details(b)}
                        onPay={() => setPaying(b)}
                        onPayments={() => setViewing(b)}
                        onEdit={() => setEditing({ bill: b })}
                        onClose={() => setConfirm({ kind: 'close', bill: b })}
                        onDelete={() => setConfirm({ kind: 'delete', bill: b })}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        {tr('bills.note')}
      </p>

      <BillDialog
        open={editing !== null}
        onOpenChange={(open) => (open ? null : setEditing(null))}
        bill={editing?.bill}
      />
      <PayDialog bill={paying} onClose={() => setPaying(null)} />
      <PaymentsDialog bill={viewing} onClose={() => setViewing(null)} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function BillRow({
  bill: b,
  canWrite,
  details,
  onPay,
  onPayments,
  onEdit,
  onClose,
  onDelete,
}: {
  bill: Bill;
  canWrite: boolean;
  details: string;
  onPay: () => void;
  onPayments: () => void;
  onEdit: () => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const open = b.status !== 'paid' && b.status !== 'closed';
  const paid = BigInt(b.paid) > 0n;
  const named = (key: MessageKey) => `${tr(key)}: ${b.name}`;

  return (
    <tr className="border-b border-line/60 align-top" aria-label={b.name}>
      <td className="py-2.5 pr-3">
        <span className="font-semibold">{b.name}</span>
        <span className="block text-xs text-muted-foreground">{details}</span>
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap">{formatDay(b.dueDate)}</td>
      <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums">
        {formatBdt(b.amount, locale)}
        {paid && open ? (
          <span className="block text-xs text-muted-foreground">
            {tr('bills.paidOf', { paid: formatBdt(b.paid, locale) })}
          </span>
        ) : null}
      </td>
      <td
        className={cn(
          'py-2.5 pr-3 text-right font-semibold whitespace-nowrap tabular-nums',
          b.status === 'overdue' && 'text-danger',
        )}
      >
        {formatBdt(b.outstanding, locale)}
      </td>
      <td className="py-2.5 pr-3">
        <BillStatusBadge bill={b} />
      </td>
      <td className="py-2.5">
        <div className="flex flex-wrap justify-end gap-1">
          {canWrite && open ? (
            <Button variant="primary" size="sm" aria-label={named('bills.pay')} onClick={onPay}>
              {tr('bills.pay')}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            aria-label={named('bills.payments')}
            onClick={onPayments}
          >
            {tr('bills.payments')}
          </Button>
          {canWrite && open ? (
            <>
              <Button variant="ghost" size="sm" aria-label={named('bills.edit')} onClick={onEdit}>
                {tr('bills.edit')}
              </Button>
              <Button variant="ghost" size="sm" aria-label={named('bills.close')} onClick={onClose}>
                {tr('bills.close')}
              </Button>
              {!paid && !b.nextBillId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={named('bills.delete')}
                  onClick={onDelete}
                >
                  {tr('bills.delete')}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

/** Close a bill without paying the rest, or delete one that has no history. */
function ConfirmDialog({ confirm, onClose }: { confirm: Confirm | null; onClose: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: ({ kind, bill }: Confirm) =>
      kind === 'close'
        ? api(`/workspaces/${workspace.id}/bills/${bill.id}/close`, { method: 'POST', json: {} })
        : api(`/workspaces/${workspace.id}/bills/${bill.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.bills(workspace.id) });
      onClose();
    },
    onError: async (error) => {
      if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500) {
        await qc.invalidateQueries({ queryKey: keys.bills(workspace.id) });
      }
    },
  });
  const code = run.error instanceof ApiRequestError ? run.error.code : undefined;
  return (
    <Dialog
      open={confirm !== null}
      onOpenChange={(open) => {
        if (!open) {
          run.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        {confirm ? (
          <div className="grid gap-4">
            <DialogTitle>
              {tr(confirm.kind === 'close' ? 'bills.closeTitle' : 'bills.deleteTitle', {
                name: confirm.bill.name,
              })}
            </DialogTitle>
            <DialogDescription>
              {confirm.kind === 'close'
                ? tr('bills.closeBody', {
                    outstanding: formatBdt(confirm.bill.outstanding, locale),
                  })
                : tr('bills.deleteBody')}
            </DialogDescription>
            <FieldError>
              {run.isError
                ? tr(
                    code === 'bill_has_history'
                      ? 'bills.deleteHistory'
                      : code === 'bill_paid' || code === 'bill_closed'
                        ? 'bills.stale'
                        : run.error instanceof ApiRequestError && run.error.status === 0
                          ? 'common.offline'
                          : 'common.error',
                  )
                : null}
            </FieldError>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">{tr('common.cancel')}</Button>
              </DialogClose>
              <Button
                variant={confirm.kind === 'delete' ? 'destructive' : 'primary'}
                disabled={run.isPending}
                onClick={() => run.mutate(confirm)}
              >
                {tr(confirm.kind === 'close' ? 'bills.close' : 'bills.delete')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
