'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Debt, RepayDebt, RepayDebtResult } from '@ajkerhisab/contracts';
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
import { categoryOptions, useLookups } from '../transactions/lookups';

type Field = 'principal' | 'interest' | 'accountId' | 'date';

/** Default interest category (seeded): interest paid on borrowing, other income on lending. */
const DEFAULT_KEY = { borrowed: 'interest', lent: 'other_income' } as const;

/**
 * A repayment (borrowed) or collection (lent): principal up to what is outstanding, plus
 * optional interest recorded as an expense or income. Retries reuse the key, so it posts once.
 */
export function RepayDialog({ debt, onClose }: { debt: Debt | null; onClose: () => void }) {
  return (
    <Dialog open={debt !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {debt ? <RepayForm debt={debt} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RepayForm({ debt, onDone }: { debt: Debt; onDone: () => void }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const lookups = useLookups();
  const today = todayDhaka();
  const last = useRef<{ body: string; key: string } | null>(null);
  const kind = debt.direction === 'borrowed' ? 'expense' : 'income';
  const accounts = lookups.accounts.filter((a) => !a.archived && !isLiabilityType(a.type));
  const categories = categoryOptions(lookups.categories, kind);
  const fallback =
    lookups.categories.find((c) => c.defaultKey === DEFAULT_KEY[debt.direction] && !c.archived)
      ?.id ?? '';

  const [principal, setPrincipal] = useState(
    BigInt(debt.outstanding) > 0n ? amountInputValue(debt.outstanding, locale) : '',
  );
  const [interest, setInterest] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const outstanding = formatBdt(debt.outstanding, locale);
  const chosenCategory = categoryId || fallback;

  const save = useMutation({
    mutationFn: (body: RepayDebt) => {
      const serialized = JSON.stringify(body);
      if (last.current?.body !== serialized) {
        last.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<RepayDebtResult>(`/workspaces/${workspace.id}/debts/${debt.id}/repay`, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': last.current.key },
      });
    },
    onSuccess: async () => {
      // Balances, summaries (interest) and the debt all change.
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onDone();
    },
    onError: async (error) => {
      if (!(error instanceof ApiRequestError)) return;
      if (error.code === 'future_date') setErrors({ date: tr('debt.form.futureDate') });
      if (error.code === 'before_start') setErrors({ date: tr('debt.repay.beforeStart') });
      if (error.code === 'exceeds_outstanding') {
        setErrors({ principal: tr('debt.repay.exceeds', { outstanding }) });
      }
      if (error.code === 'exceeds_outstanding' || error.code === 'debt_cancelled') {
        await qc.invalidateQueries({ queryKey: keys.debts(workspace.id) });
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
    const p = principal.trim() ? parseTransactionAmount(principal) : '0';
    const i = interest.trim() ? parseTransactionAmount(interest) : '0';
    if (p === null) next.principal = tr('debt.form.invalidAmount');
    else if (BigInt(p) > BigInt(debt.outstanding)) {
      next.principal = tr('debt.repay.exceeds', { outstanding });
    }
    if (i === null) next.interest = tr('debt.form.invalidAmount');
    if (p !== null && i !== null && p === '0' && i === '0') {
      next.principal = tr('debt.repay.nothing');
    }
    if (!accountId) next.accountId = tr('debt.form.required');
    if (!date || date > today) next.date = tr('debt.form.futureDate');
    else if (date < debt.startDate) next.date = tr('debt.repay.beforeStart');
    setErrors(next);
    if (p === null || i === null || Object.keys(next).length) return;
    save.mutate({
      principal: p,
      interest: i,
      ...(i !== '0' && chosenCategory ? { interestCategoryId: chosenCategory } : {}),
      accountId,
      date,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError =
    save.error && !['future_date', 'before_start', 'exceeds_outstanding'].includes(code ?? '')
      ? tr(
          code === 'debt_cancelled'
            ? 'debt.stale'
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
        <DialogTitle>{tr(`debt.repayTitle.${debt.direction}`)}</DialogTitle>
        <DialogDescription>
          {tr('debt.repaySubtitle', { name: debt.name, outstanding })}
        </DialogDescription>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('debt.repay.principal')}
          <Input
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            value={principal}
            aria-invalid={Boolean(errors.principal)}
            onChange={(e) => edit(() => setPrincipal(e.target.value))}
          />
          <FieldError>{errors.principal}</FieldError>
        </Label>
        <Label>
          {tr('debt.repay.interest')}
          <Input
            inputMode="decimal"
            placeholder={tr('common.amountPlaceholder')}
            autoComplete="off"
            value={interest}
            aria-invalid={Boolean(errors.interest)}
            onChange={(e) => edit(() => setInterest(e.target.value))}
          />
          <FieldError>{errors.interest}</FieldError>
        </Label>
      </div>
      {interest.trim() ? (
        <Label>
          {tr('debt.repay.interestCategory')}
          <Select
            value={chosenCategory}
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
        </Label>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr(`debt.repay.account.${debt.direction}`)}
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
          {tr('debt.repay.date')}
          <Input
            type="date"
            min={debt.startDate}
            max={today}
            value={date}
            aria-invalid={Boolean(errors.date)}
            onChange={(e) => edit(() => setDate(e.target.value))}
          />
          <FieldError>{errors.date}</FieldError>
        </Label>
      </div>
      <Label>
        {tr('debt.repay.note')}
        <Input
          maxLength={1000}
          autoComplete="off"
          value={note}
          onChange={(e) => edit(() => setNote(e.target.value))}
        />
      </Label>
      <p className="text-xs text-muted-foreground">{tr(`debt.repay.hint.${debt.direction}`)}</p>
      <FieldError>{serverError}</FieldError>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : 'debt.repay.confirm')}
        </Button>
      </div>
    </form>
  );
}
