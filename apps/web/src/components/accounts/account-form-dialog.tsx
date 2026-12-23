'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
  accountTypes,
  creatableAccountTypes,
  isLiabilityType,
  type Account,
  type AccountType,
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
  Select,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { amountInputValue, parseAmountInput } from '@/lib/money';
import { keys, newIdempotencyKey, useAccountGroups } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { todayDhaka } from './shared';

interface FormValues {
  name: string;
  type: AccountType;
  opening: string;
  openingDate: string;
  /** 'default' | 'none' | group id */
  group: string;
  institutionLabel: string;
}

/**
 * Add or edit an account. Create sends an Idempotency-Key: retrying the same submission (for
 * example after a dropped connection) can never create the account twice.
 */
const DEPOSIT_HINT_TYPES: readonly AccountType[] = ['bank', 'savings', 'other_asset'];

export function AccountFormDialog({
  open,
  onOpenChange,
  account,
  defaultType = 'cash',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing. */
  account?: Account;
  defaultType?: AccountType;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        {open ? (
          <AccountForm
            account={account}
            defaultType={defaultType}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AccountForm({
  account,
  defaultType,
  onDone,
}: {
  account?: Account;
  defaultType: AccountType;
  onDone: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const groups = useAccountGroups(workspace.id);
  const editing = Boolean(account);
  const today = todayDhaka();
  const lastAttempt = useRef<{ body: string; key: string } | null>(null);

  const form = useForm<FormValues>({
    defaultValues: {
      name: account?.name ?? '',
      type: account?.type ?? defaultType,
      opening: account ? amountInputValue(account.balance, locale) : '',
      openingDate: today,
      group: account ? (account.groupId ?? 'none') : 'default',
      institutionLabel: account?.institutionLabel ?? '',
    },
  });
  const type = useWatch({ control: form.control, name: 'type' });
  // Locked deposits (DPS, FDR, sanchayapatra) belong in Other asset: net worth, not liquid balance.
  const showDepositHint = !editing && DEPOSIT_HINT_TYPES.includes(type);
  const errors = form.formState.errors;

  const save = useMutation({
    mutationFn: async (v: FormValues) => {
      const groupId = v.group === 'default' ? undefined : v.group === 'none' ? null : v.group;
      if (account) {
        return api<Account>(`/workspaces/${workspace.id}/accounts/${account.id}`, {
          method: 'PATCH',
          json: {
            name: v.name.trim(),
            groupId,
            institutionLabel: v.institutionLabel.trim() || null,
          },
        });
      }
      const body = {
        name: v.name.trim(),
        type: v.type,
        openingBalance: parseAmountInput(v.opening) ?? '0',
        openingDate: v.openingDate,
        ...(groupId !== undefined ? { groupId } : {}),
        ...(v.institutionLabel.trim() ? { institutionLabel: v.institutionLabel.trim() } : {}),
      };
      // Same submission → same key (safe retry); changed form → new request, new key.
      const serialized = JSON.stringify(body);
      if (lastAttempt.current?.body !== serialized) {
        lastAttempt.current = { body: serialized, key: newIdempotencyKey() };
      }
      return api<Account>(`/workspaces/${workspace.id}/accounts`, {
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': lastAttempt.current.key },
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.finance(workspace.id) });
      onDone();
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === 'future_date') {
        form.setError('openingDate', { message: tr('accounts.form.futureDate') });
      }
    },
  });

  const onSubmit = form.handleSubmit((v) => {
    if (!editing && parseAmountInput(v.opening) === null) {
      form.setError('opening', { message: tr('accounts.form.invalidAmount') });
      return;
    }
    save.mutate(v);
  });

  const owed = isLiabilityType(type);
  const serverError =
    save.error && !(save.error instanceof ApiRequestError && save.error.code === 'future_date')
      ? tr(
          save.error instanceof ApiRequestError && save.error.status === 0
            ? 'common.offline'
            : 'common.error',
        )
      : null;

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="grid gap-4">
      <div className="grid gap-1">
        <DialogTitle>
          {tr(editing ? 'accounts.form.editTitle' : 'accounts.form.createTitle')}
        </DialogTitle>
        <DialogDescription>{tr('accounts.form.subtitle')}</DialogDescription>
      </div>

      <Label>
        {tr('accounts.form.name')}
        <Input
          autoFocus
          maxLength={80}
          placeholder={tr('accounts.form.namePlaceholder')}
          aria-invalid={Boolean(errors.name)}
          {...form.register('name', {
            validate: (v) => v.trim().length > 0 || tr('accounts.form.nameRequired'),
          })}
        />
        <FieldError>{errors.name?.message}</FieldError>
      </Label>

      <Label>
        {tr('accounts.form.type')}
        <Select
          disabled={editing}
          aria-describedby={
            [editing ? null : 'account-debt-hint', showDepositHint ? 'account-deposit-hint' : null]
              .filter(Boolean)
              .join(' ') || undefined
          }
          {...form.register('type')}
        >
          {/* An existing account may have a type no longer offered (Other liability). */}
          {(editing ? accountTypes : creatableAccountTypes).map((t) => (
            <option key={t} value={t}>
              {tr(`accounts.type.${t}`)}
            </option>
          ))}
        </Select>
      </Label>
      {editing ? null : (
        <p id="account-debt-hint" className="-mt-2 text-xs text-muted-foreground">
          {tr('accounts.form.debtHint')}{' '}
          <DialogClose asChild>
            <Link
              href="/debt"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              {tr('nav.debt')}
            </Link>
          </DialogClose>
        </p>
      )}
      {showDepositHint ? (
        <p id="account-deposit-hint" className="-mt-2 text-xs text-muted-foreground">
          {tr('accounts.form.depositHint')}
        </p>
      ) : null}

      {editing ? (
        <p className="text-xs text-muted-foreground">{tr('accounts.form.typeLocked')}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Label>
            {tr(owed ? 'accounts.form.openingOwed' : 'accounts.form.opening')}
            <Input
              inputMode="decimal"
              placeholder={tr('common.amountPlaceholder')}
              aria-invalid={Boolean(errors.opening)}
              aria-describedby="opening-hint"
              {...form.register('opening')}
            />
            <FieldError>{errors.opening?.message}</FieldError>
          </Label>
          <Label>
            {tr('accounts.form.openingDate')}
            <Input
              type="date"
              max={today}
              aria-invalid={Boolean(errors.openingDate)}
              {...form.register('openingDate', {
                validate: (v) => (v && v <= today) || tr('accounts.form.futureDate'),
              })}
            />
            <FieldError>{errors.openingDate?.message}</FieldError>
          </Label>
          <p id="opening-hint" className="text-xs text-muted-foreground sm:col-span-2">
            {tr('accounts.form.openingHint')}
          </p>
        </div>
      )}

      <Label>
        {tr('accounts.form.group')}
        <Select {...form.register('group')}>
          {!editing ? <option value="default">{tr('accounts.form.groupDefault')}</option> : null}
          <option value="none">{tr('accounts.ungrouped')}</option>
          {(groups.data ?? []).map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </Select>
      </Label>

      <Label>
        {tr('accounts.form.institution')}
        <Input maxLength={80} autoComplete="off" {...form.register('institutionLabel')} />
      </Label>

      <FieldError>{serverError}</FieldError>

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {tr('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null}
          {save.isPending
            ? tr('common.saving')
            : tr(editing ? 'common.save' : 'accounts.form.create')}
        </Button>
      </div>
    </form>
  );
}
