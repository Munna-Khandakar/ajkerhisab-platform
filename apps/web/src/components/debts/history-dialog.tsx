'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { Debt, DebtMovement } from '@ajkerhisab/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt } from '@/lib/money';
import { keys, newIdempotencyKey, useDebtMovements } from '@/lib/queries';
import { useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from '../transactions/lookups';

/** The opening and every repayment, newest first; a posted repayment can be reversed. */
export function DebtHistoryDialog({ debt, onClose }: { debt: Debt | null; onClose: () => void }) {
  const tr = useT();
  return (
    <Dialog open={debt !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {debt ? (
          <div className="grid gap-4">
            <div className="grid gap-1">
              <DialogTitle>{tr('debt.historyTitle')}</DialogTitle>
              <DialogDescription>
                {debt.name} · {debt.counterparty}
              </DialogDescription>
            </div>
            <History debt={debt} />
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

function History({ debt }: { debt: Debt }) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const lookups = useLookups();
  const qc = useQueryClient();
  const movements = useDebtMovements(workspace.id, debt.id);
  const [confirming, setConfirming] = useState<DebtMovement | null>(null);
  const keyFor = useRef(new Map<string, string>());
  const reverse = useMutation({
    mutationFn: (m: DebtMovement) => {
      // One key per entry: a retry after a dropped connection reverses once.
      const key = keyFor.current.get(m.id) ?? newIdempotencyKey();
      keyFor.current.set(m.id, key);
      return api<Debt>(`/workspaces/${workspace.id}/debts/${debt.id}/repayments/${m.id}/reverse`, {
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': key },
      });
    },
    onSuccess: async () => {
      setConfirming(null);
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
    },
  });
  const rows = movements.data?.movements ?? [];
  const canReverse = canWrite && debt.status !== 'cancelled';

  if (movements.isError) {
    return <ErrorState error={movements.error} onRetry={() => void movements.refetch()} />;
  }
  if (movements.isPending) return <LoadingCards count={1} />;

  return (
    <div className="grid gap-3">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-3 font-semibold">
                {tr('debt.history.date')}
              </th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                {tr('debt.history.what')}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                {tr('debt.history.principal')}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                {tr('debt.history.interest')}
              </th>
              <th scope="col" className="py-2 text-right font-semibold">
                <span className="sr-only">{tr('debt.col.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const reversed = m.status === 'reversed';
              return (
                <tr key={m.id} className="border-b border-line/60 align-top">
                  <td className="py-2.5 pr-3 whitespace-nowrap">{formatDay(m.date)}</td>
                  <td className="py-2.5 pr-3">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">
                        {tr(
                          m.kind === 'repayment'
                            ? `debt.history.repayment.${debt.direction}`
                            : debt.opening === 'existing'
                              ? 'debt.history.openingExisting'
                              : 'debt.history.opening',
                        )}
                      </span>
                      {reversed ? (
                        <Badge tone="warning">{tr('debt.history.reversed')}</Badge>
                      ) : null}
                    </span>
                    {m.accountId ? (
                      <span className="block text-xs text-muted-foreground">
                        {lookups.account.get(m.accountId)?.name ?? '—'}
                        {m.note ? ` · ${m.note}` : ''}
                      </span>
                    ) : null}
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right whitespace-nowrap tabular-nums ${reversed ? 'line-through' : ''}`}
                  >
                    {formatBdt(m.principal, locale)}
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right whitespace-nowrap tabular-nums ${reversed ? 'line-through' : ''}`}
                  >
                    {m.interest === '0' ? '—' : formatBdt(m.interest, locale)}
                  </td>
                  <td className="py-2.5 text-right">
                    {canReverse && m.kind === 'repayment' && !reversed ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={tr('debt.history.reverseLabel', { date: formatDay(m.date) })}
                        onClick={() => {
                          reverse.reset();
                          setConfirming(m);
                        }}
                      >
                        {tr('debt.history.reverse')}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {confirming ? (
        <div className="grid gap-3 rounded-md bg-muted/60 p-3 text-sm" role="alert">
          <p>{tr('debt.history.reverseConfirm')}</p>
          <FieldError>
            {reverse.isError
              ? tr(
                  reverse.error instanceof ApiRequestError && reverse.error.status === 0
                    ? 'common.offline'
                    : 'common.error',
                )
              : null}
          </FieldError>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>
              {tr('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={reverse.isPending}
              onClick={() => reverse.mutate(confirming)}
            >
              {tr('debt.history.reverseYes')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
