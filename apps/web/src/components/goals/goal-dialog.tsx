'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import type { CreateGoal, Goal, UpdateGoal } from '@ajkerhisab/contracts';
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
import { keys, newIdempotencyKey, useAccounts } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';

type Errors = {
  name?: string;
  target?: string;
  targetDate?: string;
  account?: string;
  initial?: string;
};

/** Create a savings goal (with an optional amount already set aside) or edit one's details. */
export function GoalDialog({
  open,
  onOpenChange,
  goal,
  prefill,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing. */
  goal?: Goal;
  /** Starting values for a new goal (the savings calculator's plan). Nothing is saved until Save. */
  prefill?: GoalPrefill;
  onCreated?: (goal: Goal) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {open ? (
          <GoalForm
            goal={goal}
            prefill={prefill}
            onDone={(saved) => {
              onOpenChange(false);
              if (!goal) onCreated?.(saved);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export interface GoalPrefill {
  /** Minor units. */
  target: string;
  targetDate: string;
  linkedAccountId: string | null;
}

function GoalForm({
  goal,
  prefill,
  onDone,
}: {
  goal?: Goal;
  prefill?: GoalPrefill;
  onDone: (saved: Goal) => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const accounts = useAccounts(workspace.id);
  const today = todayDhaka();
  const editing = Boolean(goal);
  const lastCreate = useRef<{ body: string; key: string } | null>(null);

  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(
    goal
      ? amountInputValue(goal.target, locale)
      : prefill
        ? amountInputValue(prefill.target, locale)
        : '',
  );
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? prefill?.targetDate ?? '');
  const [account, setAccount] = useState(goal?.linkedAccountId ?? prefill?.linkedAccountId ?? '');
  const [initial, setInitial] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  // Active cash, bank, wallet and savings accounts; the current link stays listed if archived.
  const choices = (accounts.data?.accounts ?? []).filter(
    (a) => a.class === 'asset' && (!a.archived || a.id === goal?.linkedAccountId),
  );

  const save = useMutation({
    mutationFn: (body: CreateGoal | UpdateGoal) => {
      if (goal) {
        return api<Goal>(`/workspaces/${workspace.id}/goals/${goal.id}`, {
          method: 'PATCH',
          json: body,
        });
      }
      // Same form → same key, so a retry after a dropped connection creates one goal.
      const serialized = JSON.stringify(body);
      if (lastCreate.current?.body !== serialized) {
        lastCreate.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<Goal>(`/workspaces/${workspace.id}/goals`, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': lastCreate.current.key },
      });
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: keys.goals(workspace.id) });
      onDone(saved);
    },
    onError: (error) => {
      if (!(error instanceof ApiRequestError)) return;
      if (error.code === 'target_date_past') setErrors({ targetDate: tr('goals.form.pastDate') });
    },
  });

  const edit = (apply: () => void) => {
    apply();
    setErrors({});
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    const targetMinor = parseTransactionAmount(target);
    const initialMinor = initial.trim() ? parseTransactionAmount(initial) : undefined;
    if (!name.trim()) next.name = tr('goals.form.nameRequired');
    if (targetMinor === null) next.target = tr('goals.form.invalidAmount');
    if (initialMinor === null) next.initial = tr('goals.form.invalidAmount');
    if (targetDate && targetDate < today && targetDate !== goal?.targetDate) {
      next.targetDate = tr('goals.form.pastDate');
    }
    setErrors(next);
    if (Object.keys(next).length || targetMinor === null || initialMinor === null) return;
    const details = {
      name: name.trim(),
      target: targetMinor,
      targetDate: targetDate || null,
      linkedAccountId: account || null,
    };
    save.mutate(
      goal ? details : { ...details, ...(initialMinor ? { initialAmount: initialMinor } : {}) },
    );
  };

  const handled = save.error instanceof ApiRequestError && save.error.code === 'target_date_past';
  const serverError =
    save.error && !handled
      ? tr(
          save.error instanceof ApiRequestError && save.error.status === 0
            ? 'common.offline'
            : 'common.error',
        )
      : null;

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>{tr(editing ? 'goals.form.editTitle' : 'goals.form.createTitle')}</DialogTitle>
        <DialogDescription>{tr('goals.form.subtitle')}</DialogDescription>
      </div>

      <Label>
        {tr('goals.form.name')}
        <Input
          autoFocus
          maxLength={80}
          autoComplete="off"
          placeholder={tr('goals.form.namePlaceholder')}
          value={name}
          aria-invalid={Boolean(errors.name)}
          onChange={(e) => edit(() => setName(e.target.value))}
        />
        <FieldError>{errors.name}</FieldError>
      </Label>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('goals.form.target')}
          <Input
            inputMode="decimal"
            placeholder={tr('common.amountPlaceholder')}
            autoComplete="off"
            value={target}
            aria-invalid={Boolean(errors.target)}
            onChange={(e) => edit(() => setTarget(e.target.value))}
          />
          <FieldError>{errors.target}</FieldError>
        </Label>
        <Label>
          {tr('goals.form.targetDate')}
          <Input
            type="date"
            min={today}
            value={targetDate}
            aria-invalid={Boolean(errors.targetDate)}
            onChange={(e) => edit(() => setTargetDate(e.target.value))}
          />
          <FieldError>{errors.targetDate}</FieldError>
        </Label>
      </div>

      <Label>
        {tr('goals.form.account')}
        <Select value={account} onChange={(e) => edit(() => setAccount(e.target.value))}>
          <option value="">{tr('goals.form.noAccount')}</option>
          {choices.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <span className="text-xs font-normal text-muted-foreground">
          {tr('goals.form.accountHint')}
        </span>
      </Label>

      {editing ? null : (
        <Label>
          {tr('goals.form.initial')}
          <Input
            inputMode="decimal"
            placeholder={tr('common.amountPlaceholder')}
            autoComplete="off"
            value={initial}
            aria-invalid={Boolean(errors.initial)}
            onChange={(e) => edit(() => setInitial(e.target.value))}
          />
          <FieldError>{errors.initial}</FieldError>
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
          {tr(save.isPending ? 'common.saving' : 'goals.form.save')}
        </Button>
      </div>
    </form>
  );
}
