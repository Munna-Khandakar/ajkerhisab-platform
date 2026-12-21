'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { TransactionDetail, UpdateTransaction } from '@ajkerhisab/contracts';
import type { MessageKey } from '@ajkerhisab/i18n';
import {
  Button,
  DialogClose,
  DialogDescription,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Textarea,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt, parseTransactionAmount } from '@/lib/money';
import { keys, newIdempotencyKey } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from './lookups';
import { TagPicker } from './tag-picker';

interface RefundValues {
  amount: string;
  date: string;
  description: string;
  tagIds: string[];
  note: string;
}

/** Server codes shown next to a field. */
const FIELD_CODES: Record<string, { field: keyof RefundValues; message: MessageKey }> = {
  exceeds_refundable: { field: 'amount', message: 'transactions.refundForm.exceeds' },
  before_original: { field: 'date', message: 'transactions.refundForm.beforeOriginal' },
  future_date: { field: 'date', message: 'transactions.form.futureDate' },
};

/**
 * Record a refund of an unsplit expense (`original`), or edit a refund's description, notes and
 * tags (`refund`). The refund goes to the expense's account and category; the server checks
 * that refunds never add up to more than the expense.
 */
export function RefundForm(
  props:
    | {
        original: TransactionDetail;
        refund?: undefined;
        onDone: (saved: TransactionDetail) => void;
      }
    | {
        refund: TransactionDetail;
        original?: undefined;
        onDone: (saved: TransactionDetail) => void;
      },
) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const lookups = useLookups();
  const today = todayDhaka();
  const lastAttempt = useRef<{ body: string; key: string } | null>(null);
  const { original, refund, onDone } = props;
  const remaining = original
    ? (BigInt(original.amount) - BigInt(original.refundedAmount)).toString()
    : '0';

  const form = useForm<RefundValues>({
    defaultValues: refund
      ? {
          amount: '',
          date: refund.date,
          description: refund.description,
          tagIds: refund.tagIds,
          note: refund.note ?? '',
        }
      : {
          amount: '',
          date: today,
          description: tr('transactions.refundForm.descriptionDefault', {
            name: original!.description,
          }),
          tagIds: [],
          note: '',
        },
  });
  const tagIds = useWatch({ control: form.control, name: 'tagIds' });
  const errors = form.formState.errors;

  const save = useMutation({
    mutationFn: async (v: RefundValues) => {
      let path: string;
      let method: 'POST' | 'PATCH';
      let body: Record<string, unknown>;
      if (refund) {
        const changed: UpdateTransaction = {};
        const description = v.description.trim();
        if (description !== refund.description) changed.description = description;
        if ([...v.tagIds].sort().join() !== [...refund.tagIds].sort().join()) {
          changed.tagIds = v.tagIds;
        }
        if ((v.note.trim() || null) !== refund.note) changed.note = v.note.trim() || null;
        if (Object.keys(changed).length === 0) return refund;
        path = `/workspaces/${workspace.id}/transactions/${refund.id}`;
        method = 'PATCH';
        body = changed;
      } else {
        path = `/workspaces/${workspace.id}/transactions/${original!.id}/refunds`;
        method = 'POST';
        body = {
          amount: parseTransactionAmount(v.amount)!,
          date: v.date,
          description: v.description.trim(),
          tagIds: v.tagIds,
          note: v.note.trim() || undefined,
        };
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

  if (lookups.isPending) return <LoadingCards count={1} />;
  if (lookups.isError) {
    return <ErrorState error={lookups.error} onRetry={() => void lookups.refetch()} />;
  }

  const onSubmit = form.handleSubmit((v) => {
    if (original) {
      const minor = parseTransactionAmount(v.amount);
      if (minor === null) {
        form.setError('amount', { message: tr('transactions.form.invalidAmount') });
        return;
      }
      if (BigInt(minor) > BigInt(remaining)) {
        form.setError('amount', { message: tr('transactions.refundForm.exceeds') });
        return;
      }
      if (v.date > today) {
        form.setError('date', { message: tr('transactions.form.futureDate') });
        return;
      }
      if (v.date < original.date) {
        form.setError('date', { message: tr('transactions.refundForm.beforeOriginal') });
        return;
      }
    }
    save.mutate(v);
  });

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError = !save.error
    ? null
    : code && code in FIELD_CODES
      ? null
      : code === 'transaction_replaced' || code === 'transaction_reversed'
        ? tr('transactions.detail.changedMeanwhile')
        : code === 'tag_archived'
          ? tr('transactions.form.archivedChoice')
          : tr(
              save.error instanceof ApiRequestError && save.error.status === 0
                ? 'common.offline'
                : 'common.error',
            );

  const subject = original ?? refund!;
  const tags = lookups.tags.filter((t) => !t.archived || refund?.tagIds.includes(t.id));

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>
          {tr(refund ? 'transactions.refundForm.editTitle' : 'transactions.refundForm.title')}
        </DialogTitle>
        <DialogDescription>
          {original
            ? tr('transactions.refundForm.subtitle', {
                name: original.description,
                account: lookups.account.get(original.accountId)?.name ?? '—',
                category: lookups.categoryLabel(original.categoryId),
              })
            : tr('transactions.refundForm.editNote')}
        </DialogDescription>
      </div>

      {original ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Label>
            {tr('transactions.form.amount')}
            <Input
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              placeholder={formatBdt(remaining, locale)}
              aria-invalid={Boolean(errors.amount)}
              {...form.register('amount', {
                validate: (v) => v.trim().length > 0 || tr('transactions.form.invalidAmount'),
              })}
            />
            <span className="text-xs font-normal text-muted-foreground">
              {tr('transactions.refundForm.remaining', { amount: formatBdt(remaining, locale) })}
            </span>
            <FieldError>{errors.amount?.message}</FieldError>
          </Label>
          <Label>
            {tr('transactions.form.date')}
            <Input
              type="date"
              min={subject.date}
              max={today}
              aria-invalid={Boolean(errors.date)}
              {...form.register('date', { required: tr('transactions.form.futureDate') })}
            />
            <FieldError>{errors.date?.message}</FieldError>
          </Label>
        </div>
      ) : null}

      <Label>
        {tr('transactions.form.description')}
        <Input
          maxLength={200}
          aria-invalid={Boolean(errors.description)}
          {...form.register('description', {
            validate: (v) => v.trim().length > 0 || tr('transactions.form.descriptionRequired'),
          })}
        />
        <FieldError>{errors.description?.message}</FieldError>
      </Label>

      <TagPicker tags={tags} value={tagIds} onChange={(ids) => form.setValue('tagIds', ids)} />

      <Label>
        {tr('transactions.form.note')}
        <Textarea maxLength={1000} rows={2} {...form.register('note')} />
      </Label>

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
              : refund
                ? 'common.save'
                : 'transactions.refundForm.submit',
          )}
        </Button>
      </div>
    </form>
  );
}
