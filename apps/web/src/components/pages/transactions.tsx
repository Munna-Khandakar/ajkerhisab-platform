'use client';

import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Plus,
  Split,
  Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { isMovementKind, type Transaction, type TransactionKind } from '@ajkerhisab/contracts';
import type { MessageKey } from '@ajkerhisab/i18n';
import { Badge, Button, Card, CardDescription, cn, Input } from '@ajkerhisab/ui';
import { useTransactions, type TransactionFilter } from '@/lib/queries';
import { Money, todayDhaka, useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useT } from '../i18n-provider';
import { Swatch } from '../organize/shared';
import { ErrorState, LoadingCards, PageHeader } from '../states';
import { useLookups, type Lookups } from '../transactions/lookups';
import { TransactionFilters, useTransactionFilters } from '../transactions/transaction-filters';
import { useTransactionDialogs } from '../transactions/transaction-dialogs';

/** Shift a YYYY-MM month by whole months (calendar arithmetic, no time zones involved). */
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Last day of a YYYY-MM month, as YYYY-MM-DD. */
function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** The dates listed: one month, every date, or an inclusive range (either end may be blank). */
type Period =
  { kind: 'month'; month: string } | { kind: 'all' } | { kind: 'range'; from: string; to: string };

export type TransactionsView = 'all' | 'income' | 'expense' | 'transfer' | 'movements';

const VIEWS: Record<
  TransactionsView,
  {
    kinds?: TransactionKind[];
    title: MessageKey;
    subtitle: MessageKey;
    create: TransactionKind;
    add: MessageKey;
    /** Offer "Split expense" next to the add button. */
    split?: boolean;
  }
> = {
  all: {
    title: 'transactions.title',
    subtitle: 'transactions.subtitle',
    create: 'expense',
    add: 'transactions.add',
    split: true,
  },
  income: {
    kinds: ['income'],
    title: 'transactions.title.income',
    subtitle: 'transactions.subtitle',
    create: 'income',
    add: 'transactions.add',
  },
  expense: {
    // Refunds reduce spending, so they belong with expenses.
    kinds: ['expense', 'refund'],
    title: 'transactions.title.expense',
    subtitle: 'transactions.subtitle',
    create: 'expense',
    add: 'transactions.add',
    split: true,
  },
  transfer: {
    kinds: ['transfer'],
    title: 'transactions.title.transfer',
    subtitle: 'transactions.subtitle.movements',
    create: 'transfer',
    add: 'transactions.addTransfer',
  },
  /** Account transfers: transfers and card payments together. */
  movements: {
    kinds: ['transfer', 'card_payment'],
    title: 'nav.accounts.transfers',
    subtitle: 'transactions.subtitle.movements',
    create: 'transfer',
    add: 'transactions.addTransfer',
  },
};

