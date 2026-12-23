'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  CreateDebt,
  Debt,
  DebtDirection,
  DebtOpening,
  UpdateDebt,
} from '@ajkerhisab/contracts';
import { isLiabilityType } from '@ajkerhisab/contracts';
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
import { keys, newIdempotencyKey } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards } from '../states';
import { useLookups } from '../transactions/lookups';

type Field = 'name' | 'counterparty' | 'amount' | 'accountId' | 'startDate' | 'dueDate';
type Errors = Partial<Record<Field, string>>;

const SERVER_ERRORS: Record<string, { field: Field; message: MessageKey }> = {
  future_date: { field: 'startDate', message: 'debt.form.futureDate' },
  due_before_start: { field: 'dueDate', message: 'debt.form.dueBeforeStart' },
};

/**
 * Record money borrowed or lent (money moved now, or already owed), or edit a debt's name,
 * counterparty and due date. Recording posts a journal entry, so it carries an Idempotency-Key.
 */
export function DebtDialog({
  open,
  onOpenChange,
  debt,
  direction,
  prefill,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  debt?: Debt;
  /** Preselected type when recording. */
  direction?: DebtDirection;
  /** Starting values for a new debt (the loan calculator's plan). Nothing is saved until Save. */
  prefill?: DebtPrefill;
  onCreated?: (debt: Debt) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {open ? (
          <DebtForm
            debt={debt}
            direction={direction}
            prefill={prefill}
            onDone={(saved) => {
              onOpenChange(false);
              if (!debt) onCreated?.(saved);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export interface DebtPrefill {
  /** Minor units. */
  amount: string;
  dueDate: string;
}

function DebtForm({
  debt,
  direction: preset,
  prefill,
  onDone,
}: {
  debt?: Debt;
  direction?: DebtDirection;
  prefill?: DebtPrefill;
  onDone: (saved: Debt) => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const lookups = useLookups();
  const today = todayDhaka();
  const last = useRef<{ body: string; key: string } | null>(null);

  const [direction, setDirection] = useState<DebtDirection>(
    debt?.direction ?? preset ?? 'borrowed',
  );
  const [name, setName] = useState(debt?.name ?? '');
  const [counterparty, setCounterparty] = useState(debt?.counterparty ?? '');
  const [opening, setOpening] = useState<DebtOpening>('moved');
  const [amount, setAmount] = useState(prefill ? amountInputValue(prefill.amount, locale) : '');
  const [accountId, setAccountId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [dueDate, setDueDate] = useState(debt?.dueDate ?? prefill?.dueDate ?? '');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  // Cash, bank, wallet and savings accounts: never a card or another liability.
  const accounts = lookups.accounts.filter((a) => !a.archived && !isLiabilityType(a.type));

  const save = useMutation({
    mutationFn: (body: CreateDebt | UpdateDebt) => {
      if (debt) {
        return api<Debt>(`/workspaces/${workspace.id}/debts/${debt.id}`, {
          method: 'PATCH',
          json: body,
        });
      }
      const serialized = JSON.stringify(body);
      if (last.current?.body !== serialized) {
        last.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<Debt>(`/workspaces/${workspace.id}/debts`, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': last.current.key },
      });
    },
    onSuccess: async (saved) => {
      // A new debt moves money (balances, net worth); an edit only changes the list.
      await qc.invalidateQueries({
        queryKey: debt ? keys.debts(workspace.id) : keys.finance(workspace.id),
      });
      onDone(saved);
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
    if (!name.trim()) next.name = tr('debt.form.nameRequired');
    if (!counterparty.trim()) next.counterparty = tr('debt.form.counterpartyRequired');
    const start = debt?.startDate ?? startDate;
    if (dueDate && dueDate < start) next.dueDate = tr('debt.form.dueBeforeStart');
    if (debt) {
      setErrors(next);
      if (Object.keys(next).length) return;
      save.mutate({
        name: name.trim(),
        counterparty: counterparty.trim(),
        dueDate: dueDate || null,
      });
      return;
    }
    const minor = parseTransactionAmount(amount);
    if (minor === null) next.amount = tr('debt.form.invalidAmount');
    if (opening === 'moved' && !accountId) next.accountId = tr('debt.form.required');
    if (!startDate || startDate > today) next.startDate = tr('debt.form.futureDate');
    setErrors(next);
    if (minor === null || Object.keys(next).length) return;
    save.mutate({
      direction,
      name: name.trim(),
      counterparty: counterparty.trim(),
      amount: minor,
      opening,
      ...(opening === 'moved' ? { accountId } : {}),
      startDate,
      dueDate: dueDate || null,
      ...(note.trim() ? { note: note.trim() } : {}),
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
        <DialogTitle>{tr(debt ? 'debt.form.editTitle' : 'debt.form.createTitle')}</DialogTitle>
        <DialogDescription>{tr('debt.form.subtitle')}</DialogDescription>
      </div>

      {debt ? null : (
        <Label>
          {tr('debt.form.direction')}
          <Select
            value={direction}
            onChange={(e) => edit(() => setDirection(e.target.value as DebtDirection))}
          >
            <option value="borrowed">{tr('debt.title.borrowed')}</option>
            <option value="lent">{tr('debt.title.lent')}</option>
          </Select>
        </Label>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('debt.form.name')}
          <Input
            autoFocus
            maxLength={120}
            autoComplete="off"
            placeholder={tr('debt.form.namePlaceholder')}
            value={name}
            aria-invalid={Boolean(errors.name)}
            onChange={(e) => edit(() => setName(e.target.value))}
          />
          <FieldError>{errors.name}</FieldError>
        </Label>
        <Label>
          {tr('debt.form.counterparty')}
          <Input
            maxLength={120}
            autoComplete="off"
            value={counterparty}
            aria-invalid={Boolean(errors.counterparty)}
            onChange={(e) => edit(() => setCounterparty(e.target.value))}
          />
          <FieldError>{errors.counterparty}</FieldError>
        </Label>
      </div>

      {debt ? null : (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">{tr('debt.form.opening')}</legend>
            {(['moved', 'existing'] as const).map((o) => (
              <label
                key={o}
                className="flex cursor-pointer items-start gap-2 rounded-md border border-line p-3 text-sm has-checked:border-primary"
              >
                <input
                  type="radio"
                  name="opening"
                  value={o}
                  checked={opening === o}
                  onChange={() => edit(() => setOpening(o))}
                  className="mt-0.5"
                />
                <span className="grid gap-0.5">
                  <span className="font-semibold">{tr(`debt.form.opening.${o}`)}</span>
                  <span className="text-xs text-muted-foreground">
                    {tr(
                      o === 'existing'
                        ? 'debt.form.opening.existingHint'
                        : `debt.form.opening.movedHint.${direction}`,
                    )}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Label>
              {tr(opening === 'existing' ? 'debt.form.amountExisting' : 'debt.form.amount')}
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
            {opening === 'moved' ? (
              <Label>
                {tr(`debt.form.account.${direction}`)}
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
            ) : null}
          </div>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {debt ? null : (
          <Label>
            {tr('debt.form.startDate')}
            <Input
              type="date"
              max={today}
              value={startDate}
              aria-invalid={Boolean(errors.startDate)}
              onChange={(e) => edit(() => setStartDate(e.target.value))}
            />
            <FieldError>{errors.startDate}</FieldError>
          </Label>
        )}
        <Label>
          {tr('debt.form.dueDate')}
          <Input
            type="date"
            min={debt?.startDate ?? startDate}
            value={dueDate}
            aria-invalid={Boolean(errors.dueDate)}
            onChange={(e) => edit(() => setDueDate(e.target.value))}
          />
          <FieldError>{errors.dueDate}</FieldError>
        </Label>
      </div>

      {debt ? null : (
        <Label>
          {tr('debt.form.note')}
          <Input
            maxLength={1000}
            autoComplete="off"
            value={note}
            onChange={(e) => edit(() => setNote(e.target.value))}
          />
        </Label>
      )}

      <FieldError>{serverError}</FieldError>

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : debt ? 'debt.form.save' : 'debt.form.record')}
        </Button>
      </div>
    </form>
  );
}
