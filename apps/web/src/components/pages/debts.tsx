'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { HandCoins, Info, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Debt, DebtDirection } from '@ajkerhisab/contracts';
import { formatInteger, type MessageKey } from '@ajkerhisab/i18n';
import {
  Badge,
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
import { keys, newIdempotencyKey, useDebts } from '@/lib/queries';
import { Money, useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { DebtDialog } from '../debts/debt-dialog';
import { DebtHistoryDialog } from '../debts/history-dialog';
import { RepayDialog } from '../debts/repay-dialog';
import { DebtStatusBadge } from '../debts/shared';
import { useLocale, useT } from '../i18n-provider';
import { KpiGrid } from '../kpis';
import { ErrorState, LoadingCards, PageHeader } from '../states';

/**
 * Money borrowed and lent (FR-DEBT-*): the overview (both), or one direction. Repayments and
 * collections, with optional interest; history with reversal; cancel a debt recorded by mistake.
 */
export function DebtsPage({ direction }: { direction?: DebtDirection }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const [includeClosed, setIncludeClosed] = useState(false);
  const debts = useDebts(workspace.id, direction ?? 'all', includeClosed);
  const [editing, setEditing] = useState<{ debt?: Debt } | null>(null);
  const [repaying, setRepaying] = useState<Debt | null>(null);
  const [viewing, setViewing] = useState<Debt | null>(null);
  const [cancelling, setCancelling] = useState<Debt | null>(null);
  const summary = debts.data?.summary;
  const rows = debts.data?.debts ?? [];
  const title: MessageKey = direction ? `debt.title.${direction}` : 'debt.title';
  const create: MessageKey = direction ? `debt.create.${direction}` : 'debt.create';
  const openCount = summary
    ? direction === 'borrowed'
      ? summary.borrowedCount
      : direction === 'lent'
        ? summary.lentCount
        : summary.borrowedCount + summary.lentCount
    : 0;

  const createButton = (size?: 'sm') => (
    <Button variant="primary" size={size} onClick={() => setEditing({})}>
      <Plus />
      {tr(create)}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={tr(title)}
        subtitle={tr('debt.subtitle')}
        actions={canWrite ? createButton() : null}
      />

      {debts.isError ? (
        <ErrorState error={debts.error} onRetry={() => void debts.refetch()} />
      ) : !summary ? (
        <LoadingCards count={2} />
      ) : (
        <div className="grid min-w-0 gap-4">
          <KpiGrid
            className="xl:grid-cols-3"
            items={[
              ...(direction !== 'lent'
                ? [
                    {
                      label: tr('debt.kpi.borrowed'),
                      value: <Money minor={summary.borrowed} />,
                      hint: tr('debt.kpi.borrowedHint', { count: summary.borrowedCount }),
                    },
                  ]
                : []),
              ...(direction !== 'borrowed'
                ? [
                    {
                      label: tr('debt.kpi.lent'),
                      value: <Money minor={summary.lent} />,
                      hint: tr('debt.kpi.lentHint', { count: summary.lentCount }),
                    },
                  ]
                : []),
              {
                label: tr('debt.kpi.overdue'),
                value: formatInteger(summary.overdueCount, locale),
                hint: tr('debt.kpi.overdueHint'),
              },
            ]}
          />

          <Card role="region" className="grid min-w-0 gap-3" aria-labelledby="debt-list">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle id="debt-list">{tr('debt.listTitle')}</CardTitle>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={includeClosed}
                  onChange={(e) => setIncludeClosed(e.target.checked)}
                />
                {tr('debt.showClosed')}
              </label>
            </div>
            {rows.length === 0 ? (
              <div className="grid justify-items-start gap-3 py-2">
                <HandCoins aria-hidden className="size-8 text-subtle" />
                <div className="grid gap-1">
                  <p className="font-semibold">{tr('debt.empty')}</p>
                  {openCount === 0 ? (
                    <p className="text-sm text-muted-foreground">{tr('debt.emptyHint')}</p>
                  ) : null}
                </div>
                {canWrite ? createButton('sm') : null}
              </div>
            ) : (
              <div className="relative min-w-0 overflow-x-auto">
                <table className="w-full min-w-[780px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('debt.col.name')}
                      </th>
                      {direction ? null : (
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          {tr('debt.col.type')}
                        </th>
                      )}
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">
                        {tr('debt.col.original')}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">
                        {tr('debt.col.outstanding')}
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('debt.col.due')}
                      </th>
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {tr('debt.col.status')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        <span className="sr-only">{tr('debt.col.actions')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((d) => (
                      <DebtRow
                        key={d.id}
                        debt={d}
                        showType={!direction}
                        canWrite={canWrite}
                        onRepay={() => setRepaying(d)}
                        onHistory={() => setViewing(d)}
                        onEdit={() => setEditing({ debt: d })}
                        onCancel={() => setCancelling(d)}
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
        {tr('debt.note')}
      </p>

      <DebtDialog
        open={editing !== null}
        onOpenChange={(open) => (open ? null : setEditing(null))}
        debt={editing?.debt}
        direction={direction}
      />
      <RepayDialog debt={repaying} onClose={() => setRepaying(null)} />
      <DebtHistoryDialog debt={viewing} onClose={() => setViewing(null)} />
      <CancelDialog debt={cancelling} onClose={() => setCancelling(null)} />
    </>
  );
}

function DebtRow({
  debt: d,
  showType,
  canWrite,
  onRepay,
  onHistory,
  onEdit,
  onCancel,
}: {
  debt: Debt;
  showType: boolean;
  canWrite: boolean;
  onRepay: () => void;
  onHistory: () => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const open = d.status === 'open' || d.status === 'overdue';
  const named = (key: MessageKey) => `${tr(key)}: ${d.name}`;
  const repay: MessageKey = `debt.repay.${d.direction}`;

  return (
    <tr className="border-b border-line/60 align-top" aria-label={d.name}>
      <td className="py-2.5 pr-3">
        <span className="font-semibold">{d.name}</span>
        <span className="block text-xs text-muted-foreground">{d.counterparty}</span>
      </td>
      {showType ? (
        <td className="py-2.5 pr-3">
          <Badge>{tr(`debt.direction.${d.direction}`)}</Badge>
        </td>
      ) : null}
      <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums">
        {formatBdt(d.principal, locale)}
        {BigInt(d.repaid) > 0n ? (
          <span className="block text-xs text-muted-foreground">
            {tr('debt.repaidOf', { repaid: formatBdt(d.repaid, locale) })}
          </span>
        ) : null}
      </td>
      <td
        className={cn(
          'py-2.5 pr-3 text-right font-semibold whitespace-nowrap tabular-nums',
          d.status === 'overdue' && 'text-danger',
        )}
      >
        {formatBdt(d.outstanding, locale)}
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap">
        {d.dueDate ? formatDay(d.dueDate) : tr('debt.noDue')}
      </td>
      <td className="py-2.5 pr-3">
        <DebtStatusBadge status={d.status} />
      </td>
      <td className="py-2.5">
        <div className="flex flex-wrap justify-end gap-1">
          {canWrite && open ? (
            <Button variant="primary" size="sm" aria-label={named(repay)} onClick={onRepay}>
              {tr(repay)}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" aria-label={named('debt.history')} onClick={onHistory}>
            {tr('debt.history')}
          </Button>
          {canWrite && d.status !== 'cancelled' ? (
            <>
              <Button variant="ghost" size="sm" aria-label={named('debt.edit')} onClick={onEdit}>
                {tr('debt.edit')}
              </Button>
              {BigInt(d.repaid) === 0n && BigInt(d.interest) === 0n ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={named('debt.cancel')}
                  onClick={onCancel}
                >
                  {tr('debt.cancel')}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

/** Cancel a debt recorded by mistake: its opening entry is reversed. */
function CancelDialog({ debt, onClose }: { debt: Debt | null; onClose: () => void }) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const key = useRef<{ id: string; key: string } | null>(null);
  const run = useMutation({
    mutationFn: (d: Debt) => {
      if (key.current?.id !== d.id) key.current = { id: d.id, key: newIdempotencyKey() };
      return api<Debt>(`/workspaces/${workspace.id}/debts/${d.id}/cancel`, {
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': key.current.key },
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onClose();
    },
    onError: async (error) => {
      if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500) {
        await qc.invalidateQueries({ queryKey: keys.debts(workspace.id) });
      }
    },
  });
  const code = run.error instanceof ApiRequestError ? run.error.code : undefined;
  return (
    <Dialog
      open={debt !== null}
      onOpenChange={(open) => {
        if (!open) {
          run.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        {debt ? (
          <div className="grid gap-4">
            <DialogTitle>{tr('debt.cancelTitle', { name: debt.name })}</DialogTitle>
            <DialogDescription>{tr('debt.cancelBody')}</DialogDescription>
            <FieldError>
              {run.isError
                ? tr(
                    code === 'debt_has_repayments'
                      ? 'debt.cancelHasRepayments'
                      : code === 'debt_cancelled'
                        ? 'debt.stale'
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
                variant="destructive"
                disabled={run.isPending}
                onClick={() => run.mutate(debt)}
              >
                {tr('debt.cancelConfirm')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
