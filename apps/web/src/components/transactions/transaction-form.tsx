'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
  incomeExpenseKinds,
  isLiabilityType,
  isMovementKind,
  movementKinds,
  transactionKinds,
  type Account,
  type Category,
  type TransactionDetail,
  type TransactionKind,
  type UpdateTransaction,
} from '@ajkerhisab/contracts';
import {
  Button,
  cn,
  DialogClose,
  DialogDescription,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Select,
  Textarea,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { amountInputValue, formatBdt, parseTransactionAmount } from '@/lib/money';
import { keys, newIdempotencyKey } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import type { MessageKey } from '@ajkerhisab/i18n';
import { useLocale, useT } from '../i18n-provider';
import { TagPill } from '../organize/shared';
import { ErrorState, LoadingCards } from '../states';
import { useLookups, type Lookups } from './lookups';

interface FormValues {
  kind: TransactionKind;
  amount: string;
  date: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  description: string;
  payeeId: string;
  tagIds: string[];
  note: string;
}

const ARCHIVED_CODES = ['account_archived', 'category_archived', 'payee_archived', 'tag_archived'];
/** Server codes shown next to a field instead of at the bottom of the form. */
const FIELD_CODES: Record<string, { field: keyof FormValues; message: MessageKey }> = {
  future_date: { field: 'date', message: 'transactions.form.futureDate' },
  category_kind_mismatch: { field: 'categoryId', message: 'transactions.form.categoryRequired' },
  same_account: { field: 'toAccountId', message: 'transactions.form.sameAccount' },
  destination_not_asset: { field: 'toAccountId', message: 'transactions.form.toAccountRequired' },
  not_a_card: { field: 'toAccountId', message: 'transactions.form.cardRequired' },
  source_not_asset: { field: 'accountId', message: 'transactions.form.accountRequired' },
  exceeds_card_balance: { field: 'amount', message: 'transactions.form.exceedsOwed' },
};

/** Accounts money can move between: anything that isn't a liability. */
const isAssetAccount = (a: Account) => !isLiabilityType(a.type);

/** Main categories followed by their subcategories, for one kind. */
function categoryOptions(all: Category[], kind: TransactionKind, keep?: string | null) {
  const usable = all.filter((c) => c.kind === kind && (!c.archived || c.id === keep));
  const mains = usable.filter((c) => !c.parentId || !usable.some((p) => p.id === c.parentId));
  return mains.flatMap((m) => [
    { category: m, sub: false },
    ...usable.filter((c) => c.parentId === m.id).map((c) => ({ category: c, sub: true })),
  ]);
}

/**
 * Record or edit an income/expense. Every submission sends an Idempotency-Key: a retry of the
 * same submission (e.g. after a dropped connection) can never post twice.
 */
export function TransactionForm({
  transaction,
  defaultKind = 'expense',
  onDone,
}: {
  /** Present when editing. */
  transaction?: TransactionDetail;
  defaultKind?: TransactionKind;
  onDone: (saved: TransactionDetail) => void;
}) {
  const tr = useT();
  const lookups = useLookups();
  if (lookups.isPending) return <LoadingCards count={1} />;
  if (lookups.isError) {
    return <ErrorState error={lookups.error} onRetry={() => void lookups.refetch()} />;
  }
  if (!transaction && !lookups.accounts.some((a) => !a.archived)) {
    return (
      <div className="grid gap-4">
        <DialogTitle>{tr('transactions.form.createTitle')}</DialogTitle>
        <DialogDescription>{tr('transactions.form.needAccount')}</DialogDescription>
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost">{tr('common.cancel')}</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button asChild variant="primary">
              <Link href="/accounts">{tr('transactions.form.addAccount')}</Link>
            </Button>
          </DialogClose>
        </div>
      </div>
    );
  }
  return (
    <Form transaction={transaction} defaultKind={defaultKind} lookups={lookups} onDone={onDone} />
  );
}

function Form({
  transaction,
  defaultKind,
  lookups,
  onDone,
}: {
  transaction?: TransactionDetail;
  defaultKind: TransactionKind;
  lookups: Lookups;
  onDone: (saved: TransactionDetail) => void;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const today = todayDhaka();
  const lastAttempt = useRef<{ body: string; key: string } | null>(null);
  const activeAccounts = lookups.accounts.filter((a) => !a.archived);

  const form = useForm<FormValues>({
    defaultValues: transaction
      ? {
          kind: transaction.kind,
          amount: amountInputValue(transaction.amount),
          date: transaction.date,
          accountId: transaction.accountId,
          toAccountId: transaction.toAccountId ?? '',
          categoryId: transaction.categoryId ?? '',
          description: transaction.description,
          payeeId: transaction.payeeId ?? '',
          tagIds: transaction.tagIds,
          note: transaction.note ?? '',
        }
      : {
          kind: defaultKind,
          amount: '',
          date: today,
          accountId: activeAccounts.length === 1 ? activeAccounts[0]!.id : '',
          toAccountId: '',
          categoryId: '',
          description: '',
          payeeId: '',
          tagIds: [],
          note: '',
        },
  });
  const locale = useLocale();
  const [kind, tagIds, fromId, toId] = useWatch({
    control: form.control,
    name: ['kind', 'tagIds', 'accountId', 'toAccountId'],
  });
  const movement = isMovementKind(kind);
  const errors = form.formState.errors;

  const save = useMutation({
    mutationFn: async (v: FormValues) => {
      const isMovement = isMovementKind(v.kind);
      const values = {
        kind: v.kind,
        amount: parseTransactionAmount(v.amount)!,
        date: v.date,
        accountId: v.accountId,
        toAccountId: v.toAccountId,
        categoryId: v.categoryId,
        description: v.description.trim(),
        payeeId: v.payeeId || null,
        tagIds: v.tagIds,
        note: v.note.trim(),
      };
      let path = `/workspaces/${workspace.id}/transactions`;
      let method: 'POST' | 'PATCH' = 'POST';
      // Transfers and card payments carry a destination; income and expense a category, payee.
      const { toAccountId, categoryId, payeeId, ...shared } = values;
      let body: Record<string, unknown> = {
        ...shared,
        ...(isMovement ? { toAccountId } : { categoryId, payeeId }),
        note: values.note || undefined,
      };
      if (transaction) {
        // Send only what changed, so a description fix never becomes a correction.
        const changed: UpdateTransaction = {};
        if (values.kind !== transaction.kind) changed.kind = values.kind;
        if (values.amount !== transaction.amount) changed.amount = values.amount;
        if (values.date !== transaction.date) changed.date = values.date;
        if (values.accountId !== transaction.accountId) changed.accountId = values.accountId;
        if (isMovement && toAccountId !== transaction.toAccountId)
          changed.toAccountId = toAccountId;
        if (!isMovement && categoryId !== transaction.categoryId) changed.categoryId = categoryId;
        if (values.description !== transaction.description)
          changed.description = values.description;
        if (!isMovement && payeeId !== transaction.payeeId) changed.payeeId = payeeId;
        if ([...values.tagIds].sort().join() !== [...transaction.tagIds].sort().join()) {
          changed.tagIds = values.tagIds;
        }
        if ((values.note || null) !== transaction.note) changed.note = values.note || null;
        if (Object.keys(changed).length === 0) return transaction;
        path = `${path}/${transaction.id}`;
        method = 'PATCH';
        body = changed;
      }
      // Same submission → same key (safe retry); a changed form is a new request, new key.
      const serialized = JSON.stringify([path, body]);
      if (lastAttempt.current?.body !== serialized) {
        lastAttempt.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<TransactionDetail>(path, {
        method,
        json: body,
        headers: { 'Idempotency-Key': lastAttempt.current.key },
      });
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onDone(saved);
    },
    onError: (error) => {
      if (!(error instanceof ApiRequestError) || !error.code) return;
      const target = FIELD_CODES[error.code];
      if (target) form.setError(target.field, { message: tr(target.message) });
    },
  });

  const onSubmit = form.handleSubmit((v) => {
    if (parseTransactionAmount(v.amount) === null) {
      form.setError('amount', { message: tr('transactions.form.invalidAmount') });
      return;
    }
    if (v.date > today) {
      form.setError('date', { message: tr('transactions.form.futureDate') });
      return;
    }
    save.mutate(v);
  });

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError = !save.error
    ? null
    : code && code in FIELD_CODES
      ? null
      : code === 'transaction_replaced'
        ? tr('transactions.form.replaced')
        : code && ARCHIVED_CODES.includes(code)
          ? tr('transactions.form.archivedChoice')
          : tr(
              save.error instanceof ApiRequestError && save.error.status === 0
                ? 'common.offline'
                : 'common.error',
            );

  const usable = (a: Account) =>
    !a.archived || a.id === transaction?.accountId || a.id === transaction?.toAccountId;
  const accounts = lookups.accounts.filter((a) => usable(a) && (!movement || isAssetAccount(a)));
  const destinations = lookups.accounts.filter(
    (a) =>
      usable(a) &&
      a.id !== fromId &&
      (kind === 'card_payment' ? a.type === 'credit_card' : isAssetAccount(a)),
  );
  const card = kind === 'card_payment' ? lookups.account.get(toId) : undefined;
  const kinds = transaction
    ? isMovementKind(transaction.kind)
      ? movementKinds
      : incomeExpenseKinds
    : transactionKinds;
  const categories = categoryOptions(lookups.categories, kind, transaction?.categoryId);
  const payees = lookups.payees.filter(
    (p) =>
      (!p.archived || p.id === transaction?.payeeId) &&
      (p.kind === 'both' ||
        p.kind === (kind === 'income' ? 'payer' : 'payee') ||
        p.id === transaction?.payeeId),
  );
  const tags = lookups.tags.filter((t) => !t.archived || transaction?.tagIds.includes(t.id));
  const archivedLabel = (name: string, archived: boolean) =>
    archived ? tr('transactions.form.archived', { name }) : name;

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>
          {tr(transaction ? 'transactions.form.editTitle' : 'transactions.form.createTitle')}
        </DialogTitle>
        <DialogDescription>{tr('transactions.form.subtitle')}</DialogDescription>
      </div>

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">{tr('transactions.form.kind')}</legend>
        <div
          className={cn(
            'grid grid-cols-2 gap-1 rounded-md bg-muted p-1',
            kinds.length > 2 && 'sm:grid-cols-4',
          )}
        >
          {kinds.map((k) => (
            <label
              key={k}
              className={cn(
                'cursor-pointer rounded-sm px-3 py-2 text-center text-sm font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring',
                kind === k ? 'bg-control shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <input
                type="radio"
                value={k}
                className="sr-only"
                {...form.register('kind', {
                  onChange: () => {
                    // Drop choices that no longer fit the new type.
                    const next = form.getValues('kind');
                    const current = lookups.category.get(form.getValues('categoryId'));
                    if (current && current.kind !== next) form.setValue('categoryId', '');
                    const from = lookups.account.get(form.getValues('accountId'));
                    if (isMovementKind(next) && from && !isAssetAccount(from)) {
                      form.setValue('accountId', '');
                    }
                    const to = lookups.account.get(form.getValues('toAccountId'));
                    const fits =
                      next === 'card_payment'
                        ? to?.type === 'credit_card'
                        : to && isAssetAccount(to);
                    if (to && !fits) form.setValue('toAccountId', '');
                  },
                })}
              />
              {tr(`transactions.kind.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('transactions.form.amount')}
          <Input
            autoFocus={!transaction}
            inputMode="decimal"
            autoComplete="off"
            placeholder="৫০০.০০"
            aria-invalid={Boolean(errors.amount)}
            {...form.register('amount', {
              validate: (v) => v.trim().length > 0 || tr('transactions.form.invalidAmount'),
            })}
          />
          <FieldError>{errors.amount?.message}</FieldError>
        </Label>
        <Label>
          {tr('transactions.form.date')}
          <Input
            type="date"
            max={today}
            aria-invalid={Boolean(errors.date)}
            {...form.register('date', { required: tr('transactions.form.futureDate') })}
          />
          <FieldError>{errors.date?.message}</FieldError>
        </Label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr(movement ? 'transactions.form.fromAccount' : 'transactions.form.account')}
          <Select
            aria-invalid={Boolean(errors.accountId)}
            {...form.register('accountId', { required: tr('transactions.form.accountRequired') })}
          >
            <option value="">{tr('transactions.form.choose')}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {archivedLabel(a.name, a.archived)}
              </option>
            ))}
          </Select>
          <FieldError>{errors.accountId?.message}</FieldError>
        </Label>
        {movement ? (
          <Label>
            {tr(kind === 'card_payment' ? 'transactions.form.card' : 'transactions.form.toAccount')}
            <Select
              aria-invalid={Boolean(errors.toAccountId)}
              {...form.register('toAccountId', {
                validate: (v) =>
                  !isMovementKind(form.getValues('kind')) ||
                  v.length > 0 ||
                  tr(
                    form.getValues('kind') === 'card_payment'
                      ? 'transactions.form.cardRequired'
                      : 'transactions.form.toAccountRequired',
                  ),
              })}
            >
              <option value="">{tr('transactions.form.choose')}</option>
              {destinations.map((a) => (
                <option key={a.id} value={a.id}>
                  {archivedLabel(a.name, a.archived)}
                </option>
              ))}
            </Select>
            {card ? (
              <span className="text-xs font-normal text-muted-foreground">
                {tr('transactions.form.owes', { amount: formatBdt(card.balance, locale) })}
              </span>
            ) : kind === 'card_payment' && destinations.length === 0 ? (
              <span className="text-xs font-normal text-muted-foreground">
                {tr('transactions.form.noCard')}
              </span>
            ) : null}
            <FieldError>{errors.toAccountId?.message}</FieldError>
          </Label>
        ) : (
          <Label>
            {tr('transactions.form.category')}
            <Select
              aria-invalid={Boolean(errors.categoryId)}
              {...form.register('categoryId', {
                validate: (v) =>
                  isMovementKind(form.getValues('kind')) ||
                  v.length > 0 ||
                  tr('transactions.form.categoryRequired'),
              })}
            >
              <option value="">{tr('transactions.form.choose')}</option>
              {categories.map(({ category, sub }) => (
                <option key={category.id} value={category.id}>
                  {sub ? '\u00a0\u00a0↳ ' : ''}
                  {archivedLabel(category.name, category.archived)}
                </option>
              ))}
            </Select>
            <FieldError>{errors.categoryId?.message}</FieldError>
          </Label>
        )}
      </div>
      {movement ? (
        <p className="text-xs text-muted-foreground">{tr('transactions.form.movementNote')}</p>
      ) : null}

      <Label>
        {tr('transactions.form.description')}
        <Input
          maxLength={200}
          placeholder={tr('transactions.form.descriptionPlaceholder')}
          aria-invalid={Boolean(errors.description)}
          {...form.register('description', {
            validate: (v) => v.trim().length > 0 || tr('transactions.form.descriptionRequired'),
          })}
        />
        <FieldError>{errors.description?.message}</FieldError>
      </Label>

      {movement ? null : (
        <Label>
          {tr('transactions.form.payee')}
          <Select {...form.register('payeeId')}>
            <option value="">{tr('transactions.form.noPayee')}</option>
            {payees.map((p) => (
              <option key={p.id} value={p.id}>
                {archivedLabel(p.name, p.archived)}
              </option>
            ))}
          </Select>
        </Label>
      )}

      {tags.length ? (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-semibold">{tr('transactions.form.tags')}</legend>
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => {
              const on = tagIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && tagIds.length >= 10}
                  onClick={() =>
                    form.setValue(
                      'tagIds',
                      on ? tagIds.filter((id) => id !== t.id) : [...tagIds, t.id],
                    )
                  }
                  className={cn(
                    'rounded-full outline-offset-2 focus-visible:outline-3 focus-visible:outline-ring',
                    !on && 'opacity-55 hover:opacity-100',
                  )}
                >
                  <TagPill name={archivedLabel(t.name, t.archived)} color={t.color} />
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <Label>
        {tr('transactions.form.note')}
        <Textarea maxLength={1000} rows={2} {...form.register('note')} />
      </Label>

      {transaction ? (
        <p className="text-xs text-muted-foreground">{tr('transactions.form.editNote')}</p>
      ) : null}
      <FieldError>{serverError}</FieldError>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {tr(
            save.isPending
              ? 'common.saving'
              : transaction
                ? 'common.save'
                : 'transactions.form.submit',
          )}
        </Button>
      </div>
    </form>
  );
}
