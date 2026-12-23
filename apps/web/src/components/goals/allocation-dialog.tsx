'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import type { CreateAllocation, Goal } from '@ajkerhisab/contracts';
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
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt, parseTransactionAmount } from '@/lib/money';
import { keys, newIdempotencyKey } from '@/lib/queries';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';

export type AllocationType = CreateAllocation['type'];

/** Record money set aside for a goal, or released from it. Nothing moves between accounts. */
export function AllocationDialog({
  target,
  onClose,
}: {
  target: { goal: Goal; type: AllocationType } | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {target ? <AllocationForm goal={target.goal} type={target.type} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

const FIELD_ERRORS: Record<string, { field: 'amount' | 'date'; message: MessageKey }> = {
  insufficient_savings: { field: 'amount', message: 'goals.allocation.tooMuchOnDate' },
  future_date: { field: 'date', message: 'goals.allocation.futureDate' },
};

function AllocationForm({
  goal,
  type,
  onDone,
}: {
  goal: Goal;
  type: AllocationType;
  onDone: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const today = todayDhaka();
  const last = useRef<{ body: string; key: string } | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({});

  const save = useMutation({
    mutationFn: (body: CreateAllocation) => {
      // Same entry → same key, so a retry after a dropped connection counts it once.
      const serialized = JSON.stringify(body);
      if (last.current?.body !== serialized) {
        last.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<Goal>(`/workspaces/${workspace.id}/goals/${goal.id}/allocations`, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': last.current.key },
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.goals(workspace.id) });
      onDone();
    },
    onError: (error) => {
      const known = error instanceof ApiRequestError ? FIELD_ERRORS[error.code ?? ''] : undefined;
      if (known) setErrors({ [known.field]: tr(known.message) });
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
    if (minor === null) next.amount = tr('goals.form.invalidAmount');
    else if (type === 'withdraw' && BigInt(minor) > BigInt(goal.saved)) {
      next.amount = tr('goals.allocation.tooMuch');
    }
    if (!date || date > today) next.date = tr('goals.allocation.futureDate');
    setErrors(next);
    if (minor === null || Object.keys(next).length) return;
    save.mutate({ type, amount: minor, date, ...(note.trim() ? { note: note.trim() } : {}) });
  };

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const serverError =
    save.error && !(code && FIELD_ERRORS[code])
      ? tr(
          code === 'goal_not_active'
            ? 'goals.allocation.notActive'
            : save.error instanceof ApiRequestError && save.error.status === 0
              ? 'common.offline'
              : 'common.error',
        )
      : null;

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>
          {tr(type === 'add' ? 'goals.allocation.addTitle' : 'goals.allocation.withdrawTitle')}
        </DialogTitle>
        <DialogDescription>
          {tr('goals.allocation.subtitle', {
            name: goal.name,
            saved: formatBdt(goal.saved, locale),
          })}
        </DialogDescription>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Label>
          {tr('goals.allocation.amount')}
          <Input
            autoFocus
            inputMode="decimal"
            placeholder={tr('common.amountPlaceholder')}
            autoComplete="off"
            value={amount}
            aria-invalid={Boolean(errors.amount)}
            onChange={(e) => edit(() => setAmount(e.target.value))}
          />
          <FieldError>{errors.amount}</FieldError>
        </Label>
        <Label>
          {tr('goals.allocation.date')}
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
        {tr('goals.allocation.note')}
        <Input
          maxLength={200}
          autoComplete="off"
          value={note}
          onChange={(e) => edit(() => setNote(e.target.value))}
        />
      </Label>
      <p className="text-xs text-muted-foreground">{tr('goals.allocation.virtual')}</p>

      <FieldError>{serverError}</FieldError>

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {tr(save.isPending ? 'common.saving' : 'goals.allocation.save')}
        </Button>
      </div>
    </form>
  );
}
