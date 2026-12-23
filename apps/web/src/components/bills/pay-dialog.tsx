'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Bill, PayBill, PayBillResult } from '@ajkerhisab/contracts';
import { isLiabilityType } from '@ajkerhisab/contracts';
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
import { amountInputValue, formatBdt, parseTransactionAmount } from '@/lib/money';
import { keys, newIdempotencyKey } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from '../transactions/lookups';

type Field = 'amount' | 'accountId' | 'date';

/**
 * Record a full or partial payment as an expense in the bill's category. The amount starts at
 * what is outstanding. A retry after a dropped connection reuses the key, so it records once.
 */
export function PayDialog({ bill, onClose }: { bill: Bill | null; onClose: () => void }) {
  return (
    <Dialog open={bill !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {bill ? <PayForm bill={bill} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PayForm({ bill, onDone }: { bill: Bill; onDone: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const lookups = useLookups();
  const today = todayDhaka();
  const last = useRef<{ body: string; key: string } | null>(null);
  // Cash, bank, wallet and savings accounts, or a credit card; never another liability.
  const accounts = lookups.accounts.filter(
    (a) => !a.archived && (!isLiabilityType(a.type) || a.type === 'credit_card'),
  );
  const [amount, setAmount] = useState(amountInputValue(bill.outstanding, locale));
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const outstanding = formatBdt(bill.outstanding, locale);

  const save = useMutation({
    mutationFn: (body: PayBill) => {
      const serialized = JSON.stringify(body);
      if (last.current?.body !== serialized) {
        last.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<PayBillResult>(`/workspaces/${workspace.id}/bills/${bill.id}/pay`, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': last.current.key },
      });
    },
    onSuccess: async () => {
      // A new expense: balances, summaries, budgets and lists all change.
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onDone();
    },
    onError: async (error) => {
      if (!(error instanceof ApiRequestError)) return;
      if (error.code === 'future_date') setErrors({ date: tr('bills.pay.futureDate') });
      if (error.code === 'exceeds_outstanding') {
        setErrors({ amount: tr('bills.pay.exceeds', { outstanding }) });
      }
      if (['bill_paid', 'bill_closed', 'exceeds_outstanding'].includes(error.code ?? '')) {
        await qc.invalidateQueries({ queryKey: keys.bills(workspace.id) });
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
    if (minor === null) next.amount = tr('bills.form.invalidAmount');
    else if (BigInt(minor) > BigInt(bill.outstanding)) {
      next.amount = tr('bills.pay.exceeds', { outstanding });
    }
    if (!accountId) next.accountId = tr('bills.form.required');
    if (!date || date > today) next.date = tr('bills.pay.futureDate');
    setErrors(next);
    if (minor === null || Object.keys(next).length) return;
    save.mutate({ amount: minor, accountId, date, ...(note.trim() ? { note: note.trim() } : {}) });
  };

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError =
    save.error && code !== 'future_date' && code !== 'exceeds_outstanding'
      ? tr(
          code === 'bill_paid' || code === 'bill_closed'
            ? 'bills.stale'
            : save.error instanceof ApiRequestError && save.error.status === 0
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
        <DialogTitle>{tr('bills.payTitle')}</DialogTitle>
        <DialogDescription>
          {tr('bills.paySubtitle', { name: bill.name, outstanding })}
        </DialogDescription>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('bills.pay.amount')}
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
          {tr('bills.pay.date')}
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
        {tr('bills.pay.account')}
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
        {tr('bills.pay.note')}
        <Input
          maxLength={1000}
          autoComplete="off"
          value={note}
          onChange={(e) => edit(() => setNote(e.target.value))}
        />
      </Label>
      <p className="text-xs text-muted-foreground">
        {tr('bills.pay.hint', { category: lookups.categoryLabel(bill.categoryId) })}
      </p>
      <FieldError>{serverError}</FieldError>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : 'bills.pay.confirm')}
        </Button>
      </div>
    </form>
  );
}
