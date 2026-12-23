'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import type {
  CreateRecurring,
  RecurringFrequency,
  RecurringKind,
  RecurringTemplate,
  UpdateRecurring,
} from '@ajkerhisab/contracts';
import { recurringFrequencies } from '@ajkerhisab/contracts';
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

type Field = 'name' | 'amount' | 'accountId' | 'categoryId' | 'date';
type Errors = Partial<Record<Field, string>>;

const SERVER_ERRORS: Record<string, { field: Field; message: MessageKey }> = {
  date_too_early: { field: 'date', message: 'recurring.form.dateRange' },
  date_too_far: { field: 'date', message: 'recurring.form.dateRange' },
  next_date_before_last: { field: 'date', message: 'recurring.form.nextBeforeLast' },
};

/** Create a recurring income or expense template, or edit one (its type stays). */
export function TemplateDialog({
  open,
  onOpenChange,
  template,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template?: RecurringTemplate;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {open ? <TemplateForm template={template} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function TemplateForm({ template, onDone }: { template?: RecurringTemplate; onDone: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const lookups = useLookups();
  const editing = Boolean(template);

  const [name, setName] = useState(template?.name ?? '');
  const [kind, setKind] = useState<RecurringKind>(template?.kind ?? 'expense');
  const [amount, setAmount] = useState(template ? amountInputValue(template.amount, locale) : '');
  const [accountId, setAccountId] = useState(template?.accountId ?? '');
  const [categoryId, setCategoryId] = useState(template?.categoryId ?? '');
  const [payeeId, setPayeeId] = useState(template?.payeeId ?? '');
  const [frequency, setFrequency] = useState<RecurringFrequency>(template?.frequency ?? 'monthly');
  const [every, setEvery] = useState(String(template?.interval ?? 1));
  const [date, setDate] = useState(template?.nextDate ?? todayDhaka());
  const [errors, setErrors] = useState<Errors>({});

  const accounts = lookups.accounts.filter((a) => !a.archived || a.id === template?.accountId);
  const categories = categoryOptions(lookups.categories, kind, template?.categoryId);
  const payees = lookups.payees.filter(
    (p) =>
      (!p.archived || p.id === template?.payeeId) &&
      (p.kind === 'both' ||
        p.kind === (kind === 'income' ? 'payer' : 'payee') ||
        p.id === template?.payeeId),
  );

  const save = useMutation({
    mutationFn: (body: CreateRecurring | UpdateRecurring) =>
      template
        ? api<RecurringTemplate>(`/workspaces/${workspace.id}/recurring/${template.id}`, {
            method: 'PATCH',
            json: body,
          })
        : api<RecurringTemplate>(`/workspaces/${workspace.id}/recurring`, {
            method: 'POST',
            json: body,
          }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.recurring(workspace.id) });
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
    if (!name.trim()) next.name = tr('recurring.form.nameRequired');
    if (minor === null) next.amount = tr('recurring.form.invalidAmount');
    if (!accountId) next.accountId = tr('recurring.form.required');
    if (!categoryId) next.categoryId = tr('recurring.form.required');
    if (!date) next.date = tr('recurring.form.dateRange');
    setErrors(next);
    if (minor === null || Object.keys(next).length) return;
    const common = {
      name: name.trim(),
      amount: minor,
      accountId,
      categoryId,
      payeeId: payeeId || null,
      frequency,
      interval: Number(every),
    };
    save.mutate(
      template
        ? { ...common, ...(date !== template.nextDate ? { nextDate: date } : {}) }
        : { ...common, kind, startDate: date },
    );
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
        <DialogTitle>
          {tr(editing ? 'recurring.form.editTitle' : 'recurring.form.createTitle')}
        </DialogTitle>
        <DialogDescription>{tr('recurring.form.subtitle')}</DialogDescription>
      </div>

      <Label>
        {tr('recurring.form.name')}
        <Input
          autoFocus
          maxLength={200}
          autoComplete="off"
          placeholder={tr('recurring.form.namePlaceholder')}
          value={name}
          aria-invalid={Boolean(errors.name)}
          onChange={(e) => edit(() => setName(e.target.value))}
        />
        <FieldError>{errors.name}</FieldError>
      </Label>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('recurring.form.kind')}
          <Select
            disabled={editing}
            value={kind}
            onChange={(e) =>
              edit(() => {
                setKind(e.target.value as RecurringKind);
                setCategoryId('');
                setPayeeId('');
              })
            }
          >
            <option value="expense">{tr('recurring.kind.expense')}</option>
            <option value="income">{tr('recurring.kind.income')}</option>
          </Select>
        </Label>
        <Label>
          {tr('recurring.form.amount')}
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
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('recurring.form.account')}
          <Select
            value={accountId}
            aria-invalid={Boolean(errors.accountId)}
            onChange={(e) => edit(() => setAccountId(e.target.value))}
          >
            <option value="" disabled>
              —
            </option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <FieldError>{errors.accountId}</FieldError>
        </Label>
        <Label>
          {tr('recurring.form.category')}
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
      </div>

      <Label>
        {tr('recurring.form.payee')}
        <Select value={payeeId} onChange={(e) => edit(() => setPayeeId(e.target.value))}>
          <option value="">{tr('recurring.form.noPayee')}</option>
          {payees.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Label>

      <div className="grid gap-4 sm:grid-cols-3">
        <Label>
          {tr('recurring.form.frequency')}
          <Select
            value={frequency}
            onChange={(e) => edit(() => setFrequency(e.target.value as RecurringFrequency))}
          >
            {recurringFrequencies.map((f) => (
              <option key={f} value={f}>
                {tr(`recurring.frequency.${f}` as MessageKey)}
              </option>
            ))}
          </Select>
        </Label>
        <Label>
          {tr('recurring.form.interval')}
          <Select value={every} onChange={(e) => edit(() => setEvery(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </Label>
        <Label>
          {tr(editing ? 'recurring.form.nextDate' : 'recurring.form.startDate')}
          <Input
            type="date"
            value={date}
            aria-invalid={Boolean(errors.date)}
            onChange={(e) => edit(() => setDate(e.target.value))}
          />
          <FieldError>{errors.date}</FieldError>
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">{tr('recurring.form.anchorHint')}</p>

      <FieldError>{serverError}</FieldError>

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : 'recurring.form.save')}
        </Button>
      </div>
    </form>
  );
}
