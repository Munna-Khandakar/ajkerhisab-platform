'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import type { Bill, BillFrequency, CreateBill, UpdateBill } from '@ajkerhisab/contracts';
import { billFrequencies } from '@ajkerhisab/contracts';
import type { MessageKey } from '@ajkerhisab/i18n';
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
import { keys } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { categoryOptions, useLookups } from '../transactions/lookups';

type Field = 'name' | 'amount' | 'categoryId' | 'dueDate';
type Errors = Partial<Record<Field, string>>;

const SERVER_ERRORS: Record<string, { field: Field; message: MessageKey }> = {
  date_too_early: { field: 'dueDate', message: 'bills.form.dateRange' },
  date_too_far: { field: 'dueDate', message: 'bills.form.dateRange' },
  amount_below_paid: { field: 'amount', message: 'bills.form.belowPaid' },
  next_bill_exists: { field: 'dueDate', message: 'bills.form.nextExists' },
};

/** Create a bill, or edit an open one. A bill posts nothing until a payment is recorded. */
export function BillDialog({
  open,
  onOpenChange,
  bill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bill?: Bill;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {open ? <BillForm bill={bill} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function BillForm({ bill, onDone }: { bill?: Bill; onDone: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const lookups = useLookups();

  const [name, setName] = useState(bill?.name ?? '');
  const [amount, setAmount] = useState(bill ? amountInputValue(bill.amount, locale) : '');
  const [dueDate, setDueDate] = useState(bill?.dueDate ?? todayDhaka());
  const [categoryId, setCategoryId] = useState(bill?.categoryId ?? '');
  const [payeeId, setPayeeId] = useState(bill?.payeeId ?? '');
  const [frequency, setFrequency] = useState<BillFrequency>(bill?.frequency ?? 'monthly');
  const [errors, setErrors] = useState<Errors>({});

  const categories = categoryOptions(lookups.categories, 'expense', bill?.categoryId);
  const payees = lookups.payees.filter(
    (p) => (!p.archived && p.kind !== 'payer') || p.id === bill?.payeeId,
  );

  const save = useMutation({
    mutationFn: (body: CreateBill | UpdateBill) =>
      bill
        ? api<Bill>(`/workspaces/${workspace.id}/bills/${bill.id}`, { method: 'PATCH', json: body })
        : api<Bill>(`/workspaces/${workspace.id}/bills`, { method: 'POST', json: body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.bills(workspace.id) });
      onDone();
    },
    onError: (error) => {
      const known = error instanceof ApiRequestError ? SERVER_ERRORS[error.code ?? ''] : undefined;
      if (known) setErrors({ [known.field]: tr(known.message) });
    },
  });

  const edit = (apply: () => void) => {
    apply();
    setErrors({});
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    const minor = parseTransactionAmount(amount);
    if (!name.trim()) next.name = tr('bills.form.nameRequired');
    if (minor === null) next.amount = tr('bills.form.invalidAmount');
    if (!categoryId) next.categoryId = tr('bills.form.required');
    if (!dueDate) next.dueDate = tr('bills.form.dateRange');
    setErrors(next);
    if (minor === null || Object.keys(next).length) return;
    save.mutate({
      name: name.trim(),
      amount: minor,
      dueDate,
      categoryId,
      payeeId: payeeId || null,
      frequency,
    });
  };

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError =
    save.error && !(code && SERVER_ERRORS[code])
      ? tr(
          save.error instanceof ApiRequestError && save.error.status === 0
            ? 'common.offline'
            : 'common.error',
        )
      : null;

  if (lookups.isError) {
    return <ErrorState error={lookups.error} onRetry={() => void lookups.refetch()} />;
  }
  if (lookups.isPending) return <LoadingCards count={1} />;

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>{tr(bill ? 'bills.form.editTitle' : 'bills.form.createTitle')}</DialogTitle>
        <DialogDescription>{tr('bills.form.subtitle')}</DialogDescription>
      </div>

      <Label>
        {tr('bills.form.name')}
        <Input
          autoFocus
          maxLength={200}
          autoComplete="off"
          placeholder={tr('bills.form.namePlaceholder')}
          value={name}
          aria-invalid={Boolean(errors.name)}
          onChange={(e) => edit(() => setName(e.target.value))}
        />
        <FieldError>{errors.name}</FieldError>
      </Label>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('bills.form.amount')}
          <Input
            inputMode="decimal"
            placeholder={tr('common.amountPlaceholder')}
            autoComplete="off"
            value={amount}
            aria-invalid={Boolean(errors.amount)}
            onChange={(e) => edit(() => setAmount(e.target.value))}
          />
          <FieldError>{errors.amount}</FieldError>
        </Label>
        <Label>
          {tr('bills.form.dueDate')}
          <Input
            type="date"
            value={dueDate}
            aria-invalid={Boolean(errors.dueDate)}
            onChange={(e) => edit(() => setDueDate(e.target.value))}
          />
          <FieldError>{errors.dueDate}</FieldError>
        </Label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('bills.form.category')}
          <Select
            value={categoryId}
            aria-invalid={Boolean(errors.categoryId)}
            onChange={(e) => edit(() => setCategoryId(e.target.value))}
          >
            <option value="" disabled>
              —
            </option>
            {categories.map(({ category: c, sub }) => (
              <option key={c.id} value={c.id}>
                {sub ? '\u00a0\u00a0↳ ' : ''}
                {c.name}
              </option>
            ))}
          </Select>
          <FieldError>{errors.categoryId}</FieldError>
        </Label>
        <Label>
          {tr('bills.form.frequency')}
          <Select
            value={frequency}
            onChange={(e) => edit(() => setFrequency(e.target.value as BillFrequency))}
          >
            {billFrequencies.map((f) => (
              <option key={f} value={f}>
                {tr(`bills.frequency.${f}`)}
              </option>
            ))}
          </Select>
        </Label>
      </div>

      <Label>
        {tr('bills.form.payee')}
        <Select value={payeeId} onChange={(e) => edit(() => setPayeeId(e.target.value))}>
          <option value="">{tr('bills.form.noPayee')}</option>
          {payees.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Label>
      <p className="text-xs text-muted-foreground">{tr('bills.form.repeatHint')}</p>

      <FieldError>{serverError}</FieldError>

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : 'bills.form.save')}
        </Button>
      </div>
    </form>
  );
}
