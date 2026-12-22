'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BellOff, CalendarClock, HandCoins, PieChart, Repeat } from 'lucide-react';
import Link from 'next/link';
import type { Notification, NotificationList } from '@ajkerhisab/contracts';
import { formatMonth } from '@ajkerhisab/i18n';
import { Badge, Button, Card, cn } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import { formatBdt } from '@/lib/money';
import { keys, useNotifications } from '@/lib/queries';
import { useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, LoadingCards, PageHeader } from '../states';

/** In-app reminders (FR-NOTIF-001): live from your data, marked read per member. */
export function NotificationsPage() {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const list = useNotifications(workspace.id);
  const url = `/workspaces/${workspace.id}/notifications`;
  const markRead = useMutation({
    mutationFn: (keysToMark: string[] | null) =>
      api<NotificationList>(keysToMark ? `${url}/read` : `${url}/read-all`, {
        method: 'POST',
        json: keysToMark ? { keys: keysToMark } : {},
      }),
    onSuccess: (data) => qc.setQueryData(keys.notifications(workspace.id), data),
  });
  const money = (minor: string) => formatBdt(minor, locale);

  const view = (n: Notification) => {
    switch (n.kind) {
      case 'bill_overdue':
        return {
          icon: AlertTriangle,
          urgent: true,
          title: tr('notifications.billOverdue', { name: n.name }),
          detail: tr('notifications.billDetail', {
            amount: money(n.amount),
            date: formatDay(n.date),
          }),
          href: '/bills',
          action: tr('notifications.openBills'),
        };
      case 'bill_due':
        return {
          icon: CalendarClock,
          urgent: false,
          title: tr('notifications.billDue', { name: n.name }),
          detail: tr('notifications.billDetail', {
            amount: money(n.amount),
            date: formatDay(n.date),
          }),
          href: '/bills',
          action: tr('notifications.openBills'),
        };
      case 'recurring_due':
        return {
          icon: Repeat,
          urgent: false,
          title: tr(
            n.recurringKind === 'income'
              ? 'notifications.recurringIncome'
              : 'notifications.recurringExpense',
            { name: n.name },
          ),
          detail:
            n.dueCount > 1
              ? tr('notifications.recurringDetailMany', {
                  amount: money(n.amount),
                  date: formatDay(n.date),
                  count: String(n.dueCount),
                })
              : tr('notifications.recurringDetail', {
                  amount: money(n.amount),
                  date: formatDay(n.date),
                }),
          href: '/transactions/recurring',
          action: tr('notifications.openRecurring'),
        };
      case 'debt_overdue':
        return {
          icon: HandCoins,
          urgent: n.direction === 'borrowed',
          title: tr(
            n.direction === 'borrowed' ? 'notifications.debtOwe' : 'notifications.debtOwed',
            { name: n.name },
          ),
          detail: tr('notifications.debtDetail', {
            amount: money(n.amount),
            date: formatDay(n.date),
          }),
          href: n.direction === 'borrowed' ? '/debt/borrowed' : '/debt/lent',
          action: tr('notifications.openDebts'),
        };
      case 'budget_over':
        return {
          icon: PieChart,
          urgent: false,
          title:
            n.name === null
              ? tr('notifications.budgetOverall', { month: formatMonth(n.month, locale) })
              : tr('notifications.budgetCategory', {
                  name: n.name,
                  month: formatMonth(n.month, locale),
                }),
          detail: tr('notifications.budgetDetail', {
            spent: money(n.spent),
            limit: money(n.limit),
          }),
          href: '/budgets',
          action: tr('notifications.openBudgets'),
        };
    }
  };

  const items = list.data?.notifications ?? [];
  const unread = list.data?.unreadCount ?? 0;

  return (
    <>
      <PageHeader
        title={tr('notifications.title')}
        subtitle={tr('notifications.subtitle')}
        actions={
          unread > 0 ? (
            <Button
              variant="secondary"
              disabled={markRead.isPending}
              onClick={() => markRead.mutate(null)}
            >
              {tr('notifications.markAll')}
            </Button>
          ) : null
        }
      />
      {list.isPending ? (
        <LoadingCards count={2} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <Card className="grid justify-items-start gap-2">
          <BellOff aria-hidden className="size-8 text-subtle" />
          <p className="font-semibold">{tr('notifications.emptyTitle')}</p>
          <p className="text-sm text-muted-foreground">{tr('notifications.emptyBody')}</p>
        </Card>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-line" aria-label={tr('notifications.title')}>
            {items.map((n) => {
              const v = view(n);
              const Icon = v.icon;
              return (
                <li
                  key={n.key}
                  className={cn(
                    'flex flex-wrap items-start gap-x-3 gap-y-2 px-5 py-4',
                    n.read && 'opacity-70',
                  )}
                >
                  <Icon
                    aria-hidden
                    className={cn(
                      'mt-0.5 size-5 shrink-0',
                      v.urgent ? 'text-warning' : 'text-muted-foreground',
                    )}
                  />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {v.title}
                      {n.read ? null : <Badge tone="success">{tr('notifications.new')}</Badge>}
                    </p>
                    <p className="text-sm text-muted-foreground">{v.detail}</p>
                  </div>
                  <div className="flex basis-full items-center gap-1 pl-6 sm:basis-auto sm:shrink-0 sm:pl-0">
                    <Link
                      href={v.href}
                      className="rounded-md px-2 py-1 text-sm font-semibold underline-offset-4 hover:underline"
                      onClick={() => {
                        if (!n.read) markRead.mutate([n.key]);
                      }}
                    >
                      {v.action}
                    </Link>
                    {n.read ? null : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={markRead.isPending}
                        aria-label={tr('notifications.markReadOne', { title: v.title })}
                        onClick={() => markRead.mutate([n.key])}
                      >
                        {tr('notifications.markRead')}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