export function TransactionsPage({ view = 'all' }: { view?: TransactionsView }) {
  const { kinds, title, subtitle, create, add: addLabel, split } = VIEWS[view];
  const tr = useT();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const dialogs = useTransactionDialogs();
  const today = todayDhaka();
  const thisMonth = today.slice(0, 7);
  const [period, setPeriod] = useState<Period>({ kind: 'month', month: thisMonth });
  const month = period.kind === 'month' ? period.month : null;
  const setMonth = (m: string | null) =>
    setPeriod(m ? { kind: 'month', month: m } : { kind: 'all' });
  const search = useTransactionFilters();
  const { q, accountId, categoryId, payeeId, tagId } = search.filters;
  const filter: TransactionFilter = {
    kinds,
    ...(period.kind === 'month' ? { month: period.month } : {}),
    ...(period.kind === 'range' ? { from: period.from, to: period.to } : {}),
    ...(q ? { q } : {}),
    ...(accountId ? { accountId } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(payeeId ? { payeeId } : {}),
    ...(tagId ? { tagId } : {}),
  };
  const list = useTransactions(workspace.id, filter);
  const lookups = useLookups();
  const rows = list.data?.pages.flatMap((p) => p.transactions) ?? [];

  const add = canWrite ? (
    <div className="flex flex-wrap gap-2">
      {split ? (
        <Button onClick={() => dialogs.openCreate('expense', { split: true })}>
          <Split />
          {tr('transactions.splitExpense')}
        </Button>
      ) : null}
      <Button variant="primary" onClick={() => dialogs.openCreate(create)}>
        <Plus />
        {tr(addLabel)}
      </Button>
    </div>
  ) : null;

  return (
    <>
      <PageHeader title={tr(title)} subtitle={tr(subtitle)} actions={add} />
      <div
        className="mb-4 flex flex-wrap items-center gap-2"
        role="group"
        aria-label={tr('transactions.period')}
      >
        {period.kind === 'range' ? (
          <>
            <Input
              type="date"
              aria-label={tr('transactions.from')}
              className="w-auto"
              value={period.from}
              max={period.to || today}
              onChange={(e) => {
                const from = e.target.value;
                setPeriod({
                  kind: 'range',
                  from,
                  to: from && period.to && period.to < from ? from : period.to,
                });
              }}
            />
            <span aria-hidden className="text-muted-foreground">
              –
            </span>
            <Input
              type="date"
              aria-label={tr('transactions.to')}
              className="w-auto"
              value={period.to}
              min={period.from || undefined}
              max={today}
              onChange={(e) => {
                const to = e.target.value;
                setPeriod({
                  kind: 'range',
                  from: to && period.from && period.from > to ? to : period.from,
                  to,
                });
              }}
            />
          </>
        ) : (
          <>
            <Button
              size="icon"
              variant="secondary"
              aria-label={tr('transactions.prevMonth')}
              onClick={() => setMonth(shiftMonth(month ?? thisMonth, -1))}
            >
              <ChevronLeft />
            </Button>
            <Input
              type="month"
              aria-label={tr('transactions.month')}
              className="w-auto"
              value={month ?? ''}
              max={thisMonth}
              onChange={(e) => setMonth(e.target.value || null)}
            />
            <Button
              size="icon"
              variant="secondary"
              aria-label={tr('transactions.nextMonth')}
              disabled={month !== null && month >= thisMonth}
              onClick={() => setMonth(shiftMonth(month ?? thisMonth, 1))}
            >
              <ChevronRight />
            </Button>
          </>
        )}
        <Button
          variant={month === thisMonth ? 'secondary' : 'ghost'}
          aria-pressed={month === thisMonth}
          onClick={() => setMonth(thisMonth)}
        >
          {tr('transactions.thisMonth')}
        </Button>
        <Button
          variant={month === null ? 'secondary' : 'ghost'}
          aria-pressed={month === null}
          onClick={() => setMonth(null)}
        >
          {tr('transactions.allDates')}
        </Button>
        <Button
          variant={period.kind === 'range' ? 'secondary' : 'ghost'}
          aria-pressed={period.kind === 'range'}
          onClick={() => {
            if (period.kind === 'range') return;
            const m = month ?? thisMonth;
            setPeriod({
              kind: 'range',
              from: `${m}-01`,
              to: m === thisMonth ? today : monthEnd(m),
            });
          }}
        >
          {tr('transactions.customRange')}
        </Button>
      </div>
      <TransactionFilters state={search} kinds={kinds} lookups={lookups} />
      {list.isPending || lookups.isPending ? (
        <LoadingCards count={2} />
      ) : list.isError || lookups.isError ? (
        <ErrorState
          error={list.error ?? lookups.error}
          onRetry={() => void Promise.all([list.refetch(), lookups.refetch()])}
        />
      ) : rows.length === 0 && search.active ? (
        <Card className="grid justify-items-start gap-3">
          <CardDescription>{tr('transactions.noMatches')}</CardDescription>
          <Button onClick={search.clear}>{tr('transactions.clearFilters')}</Button>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="grid justify-items-start gap-3">
          <CardDescription>
            {tr(period.kind === 'all' ? 'transactions.emptyAll' : 'transactions.empty')}
          </CardDescription>
          {add}
        </Card>
      ) : (
        <Card
          className={cn('p-2 transition-opacity sm:p-3', list.isPlaceholderData && 'opacity-60')}
          aria-busy={list.isPlaceholderData}
        >
          <ul className="grid divide-y divide-border">
            {rows.map((t) => (
              <TransactionRow
                key={t.id}
                transaction={t}
                lookups={lookups}
                onOpen={() => dialogs.openDetail(t.id)}
              />
            ))}
          </ul>
          {list.hasNextPage ? (
            <div className="flex justify-center pt-3">
              <Button
                variant="secondary"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {tr(list.isFetchingNextPage ? 'common.loading' : 'common.loadMore')}
              </Button>
            </div>
          ) : null}
        </Card>
      )}
    </>
  );
}

function TransactionRow({
  transaction: t,
  lookups,
  onOpen,
}: {
  transaction: Transaction;
  lookups: Lookups;
  onOpen: () => void;
}) {
  const tr = useT();
  const formatDay = useFormatDay();
  const category = t.categoryId ? lookups.category.get(t.categoryId) : undefined;
  const account = lookups.account.get(t.accountId);
  const movement = isMovementKind(t.kind);
  const refund = t.kind === 'refund';
  const reversed = t.status === 'reversed';
  const moneyIn = t.kind === 'income' || refund;
  return (
    <li className={cn(reversed && 'opacity-70')}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={tr('transactions.details', { name: t.description })}
        className="flex w-full items-center gap-3 rounded-md px-1 py-2.5 text-start outline-offset-2 hover:bg-muted/60 focus-visible:outline-3 focus-visible:outline-ring"
      >
        {movement || refund || t.splits.length ? (
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
          >
            {t.kind === 'card_payment' ? (
              <CreditCard className="size-4" />
            ) : movement ? (
              <ArrowLeftRight className="size-4" />
            ) : refund ? (
              <Undo2 className="size-4" />
            ) : (
              <Split className="size-4" />
            )}
          </span>
        ) : (
          <Swatch color={category?.color ?? '#9ca99d'} icon={category?.icon} />
        )}
        <span className="grid min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn('truncate font-semibold', reversed && 'line-through')}>
              {t.description}
            </span>
            {t.edited ? <Badge>{tr('transactions.edited')}</Badge> : null}
            {reversed ? <Badge>{tr('transactions.reversed')}</Badge> : null}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {movement
              ? `${tr(`transactions.kind.${t.kind}`)} · ${lookups.route(t.accountId, t.toAccountId)}`
              : `${refund ? `${tr('transactions.kind.refund')} · ` : ''}${
                  t.splits.length
                    ? tr('transactions.split', { count: t.splits.length })
                    : lookups.categoryLabel(t.categoryId)
                } · ${account?.name ?? '—'}`}{' '}
            · {formatDay(t.date)}
          </span>
        </span>
        <span
          className={cn(
            'shrink-0 font-bold whitespace-nowrap',
            reversed
              ? 'text-muted-foreground line-through'
              : moneyIn
                ? 'text-success'
                : 'text-foreground',
          )}
        >
          {moneyIn ? '+' : movement ? '' : '−'}
          <Money minor={t.amount} />
        </span>
      </button>
    </li>
  );
}
