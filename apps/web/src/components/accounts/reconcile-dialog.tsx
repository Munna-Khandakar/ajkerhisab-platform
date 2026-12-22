'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  Account,
  ReconcileAccount,
  Reconciliation,
  ReconciliationComparison,
} from '@ajkerhisab/contracts';
import {
  Button,
  cn,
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
import { formatBdt, parseStatementBalance } from '@/lib/money';
import { keys, newIdempotencyKey } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { Money, todayDhaka, useCanWriteFinance, useFormatDay } from './shared';

/**
 * Compare a statement's closing balance with the recorded balance on its date (FR-ACC-006), and
 * record a checkpoint when they match. Comparing changes nothing; a difference is fixed by
 * finding the missing or wrong transactions, never by an automatic adjustment.
 */
export function ReconcileDialog({
  open,
  onOpenChange,
  account,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: Account;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {open ? <ReconcileForm account={account} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ReconcileForm({ account }: { account: Account }) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const canWrite = useCanWriteFinance();
  const today = todayDhaka();
  const owed = account.class === 'liability';
  const path = `/workspaces/${workspace.id}/accounts/${account.id}/reconciliations`;

  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState<{ date?: string; amount?: string }>({});
  const lastRecord = useRef<{ body: string; key: string } | null>(null);

  const compare = useMutation({
    mutationFn: (body: ReconcileAccount) =>
      api<ReconciliationComparison>(`${path}/compare`, { method: 'POST', json: body }),
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === 'future_date') {
        setErrors({ date: tr('accounts.reconcile.futureDate') });
      }
    },
  });

  const record = useMutation({
    mutationFn: (body: ReconcileAccount) => {
      // Same statement → same key, so a retry after a dropped connection records it once.
      const serialized = JSON.stringify(body);
      if (lastRecord.current?.body !== serialized) {
        lastRecord.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<Reconciliation>(path, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': lastRecord.current.key },
      });
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: keys.reconciliations(workspace.id, account.id) }),
  });

  // Any edit makes the shown result stale: clear it rather than show numbers for other input.
  const edit = (apply: () => void) => {
    apply();
    setErrors({});
    compare.reset();
    record.reset();
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!date || date > today) next.date = tr('accounts.reconcile.futureDate');
    const statementBalance = parseStatementBalance(amount);
    if (statementBalance === null) next.amount = tr('accounts.reconcile.invalidAmount');
    setErrors(next);
    if (next.date || next.amount || statementBalance === null) return;
    record.reset();
    compare.mutate({ statementDate: date, statementBalance });
  };

  const result = compare.data;
  const mismatchOnSave =
    record.error instanceof ApiRequestError && record.error.code === 'balance_mismatch';
  const compareError =
    compare.error &&
    !(compare.error instanceof ApiRequestError && compare.error.code === 'future_date')
      ? errorText(compare.error, tr)
      : null;
  const recordError = record.error
    ? mismatchOnSave
      ? tr('accounts.reconcile.mismatch')
      : errorText(record.error, tr)
    : null;

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>{tr('accounts.reconcile.title', { name: account.name })}</DialogTitle>
        <DialogDescription>{tr('accounts.reconcile.subtitle')}</DialogDescription>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('accounts.reconcile.date')}
          <Input
            type="date"
            max={today}
            value={date}
            aria-invalid={Boolean(errors.date)}
            onChange={(e) => edit(() => setDate(e.target.value))}
          />
          <FieldError>{errors.date}</FieldError>
        </Label>
        <Label>
          {tr(owed ? 'accounts.reconcile.owed' : 'accounts.reconcile.balance')}
          <Input
            autoFocus
            inputMode="decimal"
            placeholder={tr('common.amountPlaceholder')}
            autoComplete="off"
            value={amount}
            aria-invalid={Boolean(errors.amount)}
            aria-describedby="statement-hint"
            onChange={(e) => edit(() => setAmount(e.target.value))}
          />
          <FieldError>{errors.amount}</FieldError>
        </Label>
        <p id="statement-hint" className="text-xs text-muted-foreground sm:col-span-2">
          {tr('accounts.reconcile.balanceHint')}
        </p>
      </div>

      <div aria-live="polite" className="grid gap-3">
        {result ? (
          <Outcome
            result={result}
            owed={owed}
            amountText={(minor) => formatBdt(minor.replace(/^-/, ''), locale)}
            formatDay={formatDay}
          />
        ) : null}
        {record.isSuccess ? (
          <p role="status" className="flex items-center gap-2 text-sm font-semibold text-success">
            <CircleCheck aria-hidden className="size-4" />
            {tr('accounts.reconcile.done', { date: formatDay(record.data.statementDate) })}
          </p>
        ) : null}
      </div>

      <FieldError>{compareError ?? recordError}</FieldError>

      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr(record.isSuccess ? 'common.close' : 'common.cancel')}
          </Button>
        </DialogClose>
        {result?.matches &&
        canWrite &&
        !account.archived &&
        !record.isSuccess &&
        !mismatchOnSave ? (
          <Button
            type="button"
            variant="primary"
            disabled={record.isPending}
            aria-describedby="record-hint"
            onClick={() =>
              record.mutate({
                statementDate: result.statementDate,
                statementBalance: result.statementBalance,
              })
            }
          >
            {record.isPending ? <LoaderCircle className="animate-spin" /> : null}
            {tr(record.isPending ? 'accounts.reconcile.recording' : 'accounts.reconcile.record')}
          </Button>
        ) : (
          <Button
            type="submit"
            variant={result?.matches ? 'secondary' : 'primary'}
            disabled={compare.isPending}
          >
            {compare.isPending ? <LoaderCircle className="animate-spin" /> : null}
            {tr(compare.isPending ? 'accounts.reconcile.comparing' : 'accounts.reconcile.compare')}
          </Button>
        )}
      </div>
      {result?.matches && canWrite && !account.archived && !record.isSuccess && !mismatchOnSave ? (
        <p id="record-hint" className="-mt-2 text-right text-xs text-muted-foreground">
          {tr('accounts.reconcile.recordHint')}
        </p>
      ) : null}
    </form>
  );
}

