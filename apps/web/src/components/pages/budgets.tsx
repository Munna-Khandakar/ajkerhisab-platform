'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Info, PieChart, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Budget, CopyBudgetsResult } from '@ajkerhisab/contracts';
import { formatMonth } from '@ajkerhisab/i18n';
import {
  Button,
  Card,
  CardDescription,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { keys, useBudgets } from '@/lib/queries';
import { todayDhaka, useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { BudgetDialog } from '../budgets/budget-dialog';
import { BudgetProgress, useBudgetLabel } from '../budgets/shared';
import { useLocale, useT } from '../i18n-provider';
import { MonthNav, shiftMonth } from '../month-nav';
import { ErrorState, LoadingCards, PageHeader } from '../states';

/** Budgets (FR-BUD-*): one month at a time; past months are view-only. */
export function BudgetsPage() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const canWrite = useCanWriteFinance();
  const label = useBudgetLabel();
  const thisMonth = todayDhaka().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const budgets = useBudgets(workspace.id, month);
  const [dialog, setDialog] = useState<{ budget?: Budget } | null>(null);
  const [removing, setRemoving] = useState<Budget | null>(null);
  const previous = shiftMonth(month, -1);

  const copy = useMutation({
    mutationFn: () =>
      api<CopyBudgetsResult>(`/workspaces/${workspace.id}/budgets/copy`, {
        method: 'POST',
        json: { month },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.budgets(workspace.id, month) }),
  });

  const data = budgets.data?.month === month ? budgets.data : undefined;
  const canChange = canWrite && (data?.editable ?? false);
  const taken = new Set((data?.budgets ?? []).map((b) => b.categoryId ?? 'overall'));
  const changeMonth = (m: string | null) => {
    setMonth(m ?? thisMonth);
    copy.reset();
  };

  const copyButton =
    canChange && data && data.previousMonthCount > 0 ? (
      <Button variant="secondary" size="sm" disabled={copy.isPending} onClick={() => copy.mutate()}>
        <Copy />
        {tr('budgets.copy', {
          month: formatMonth(previous, locale),
          count: data.previousMonthCount,
        })}
      </Button>
    ) : null;

  return (
    <>
      <PageHeader
        title={tr('budgets.title')}
        subtitle={tr('budgets.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2" role="group">
            <MonthNav month={month} max={shiftMonth(thisMonth, 12)} onChange={changeMonth} />
            {canChange ? (
              <Button variant="primary" onClick={() => setDialog({})}>
                <Plus />
                {tr('budgets.set')}
              </Button>
            ) : null}
          </div>
        }
      />

      <Card role="region" className="grid gap-4" aria-labelledby="budgets-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle id="budgets-title">
              {tr('budgets.listTitle')} · {formatMonth(month, locale)}
            </CardTitle>
            <CardDescription>{tr('budgets.listSubtitle')}</CardDescription>
          </div>
          {data?.budgets.length ? copyButton : null}
        </div>

        {copy.isSuccess ? (
          <p role="status" className="text-sm font-semibold text-success">
            {copy.data.copied > 0
              ? tr('budgets.copied', {
                  copied: copy.data.copied,
                  month: formatMonth(previous, locale),
                })
              : tr('budgets.copiedNone', { month: formatMonth(previous, locale) })}
          </p>
        ) : null}
        <FieldError>{copy.isError ? errorText(copy.error, tr) : null}</FieldError>

        {budgets.isError ? (
          <ErrorState error={budgets.error} onRetry={() => void budgets.refetch()} />
        ) : !data ? (
          // Includes switching months: the previous month's figures are never shown as this one's.
          <LoadingCards count={2} />
        ) : data.budgets.length === 0 ? (
          <div className="grid justify-items-start gap-3 py-2">
            <PieChart aria-hidden className="size-8 text-subtle" />
            <div className="grid gap-1">
              <p className="font-semibold">{tr('budgets.empty')}</p>
              {canChange ? (
                <p className="text-sm text-muted-foreground">{tr('budgets.emptyHint')}</p>
              ) : null}
            </div>
            {canChange ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => setDialog({})}>
                  <Plus />
                  {tr('budgets.set')}
                </Button>
                {copyButton}
              </div>
            ) : null}
          </div>
        ) : (
          <ul className="grid gap-5">
            {data.budgets.map((b) => (
              <li key={b.id} className="grid gap-2">
                <BudgetProgress budget={b} label={label(b.categoryId)} />
                {canChange ? (
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`${tr('budgets.edit')}: ${label(b.categoryId)}`}
                      onClick={() => setDialog({ budget: b })}
                    >
                      {tr('budgets.edit')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${tr('budgets.remove')}: ${label(b.categoryId)}`}
                      onClick={() => setRemoving(b)}
                    >
                      {tr('budgets.remove')}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {data && !data.editable ? (
          <p className="text-xs text-muted-foreground">{tr('budgets.pastNote')}</p>
        ) : null}
      </Card>

      <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        {tr('budgets.note')}
      </p>

      <BudgetDialog
        open={dialog !== null}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        month={month}
        budget={dialog?.budget}
        taken={taken}
      />
      <RemoveBudgetDialog
        budget={removing}
        label={removing ? label(removing.categoryId) : ''}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}

function RemoveBudgetDialog({
  budget,
  label,
  onClose,
}: {
  budget: Budget | null;
  label: string;
  onClose: () => void;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`/workspaces/${workspace.id}/budgets/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.allBudgets(workspace.id) });
      onClose();
    },
  });
  return (
    <Dialog
      open={budget !== null}
      onOpenChange={(open) => {
        if (!open) {
          remove.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        {budget ? (
          <div className="grid gap-4">
            <DialogTitle>{tr('budgets.removeTitle', { name: label })}</DialogTitle>
            <DialogDescription>{tr('budgets.removeBody')}</DialogDescription>
            <FieldError>{remove.isError ? errorText(remove.error, tr) : null}</FieldError>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">{tr('common.cancel')}</Button>
              </DialogClose>
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate(budget.id)}
              >
                <Trash2 />
                {tr('budgets.remove')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function errorText(error: Error, tr: ReturnType<typeof useT>) {
  return tr(
    error instanceof ApiRequestError && error.status === 0 ? 'common.offline' : 'common.error',
  );
}
