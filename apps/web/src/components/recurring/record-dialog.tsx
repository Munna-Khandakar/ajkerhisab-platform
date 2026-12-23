'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  RecordOccurrence,
  RecordOccurrenceResult,
  RecurringTemplate,
} from '@ajkerhisab/contracts';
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
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { amountInputValue, parseTransactionAmount } from '@/lib/money';
import { keys, newIdempotencyKey } from '@/lib/queries';
import { todayDhaka, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';

/**
 * Record a template's oldest due occurrence as a transaction. Amount and date are prefilled and
 * can change for this occurrence only. A retry after a dropped connection reuses the key, so it
 * records once.
 */
export function RecordDialog({
  template,
  onClose,
}: {
  template: RecurringTemplate | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={template !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {template ? <RecordForm template={template} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RecordForm({ template, onDone }: { template: RecurringTemplate; onDone: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const today = todayDhaka();
  const last = useRef<{ body: string; key: string } | null>(null);
  const [amount, setAmount] = useState(amountInputValue(template.amount, locale));
  const [date, setDate] = useState(template.nextDate);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({});

  const save = useMutation({
    mutationFn: (body: RecordOccurrence) => {
      const serialized = JSON.stringify(body);
      if (last.current?.body !== serialized) {
        last.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<RecordOccurrenceResult>(
        `/workspaces/${workspace.id}/recurring/${template.id}/record`,
        { method: 'POST', json: body, headers: { 'Idempotency-Key': last.current.key } },
      );
    },
    onSuccess: async () => {
      // A new transaction: balances, summaries, budgets and lists all change.
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onDone();
    },
    onError: async (error) => {
      if (!(error instanceof ApiRequestError)) return;
      if (error.code === 'future_date') setErrors({ date: tr('recurring.futureDate') });
      if (error.code === 'occurrence_not_next') {
        await qc.invalidateQueries({ queryKey: keys.recurring(workspace.id) });
      }
    },
  });

  const edit = (apply: () => void) => {
    apply();
    setErrors({});
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    const minor = parseTransactionAmount(amount);
    if (minor === null) next.amount = tr('recurring.form.invalidAmount');
    if (!date || date > today) next.date = tr('recurring.futureDate');
    setErrors(next);
    if (minor === null || Object.keys(next).length) return;
    save.mutate({
      occurrenceDate: template.nextDate,
      amount: minor,
      date,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError =
    save.error && code !== 'future_date'
      ? tr(
          code === 'occurrence_not_next'
            ? 'recurring.stale'
            : save.error instanceof ApiRequestError && save.error.status === 0
              ? 'common.offline'
              : 'common.error',
        )
      : null;

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>{tr('recurring.recordTitle')}</DialogTitle>
        <DialogDescription>
          {tr('recurring.recordSubtitle', {
            name: template.name,
            date: formatDay(template.nextDate),
          })}
        </DialogDescription>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('recurring.form.amount')}
          <Input
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            aria-invalid={Boolean(errors.amount)}
            onChange={(e) => edit(() => setAmount(e.target.value))}
          />
          <FieldError>{errors.amount}</FieldError>
        </Label>
        <Label>
          {tr('recurring.recordDate')}
          <Input
            type="date"
            max={today}
            value={date}
            aria-invalid={Boolean(errors.date)}
            onChange={(e) => edit(() => setDate(e.target.value))}
          />
          <FieldError>{errors.date}</FieldError>
        </Label>
      </div>
      <Label>
        {tr('recurring.recordNote')}
        <Input
          maxLength={1000}
          autoComplete="off"
          value={note}
          onChange={(e) => edit(() => setNote(e.target.value))}
        />
      </Label>
      <p className="text-xs text-muted-foreground">{tr('recurring.recordHint')}</p>
      <FieldError>{serverError}</FieldError>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : 'recurring.recordConfirm')}
        </Button>
      </div>
    </form>
  );
}
