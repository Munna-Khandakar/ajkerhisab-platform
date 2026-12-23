'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import type { Budget } from '@ajkerhisab/contracts';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Select,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { amountInputValue, parseTransactionAmount } from '@/lib/money';
import { keys, useCategories } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { shiftMonth } from '../month-nav';
import { categoryOptions } from '../transactions/lookups';

const OVERALL = 'overall';

/**
 * Set a budget (overall or one expense category, for a month) or change an existing one's
 * limit. Budgets move no money, so this sends no Idempotency-Key: a repeated create is a 409
 * `duplicate_budget`, shown on the category field.
 */
export function BudgetDialog({
  open,
  onOpenChange,
  month,
  budget,
  taken,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The month shown on the page: the default for a new budget. */
  month: string;
  /** Present when editing. */
  budget?: Budget;
  /** Categories (and `overall`) already budgeted in `month`. */
  taken: ReadonlySet<string>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {open ? (
          <BudgetForm
            month={month}
            budget={budget}
            taken={taken}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function BudgetForm({
  month,
  budget,
  taken,
  onDone,
}: {
  month: string;
  budget?: Budget;
  taken: ReadonlySet<string>;
  onDone: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const categories = useCategories(workspace.id);
  const thisMonth = todayDhaka().slice(0, 7);
  const latestMonth = shiftMonth(thisMonth, 12);
  const editing = Boolean(budget);
  const options = categoryOptions(categories.data ?? [], 'expense', budget?.categoryId);
  const firstFree = [OVERALL, ...options.map((o) => o.category.id)].find((id) => !taken.has(id));

  const [category, setCategory] = useState(
    budget ? (budget.categoryId ?? OVERALL) : (firstFree ?? OVERALL),
  );
  const [limit, setLimit] = useState(budget ? amountInputValue(budget.limit, locale) : '');
  const [formMonth, setFormMonth] = useState(budget?.month ?? month);
  const [errors, setErrors] = useState<{ category?: string; limit?: string; month?: string }>({});

  const isTaken = (id: string) => !editing && formMonth === month && taken.has(id);

  const save = useMutation({
    mutationFn: (minor: string) =>
      budget
        ? api<Budget>(`/workspaces/${workspace.id}/budgets/${budget.id}`, {
            method: 'PATCH',
            json: { limit: minor },
          })
        : api<Budget>(`/workspaces/${workspace.id}/budgets`, {
            method: 'POST',
            json: {
              month: formMonth,
              categoryId: category === OVERALL ? null : category,
              limit: minor,
            },
          }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.allBudgets(workspace.id) });
      onDone();
    },
    onError: (error) => {
      if (!(error instanceof ApiRequestError)) return;
      if (error.code === 'duplicate_budget') setErrors({ category: tr('budgets.form.duplicate') });
      if (error.code === 'month_in_past') setErrors({ month: tr('budgets.form.monthInPast') });
      if (error.code === 'month_too_far') setErrors({ month: tr('budgets.form.monthTooFar') });
    },
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    const minor = parseTransactionAmount(limit);
    if (minor === null) next.limit = tr('budgets.form.invalidLimit');
    if (!editing) {
      if (!formMonth || formMonth < thisMonth) next.month = tr('budgets.form.monthInPast');
      else if (formMonth > latestMonth) next.month = tr('budgets.form.monthTooFar');
      if (isTaken(category)) next.category = tr('budgets.form.duplicate');
    }
    setErrors(next);
    if (minor === null || Object.keys(next).length) return;
    save.mutate(minor);
  };

  const handled =
    save.error instanceof ApiRequestError &&
    ['duplicate_budget', 'month_in_past', 'month_too_far'].includes(save.error.code ?? '');
  const serverError =
    save.error && !handled
      ? tr(
          save.error instanceof ApiRequestError && save.error.status === 0
            ? 'common.offline'
            : 'common.error',
        )
      : null;

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>
          {tr(editing ? 'budgets.form.editTitle' : 'budgets.form.createTitle')}
        </DialogTitle>
        <DialogDescription>{tr('budgets.form.subtitle')}</DialogDescription>
      </div>

      <Label>
        {tr('budgets.form.category')}
        <Select
          disabled={editing}
          value={category}
          aria-invalid={Boolean(errors.category)}
          onChange={(e) => {
            setCategory(e.target.value);
            setErrors({});
          }}
        >
          <option value={OVERALL} disabled={isTaken(OVERALL)}>
            {tr('budgets.overall')}
          </option>
          {options.map(({ category: c, sub }) => (
            <option key={c.id} value={c.id} disabled={isTaken(c.id)}>
              {sub ? '\u00a0\u00a0↳ ' : ''}
              {c.name}
            </option>
          ))}
        </Select>
        <FieldError>{errors.category}</FieldError>
      </Label>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('budgets.form.limit')}
          <Input
            autoFocus
            inputMode="decimal"
            placeholder={tr('common.amountPlaceholder')}
            autoComplete="off"
            value={limit}
            aria-invalid={Boolean(errors.limit)}
            onChange={(e) => {
              setLimit(e.target.value);
              setErrors({});
            }}
          />
          <FieldError>{errors.limit}</FieldError>
        </Label>
        <Label>
          {tr('budgets.form.month')}
          <Input
            type="month"
            disabled={editing}
            min={thisMonth}
            max={latestMonth}
            value={formMonth}
            aria-invalid={Boolean(errors.month)}
            onChange={(e) => {
              setFormMonth(e.target.value);
              setErrors({});
            }}
          />
          <FieldError>{errors.month}</FieldError>
        </Label>
      </div>
      {editing ? <p className="text-xs text-muted-foreground">{tr('budgets.form.fixed')}</p> : null}

      <FieldError>{serverError}</FieldError>

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : 'budgets.form.save')}
        </Button>
      </div>
    </form>
  );
}
