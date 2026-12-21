'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import {
  incomeExpenseKinds,
  isLiabilityType,
  isMovementKind,
  MAX_SPLIT_LINES,
  MIN_SPLIT_LINES,
  movementKinds,
  recordableKinds,
  type Account,
  type Category,
  type TransactionDetail,
  type TransactionKind,
  splitTotal,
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
import { todayDhaka, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import type { MessageKey } from '@ajkerhisab/i18n';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useLookups, type Lookups } from './lookups';
import { TagPicker } from './tag-picker';

interface FormValues {
  kind: TransactionKind;
  amount: string;
  date: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  /** Expense only: break the total down by category instead of one category. */
  split: boolean;
  splits: { categoryId: string; amount: string }[];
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
  category_required: { field: 'categoryId', message: 'transactions.form.categoryRequired' },
};
/** Server codes about a split's breakdown, shown under it. */
const SPLIT_CODES: Record<string, MessageKey> = {
  split_total_mismatch: 'transactions.form.splitMismatch',
  split_duplicate_category: 'transactions.form.splitDuplicate',
  split_line_count: 'transactions.form.splitCount',
};

type CheckedLines = { categoryId: string; amount: string }[];

const emptyLines = () =>
  Array.from({ length: MIN_SPLIT_LINES }, () => ({ categoryId: '', amount: '' }));

/**
 * Check a breakdown before sending it: every line complete, each category once, 2–10 lines,
 * adding up exactly to the total. Returns the lines in minor units, or what is wrong.
 */
function checkSplits(
  lines: FormValues['splits'],
  total: string,
): { lines: { categoryId: string; amount: string }[] } | { error: MessageKey } {
  if (lines.length < MIN_SPLIT_LINES || lines.length > MAX_SPLIT_LINES) {
    return { error: 'transactions.form.splitCount' };
  }
  const parsed = lines.map((l) => ({
    categoryId: l.categoryId,
    amount: parseTransactionAmount(l.amount),
  }));
  if (parsed.some((l) => !l.categoryId || l.amount === null)) {
    return { error: 'transactions.form.splitLineRequired' };
  }
  if (new Set(parsed.map((l) => l.categoryId)).size !== parsed.length) {
    return { error: 'transactions.form.splitDuplicate' };
  }
  const ok = parsed as { categoryId: string; amount: string }[];
  if (splitTotal(ok) !== BigInt(total)) return { error: 'transactions.form.splitMismatch' };
  return { lines: ok };
}

/** Accounts money can move between: anything that isn't a liability. */
const isAssetAccount = (a: Account) => !isLiabilityType(a.type);

/** Main categories followed by their subcategories, for one kind. */
function categoryOptions(
  all: Category[],
  kind: TransactionKind,
  keep?: string | null,
  keepAlso: string[] = [],
) {
  const usable = all.filter(
    (c) => c.kind === kind && (!c.archived || c.id === keep || keepAlso.includes(c.id)),
  );
  const mains = usable.filter((c) => !c.parentId || !usable.some((p) => p.id === c.parentId));
  return mains.flatMap((m) => [
    { category: m, sub: false },
    ...usable.filter((c) => c.parentId === m.id).map((c) => ({ category: c, sub: true })),
  ]);
}

/**
 * Record or edit a transaction; an expense can be split across categories. Every submission sends an Idempotency-Key: a retry of the
 * same submission (e.g. after a dropped connection) can never post twice.
 */
export function TransactionForm({
  transaction,
  defaultKind = 'expense',
  defaultSplit = false,
  onDone,
}: {
  /** Present when editing. */
  transaction?: TransactionDetail;
  defaultKind?: TransactionKind;
  /** Open an expense in split mode. */
  defaultSplit?: boolean;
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
    <Form
      transaction={transaction}
      defaultKind={defaultKind}
      defaultSplit={defaultSplit}
      lookups={lookups}
      onDone={onDone}
    />
  );
}

