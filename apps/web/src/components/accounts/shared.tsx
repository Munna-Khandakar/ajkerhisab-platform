'use client';

import {
  Briefcase,
  CreditCard,
  HandCoins,
  Landmark,
  PiggyBank,
  ShieldCheck,
  Smartphone,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { AccountType } from '@ajkerhisab/contracts';
import { formatDate, toDhakaDateString } from '@ajkerhisab/i18n';
import { cn } from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { useWorkspaceDetail } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';

export const accountIcons: Record<AccountType, LucideIcon> = {
  cash: Wallet,
  bank: Landmark,
  bkash: Smartphone,
  nagad: Smartphone,
  rocket: Smartphone,
  mobile_wallet: Smartphone,
  savings: PiggyBank,
  other_asset: Briefcase,
  credit_card: CreditCard,
  other_liability: HandCoins,
};

export function AccountIcon({ type, className }: { type: AccountType; className?: string }) {
  const Icon = accountIcons[type];
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-md bg-accent text-success',
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

/** A BDT amount from the API (minor-unit string), localized. */
export function Money({ minor, className }: { minor: string; className?: string }) {
  const locale = useLocale();
  return <span className={cn('tabular-nums', className)}>{formatBdt(minor, locale)}</span>;
}

/** Whether the signed-in member may record or change financial data in this workspace. */
export function useCanWriteFinance(): boolean {
  const { workspace } = useSession();
  const detail = useWorkspaceDetail(workspace.id);
  return detail.data?.permissions.includes('finance.write') ?? false;
}

export const todayDhaka = () => toDhakaDateString(new Date());

/** A calendar date (YYYY-MM-DD, Asia/Dhaka) for display. */
export function useFormatDay() {
  const locale = useLocale();
  return (day: string) => formatDate(new Date(`${day}T12:00:00+06:00`), locale);
}

export function ManualTrackingNote() {
  const tr = useT();
  return (
    <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
      <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
      {tr('accounts.manualNote')}
    </p>
  );
}