function Outcome({
  result,
  owed,
  amountText,
  formatDay,
}: {
  result: ReconciliationComparison;
  owed: boolean;
  amountText: (minor: string) => string;
  formatDay: (day: string) => string;
}) {
  const tr = useT();
  const difference = BigInt(result.difference);
  return (
    <div
      className={cn(
        'grid gap-3 rounded-xl border p-4',
        result.matches ? 'border-success/40 bg-accent/40' : 'border-warning/40 bg-warning/5',
      )}
    >
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">
          {tr('accounts.reconcile.recorded', { date: formatDay(result.statementDate) })}
          {owed ? ` · ${tr('accounts.amountOwed')}` : null}
        </dt>
        <dd className="text-right font-semibold">
          <Money minor={result.recordedBalance} />
        </dd>
        <dt className="text-muted-foreground">{tr('accounts.reconcile.statement')}</dt>
        <dd className="text-right font-semibold">
          <Money minor={result.statementBalance} />
        </dd>
        <dt className="border-t border-line pt-1.5 font-semibold">
          {tr('accounts.reconcile.difference')}
        </dt>
        <dd
          className={cn(
            'border-t border-line pt-1.5 text-right font-extrabold',
            result.matches ? 'text-success' : 'text-warning',
          )}
        >
          <Money minor={result.difference} />
        </dd>
      </dl>

      {result.matches ? (
        <p className="flex items-start gap-2 text-sm font-semibold text-success">
          <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
          {tr('accounts.reconcile.matches')}
        </p>
      ) : (
        <div className="grid gap-1 text-sm">
          <p className="flex items-start gap-2 font-semibold text-warning">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {tr(difference > 0n ? 'accounts.reconcile.more' : 'accounts.reconcile.less', {
              amount: amountText(result.difference),
            })}
          </p>
          <p className="text-muted-foreground">
            {tr('accounts.reconcile.reviewHint', { date: formatDay(result.statementDate) })}
          </p>
        </div>
      )}

      {result.last ? (
        <div className="grid gap-0.5 border-t border-line pt-3 text-xs text-muted-foreground">
          <span>
            {tr('accounts.reconcile.last', { date: formatDay(result.last.statementDate) })}
          </span>
          {result.entriesSinceLast !== null ? (
            <span>{tr('accounts.reconcile.since', { count: result.entriesSinceLast })}</span>
          ) : null}
          {!result.last.stillMatches ? (
            <span className="text-warning">{tr('accounts.reconcile.lastChanged')}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function errorText(error: Error, tr: ReturnType<typeof useT>) {
  return tr(
    error instanceof ApiRequestError && error.status === 0 ? 'common.offline' : 'common.error',
  );
}
