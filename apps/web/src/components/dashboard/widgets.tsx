'use client';

import { AlertTriangle, Lightbulb, TrendingDown } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { isMovementKind, type Insight } from '@ajkerhisab/contracts';
import { formatInteger, formatMonth, type MessageKey } from '@ajkerhisab/i18n';
import { Button, Card, CardDescription, CardTitle, cn, Skeleton } from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { shiftMonth } from '@/lib/report-period';
import {
  useBudgets,
  useCashflowReport,
  useInsights,
  usePayeeReport,
  useSpendingReport,
  useTransactions,
} from '@/lib/queries';
import { Money, todayDhaka, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { SpendingBars } from '../pages/reports';
import { BarChart } from '../reports/charts';
import { ErrorState } from '../states';
import { useLookups } from '../transactions/lookups';

/** A dashboard widget: a titled card labelled for assistive tech, with an optional link. */
export function WidgetCard({
  id,
  title,
  subtitle,
  more,
  className,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  more?: { href: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card
      role="region"
      className={cn('grid min-w-0 content-start gap-3', className)}
      aria-labelledby={`dash-${id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <CardTitle id={`dash-${id}`}>{title}</CardTitle>
          {subtitle ? <CardDescription>{subtitle}</CardDescription> : null}
        </div>
        {more ? (
          <Link
            href={more.href}
            className="shrink-0 text-sm font-semibold underline-offset-4 hover:underline"
          >
            {more.label}
          </Link>
        ) : null}
      </div>
      {children}
    </Card>
  );
}

const INSIGHTS_SHOWN = 5;

/** Fixed rules over this month's figures (FR-DASH-006): what needs attention, with links. */
export function InsightsWidget({ className }: { className?: string }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const insights = useInsights(workspace.id);
  const [all, setAll] = useState(false);
  const list = insights.data?.insights ?? [];
  const shown = all ? list : list.slice(0, INSIGHTS_SHOWN);
  const money = (minor: string) => formatBdt(minor, locale);

  const view = (i: Insight): { text: string; href: string } => {
    switch (i.rule) {
      case 'budget_pace':
        return {
          text: tr('dashboard.insight.budgetPace', {
            projected: money(i.projected),
            limit: money(i.limit),
          }),
          href: '/budgets',
        };
      case 'budget_over':
        return {
          text:
            i.name === null
              ? tr('dashboard.insight.overallOver', {
                  spent: money(i.spent),
                  limit: money(i.limit),
                })
              : tr('dashboard.insight.categoryOver', {
                  name: i.name,
                  spent: money(i.spent),
                  limit: money(i.limit),
                }),
          href: '/budgets',
        };
      case 'budget_near':
        return {
          text: tr('dashboard.insight.categoryNear', {
            name: i.name,
            percent: formatInteger(i.percent, locale),
          }),
          href: '/budgets',
        };
      case 'bills_overdue':
        return {
          text: tr('dashboard.insight.billsOverdue', {
            count: formatInteger(i.count, locale),
            amount: money(i.amount),
          }),
          href: '/bills',
        };
      case 'bills_due':
        return {
          text: tr('dashboard.insight.billsDue', {
            count: formatInteger(i.count, locale),
            amount: money(i.amount),
          }),
          href: '/bills',
        };
      case 'debts_overdue':
        return {
          text: tr(
            i.direction === 'borrowed'
              ? 'dashboard.insight.debtsOverdueOwe'
              : 'dashboard.insight.debtsOverdueOwed',
            { count: formatInteger(i.count, locale), amount: money(i.amount) },
          ),
          href: i.direction === 'borrowed' ? '/debt/borrowed' : '/debt/lent',
        };
      case 'spending_change':
        return {
          text: tr(
            i.direction === 'up'
              ? 'dashboard.insight.spendingUp'
              : 'dashboard.insight.spendingDown',
            {
              percent: formatInteger(i.percent, locale),
              day: formatInteger(i.day, locale),
              current: money(i.current),
              previous: money(i.previous),
            },
          ),
          href: '/reports/spending',
        };
      case 'goal_behind':
        return {
          text:
            i.monthlyPace === null
              ? tr('dashboard.insight.goalBehindNone', {
                  name: i.name,
                  needed: money(i.neededPerMonth),
                })
              : tr('dashboard.insight.goalBehind', {
                  name: i.name,
                  needed: money(i.neededPerMonth),
                  pace: money(i.monthlyPace),
                }),
          href: '/goals',
        };
      case 'goal_overdue':
        return {
          text: tr('dashboard.insight.goalOverdue', {
            name: i.name,
            remaining: money(i.remaining),
          }),
          href: '/goals',
        };
    }
  };

  const icon = {
    warning: <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />,
    info: <Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />,
    good: <TrendingDown aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />,
  } as const;

  return (
    <WidgetCard
      id="insights"
      title={tr('dashboard.widget.insights')}
      subtitle={tr('dashboard.insights.subtitle')}
      className={className}
    >
      {insights.isError ? (
        <ErrorState error={insights.error} onRetry={() => void insights.refetch()} />
      ) : !insights.data ? (
        <Skeleton className="h-12" />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.insights.empty')}</p>
      ) : (
        <>
          <ul className="grid gap-2">
            {shown.map((i, index) => {
              const { text, href } = view(i);
              return (
                <li key={`${i.rule}-${index}`}>
                  <Link
                    href={href}
                    className="flex items-start gap-2.5 rounded-lg bg-muted/60 px-3 py-2 text-sm underline-offset-4 hover:underline"
                  >
                    {icon[i.tone]}
                    <span className="sr-only">{tr(`dashboard.insights.tone.${i.tone}`)}: </span>
                    <span>{text}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {list.length > INSIGHTS_SHOWN ? (
            <Button
              variant="ghost"
              size="sm"
              className="justify-self-start"
              aria-expanded={all}
              onClick={() => setAll((v) => !v)}
            >
              {all
                ? tr('dashboard.insights.fewer')
                : tr('dashboard.insights.all', { count: formatInteger(list.length, locale) })}
            </Button>
          ) : null}
        </>
      )}
    </WidgetCard>
  );
}

/** Income and expenses over the six months to the chosen one. */
export function TrendWidget({ month }: { month: string }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const trend = useCashflowReport(workspace.id, { from: shiftMonth(month, -5), to: month });
  return (
    <WidgetCard
      id="trend"
      title={tr('dashboard.widget.trend')}
      subtitle={tr('reports.overview.trendHint', { month: formatMonth(month, locale) })}
      more={{ href: '/reports/cashflow', label: tr('dashboard.more') }}
    >
      {trend.isError ? (
        <ErrorState error={trend.error} onRetry={() => void trend.refetch()} />
      ) : !trend.data ? (
        <Skeleton className="h-48" />
      ) : (
        <BarChart
          withTable
          title={tr('dashboard.widget.trend')}
          months={trend.data.months.map((m) => m.month)}
          series={[
            {
              label: tr('reports.col.income'),
              color: 'var(--color-chart-in)',
              values: trend.data.months.map((m) => m.income),
            },
            {
              label: tr('reports.col.expenses'),
              color: 'var(--color-chart-out)',
              values: trend.data.months.map((m) => m.expenses),
            },
          ]}
        />
      )}
    </WidgetCard>
  );
}

/** The chosen month's largest spending categories. */
export function SpendingWidget({ month }: { month: string }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const spending = useSpendingReport(workspace.id, { from: month, to: month }, 'expense');
  const data = spending.data?.from === month ? spending.data : undefined;
  return (
    <WidgetCard
      id="spending"
      title={tr('dashboard.widget.spending')}
      subtitle={formatMonth(month, locale)}
      more={{ href: '/reports/spending', label: tr('dashboard.more') }}
    >
      {spending.isError ? (
        <ErrorState error={spending.error} onRetry={() => void spending.refetch()} />
      ) : !data ? (
        <Skeleton className="h-24" />
      ) : data.categories.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.spending.empty')}</p>
      ) : (
        <SpendingBars groups={data.categories} limit={5} />
      )}
    </WidgetCard>
  );
}

function Meter({ label, percent, tone }: { label: string; percent: number; tone: string }) {
  const locale = useLocale();
  return (
    <div className="grid gap-1.5 text-sm">
      <div className="flex justify-between gap-2">
        <span className="font-semibold">{label}</span>
        <span className="font-bold">{formatInteger(percent, locale)}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn('h-full rounded-full', tone)}
          style={{ width: `${Math.min(100, percent)}%` }}
        />
      </div>
    </div>
  );
}

/** The overall budget used against the share of the month gone: a comparison, not a forecast. */
export function PaceWidget({ month }: { month: string }) {
  const tr = useT();
  const { workspace } = useSession();
  const budgets = useBudgets(workspace.id, month);
  const data = budgets.data?.month === month ? budgets.data : undefined;
  const overall = data?.budgets.find((b) => b.categoryId === null);
  const today = todayDhaka();
  const days = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate();
  // Display only: whole percent of the month's days gone, rounded down.
  const elapsed =
    month < today.slice(0, 7) ? 100 : Math.floor((Number(today.slice(8, 10)) * 100) / days);
  return (
    <WidgetCard
      id="pace"
      title={tr('dashboard.widget.pace')}
      subtitle={tr('dashboard.pace.subtitle')}
      more={{ href: '/budgets', label: tr('dashboard.budgets.more') }}
    >
      {budgets.isError ? (
        <ErrorState error={budgets.error} onRetry={() => void budgets.refetch()} />
      ) : !data ? (
        <Skeleton className="h-20" />
      ) : !overall ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.pace.empty')}</p>
      ) : (
        <div className="grid gap-3">
          <Meter
            label={tr('dashboard.pace.used')}
            percent={overall.percentUsed}
            tone={overall.over ? 'bg-danger' : 'bg-chart-1'}
          />
          <Meter label={tr('dashboard.pace.elapsed')} percent={elapsed} tone="bg-subtle" />
          <p className="text-sm text-muted-foreground">
            {tr(overall.percentUsed > elapsed ? 'dashboard.pace.ahead' : 'dashboard.pace.onTrack')}
          </p>
        </div>
      )}
    </WidgetCard>
  );
}

/** The latest five transactions. */
export function RecentWidget() {
  const tr = useT();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const transactions = useTransactions(workspace.id, {});
  const lookups = useLookups();
  const shown = transactions.data?.pages[0]?.transactions.slice(0, 5) ?? [];
  return (
    <WidgetCard
      id="recent"
      title={tr('dashboard.widget.recent')}
      subtitle={tr('dashboard.recent.subtitle')}
      more={{ href: '/transactions', label: tr('dashboard.more') }}
    >
      {transactions.isError ? (
        <ErrorState error={transactions.error} onRetry={() => void transactions.refetch()} />
      ) : !transactions.data ? (
        <Skeleton className="h-24" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.recent.empty')}</p>
      ) : (
        <ul className="grid divide-y divide-line">
          {shown.map((t) => {
            const movement = isMovementKind(t.kind);
            const moneyIn = t.kind === 'income' || t.kind === 'refund';
            const reversed = t.status === 'reversed';
            const detail = movement
              ? lookups.route(t.accountId, t.toAccountId)
              : lookups.categoriesLabel(t);
            return (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="grid min-w-0">
                  <span className={cn('truncate font-semibold', reversed && 'line-through')}>
                    {t.description}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {detail} · {formatDay(t.date)}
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
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}

/** Where the chosen month's spending went, by payee. */
export function PayeesWidget({ month }: { month: string }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const report = usePayeeReport(workspace.id, { from: month, to: month });
  const data = report.data?.from === month ? report.data : undefined;
  const shown = (data?.payees ?? []).filter((p) => p.payeeId !== null).slice(0, 5);
  return (
    <WidgetCard
      id="payees"
      title={tr('dashboard.widget.payees')}
      subtitle={formatMonth(month, locale)}
      more={{ href: '/payees', label: tr('dashboard.payees.more') }}
    >
      {report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data ? (
        <Skeleton className="h-24" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.payees.empty')}</p>
      ) : (
        <ul className="grid divide-y divide-line">
          {shown.map((p) => (
            <li key={p.payeeId} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className={cn('truncate font-semibold', p.archived && 'text-muted-foreground')}>
                {p.name}
              </span>
              <span className="shrink-0 font-bold">
                <Money minor={p.amount} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

/** Names for the customise dialog, in the API's widget order. */
export const WIDGET_LABEL = {
  insights: 'dashboard.widget.insights',
  trend: 'dashboard.widget.trend',
  spending: 'dashboard.widget.spending',
  budgets: 'dashboard.budgets.title',
  pace: 'dashboard.widget.pace',
  accounts: 'dashboard.accounts.title',
  recent: 'dashboard.widget.recent',
  bills: 'dashboard.bills.title',
  goals: 'dashboard.savings.title',
  debts: 'dashboard.debts.title',
  recurring: 'dashboard.recurring.title',
  payees: 'dashboard.widget.payees',
} as const satisfies Record<string, MessageKey>;