function Form({
  transaction,
  defaultKind,
  defaultSplit,
  lookups,
  onDone,
}: {
  transaction?: TransactionDetail;
  defaultKind: TransactionKind;
  defaultSplit: boolean;
  lookups: Lookups;
  onDone: (saved: TransactionDetail) => void;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const today = todayDhaka();
  const lastAttempt = useRef<{ body: string; key: string } | null>(null);
  const activeAccounts = lookups.accounts.filter((a) => !a.archived);
  /** What is wrong with the breakdown, from the form's own check or the server. */
  const [splitError, setSplitError] = useState<MessageKey | null>(null);

  const form = useForm<FormValues>({
    defaultValues: transaction
      ? {
          kind: transaction.kind,
          amount: amountInputValue(transaction.amount),
          date: transaction.date,
          accountId: transaction.accountId,
          toAccountId: transaction.toAccountId ?? '',
          categoryId: transaction.categoryId ?? '',
          split: transaction.splits.length > 0,
          splits: transaction.splits.length
            ? transaction.splits.map((l) => ({
                categoryId: l.categoryId,
                amount: amountInputValue(l.amount),
              }))
            : emptyLines(),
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
          split: defaultSplit && defaultKind === 'expense',
          splits: emptyLines(),
          description: '',
          payeeId: '',
          tagIds: [],
          note: '',
        },
  });
  const locale = useLocale();
  const formatDay = useFormatDay();
  const [kind, tagIds, fromId, toId, split, lines, total] = useWatch({
    control: form.control,
    name: ['kind', 'tagIds', 'accountId', 'toAccountId', 'split', 'splits', 'amount'],
  });
  const splitLines = useFieldArray({ control: form.control, name: 'splits' });
  const movement = isMovementKind(kind);
  const splitting = kind === 'expense' && split;
  const errors = form.formState.errors;

  const save = useMutation({
    mutationFn: async ({ v, splits }: { v: FormValues; splits: CheckedLines | null }) => {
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
        ...(isMovement ? { toAccountId } : splits ? { splits, payeeId } : { categoryId, payeeId }),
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
        if (splits) {
          // A new amount needs the breakdown too: the server checks they add up.
          const same =
            splits.length === transaction.splits.length &&
            splits.every(
              (l, i) =>
                l.categoryId === transaction.splits[i]!.categoryId &&
                l.amount === transaction.splits[i]!.amount,
            );
          if (!same || changed.amount) changed.splits = splits;
        } else if (
          !isMovement &&
          (categoryId !== transaction.categoryId || transaction.splits.length > 0)
        ) {
          changed.categoryId = categoryId;
        }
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
      const splitMessage = SPLIT_CODES[error.code];
      if (splitMessage) setSplitError(splitMessage);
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
    let splits: CheckedLines | null = null;
    if (v.kind === 'expense' && v.split) {
      const checked = checkSplits(v.splits, parseTransactionAmount(v.amount)!);
      if ('error' in checked) {
        setSplitError(checked.error);
        return;
      }
      splits = checked.lines;
    }
    setSplitError(null);
    save.mutate({ v, splits });
  });

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError = !save.error
    ? null
    : code && (code in FIELD_CODES || code in SPLIT_CODES)
      ? null
      : code === 'transaction_replaced'
        ? tr('transactions.form.replaced')
        : code === 'transaction_reversed'
          ? tr('transactions.detail.changedMeanwhile')
          : code === 'has_refunds'
            ? tr('transactions.form.lockedByRefunds')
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
    : recordableKinds;
  const categories = categoryOptions(lookups.categories, kind, transaction?.categoryId);
  const splitCategories = categoryOptions(
    lookups.categories,
    'expense',
    null,
    transaction?.splits.map((l) => l.categoryId),
  );
  // Live check of the breakdown against the total, exact in minor units.
  const totalMinor = parseTransactionAmount(total ?? '');
  const assigned = (lines ?? []).reduce((sum, l) => {
    const minor = parseTransactionAmount(l.amount);
    return minor === null ? sum : sum + BigInt(minor);
  }, 0n);
  const remaining = totalMinor === null ? null : BigInt(totalMinor) - assigned;
  const payees = lookups.payees.filter(
    (p) =>
      (!p.archived || p.id === transaction?.payeeId) &&
      (p.kind === 'both' ||
        p.kind === (kind === 'income' ? 'payer' : 'payee') ||
        p.id === transaction?.payeeId),
  );
  const tags = lookups.tags.filter((t) => !t.archived || transaction?.tagIds.includes(t.id));
  // An expense with refunds keeps what was bought until the refunds are reversed.
  const locked = Boolean(transaction?.refunds.length);
  const lockedPairs: [string, string][] = transaction
    ? [
        [tr('transactions.form.kind'), tr(`transactions.kind.${transaction.kind}`)],
        [tr('transactions.form.amount'), formatBdt(transaction.amount, locale)],
        [tr('transactions.form.date'), formatDay(transaction.date)],
        [tr('transactions.form.account'), lookups.account.get(transaction.accountId)?.name ?? '—'],
        [tr('transactions.form.category'), lookups.categoriesLabel(transaction)],
      ]
    : [];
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

      {locked ? (
        <div className="grid gap-3 rounded-md bg-muted/60 p-3">
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
            {lockedPairs.map(([label, value]) => (
              <div key={label} className="grid gap-0.5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{tr('transactions.form.lockedByRefunds')}</p>
        </div>
      ) : (
        <>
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
                    kind === k
                      ? 'bg-control shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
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
                        if (next !== 'expense') form.setValue('split', false);
                        setSplitError(null);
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
                {...form.register('accountId', {
                  required: tr('transactions.form.accountRequired'),
                })}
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
                {tr(
                  kind === 'card_payment'
                    ? 'transactions.form.card'
                    : 'transactions.form.toAccount',
                )}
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
            ) : splitting ? null : (
              <div className="grid content-start gap-1">
                <Label>
                  {tr('transactions.form.category')}
                  <Select
                    aria-invalid={Boolean(errors.categoryId)}
                    {...form.register('categoryId', {
                      validate: (v) =>
                        isMovementKind(form.getValues('kind')) ||
                        (form.getValues('kind') === 'expense' && form.getValues('split')) ||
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
                {kind === 'expense' ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-self-start"
                    onClick={() => {
                      // Start the breakdown from the chosen category, if any.
                      const chosen = form.getValues('categoryId');
                      const first = form.getValues('splits')[0];
                      if (chosen && first && !first.categoryId) {
                        form.setValue('splits.0.categoryId', chosen);
                      }
                      form.clearErrors('categoryId');
                      form.setValue('split', true);
                    }}
                  >
                    {tr('transactions.form.split')}
                  </Button>
                ) : null}
              </div>
            )}
          </div>
          {splitting ? (
            <fieldset className="grid gap-3 rounded-md border border-control-border p-3">
              <legend className="px-1 text-sm font-semibold">
                {tr('transactions.form.breakdown')}
              </legend>
              <p className="text-xs text-muted-foreground">{tr('transactions.form.splitHint')}</p>
              <ol className="grid gap-2">
                {splitLines.fields.map((field, i) => (
                  <li key={field.id} className="grid grid-cols-[1fr_8rem_auto] items-end gap-2">
                    <Label>
                      <span className="sr-only sm:not-sr-only sm:text-xs sm:text-muted-foreground">
                        {tr('transactions.form.splitCategory', { n: i + 1 })}
                      </span>
                      <Select {...form.register(`splits.${i}.categoryId`)}>
                        <option value="">{tr('transactions.form.choose')}</option>
                        {splitCategories.map(({ category, sub }) => (
                          <option key={category.id} value={category.id}>
                            {sub ? '\u00a0\u00a0↳ ' : ''}
                            {archivedLabel(category.name, category.archived)}
                          </option>
                        ))}
                      </Select>
                    </Label>
                    <Label>
                      <span className="sr-only sm:not-sr-only sm:text-xs sm:text-muted-foreground">
                        {tr('transactions.form.splitAmount', { n: i + 1 })}
                      </span>
                      <Input
                        inputMode="decimal"
                        autoComplete="off"
                        {...form.register(`splits.${i}.amount`)}
                      />
                    </Label>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={tr('transactions.form.removeSplit', { n: i + 1 })}
                      disabled={splitLines.fields.length <= MIN_SPLIT_LINES}
                      onClick={() => splitLines.remove(i)}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  size="sm"
                  disabled={splitLines.fields.length >= MAX_SPLIT_LINES}
                  onClick={() => splitLines.append({ categoryId: '', amount: '' })}
                >
                  <Plus />
                  {tr('transactions.form.addSplit')}
                </Button>
                {remaining !== null ? (
                  <span
                    aria-live="polite"
                    className={cn(
                      'text-xs font-semibold',
                      remaining === 0n
                        ? 'text-success'
                        : remaining < 0n
                          ? 'text-destructive'
                          : 'text-muted-foreground',
                    )}
                  >
                    {remaining === 0n
                      ? tr('transactions.form.splitBalanced')
                      : tr(
                          remaining > 0n
                            ? 'transactions.form.splitLeft'
                            : 'transactions.form.splitOver',
                          {
                            amount: formatBdt(
                              (remaining < 0n ? -remaining : remaining).toString(),
                              locale,
                            ),
                          },
                        )}
                  </span>
                ) : null}
              </div>
              <FieldError>{splitError ? tr(splitError) : null}</FieldError>
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start"
                onClick={() => {
                  form.setValue('split', false);
                  setSplitError(null);
                }}
              >
                {tr('transactions.form.unsplit')}
              </Button>
            </fieldset>
          ) : null}
        </>
      )}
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

      <TagPicker tags={tags} value={tagIds} onChange={(ids) => form.setValue('tagIds', ids)} />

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
