'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, SlidersHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { DashboardWidgetId, FinancialSummary, WorkspaceDetail } from '@ajkerhisab/contracts';
import { Badge, Button, Card, CardDescription, CardTitle, cn, Skeleton } from '@ajkerhisab/ui';
import { api } from '@/lib/client-api';
import {
  keys,
  useAccounts,
  useBills,
  useBudgets,
  useDashboardLayout,
  useDebts,
  useFeatures,
  useGoals,
  useRecurring,
  useSummary,
  useTransactions,
  useWorkspaceDetail,
} from '@/lib/queries';
import { AccountIcon, Money, todayDhaka, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { BillStatusBadge } from '../bills/shared';
import { BudgetProgress, useBudgetLabel } from '../budgets/shared';
import { GoalProgress } from '../goals/shared';
import { useT } from '../i18n-provider';
import { KpiGrid } from '../kpis';
import { MonthNav } from '../month-nav';
import { ErrorState, LoadingCards, PageHeader } from '../states';
import { CustomizeDialog } from '../dashboard/customize-dialog';
import {
  InsightsWidget,
  PaceWidget,
  PayeesWidget,
  RecentWidget,
  SpendingWidget,
  TrendWidget,
  WidgetCard,
} from '../dashboard/widgets';

export function Dashboard() {
  const tr = useT();
  const { me, workspace } = useSession();
  const detail = useWorkspaceDetail(workspace.id);
  const accounts = useAccounts(workspace.id);
  const transactions = useTransactions(workspace.id, {});
  const today = todayDhaka();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const summary = useSummary(workspace.id, month);
  const currentBudgets = useBudgets(workspace.id, thisMonth);
  const goals = useGoals(workspace.id);
  const features = useFeatures(workspace.id);
  const qc = useQueryClient();
  const dismiss = useMutation({
    mutationFn: () =>
      api<WorkspaceDetail>(`/workspaces/${workspace.id}`, {
        method: 'PATCH',
        json: { checklistDismissed: true },
      }),
    onSuccess: (data) => qc.setQueryData(keys.workspace(workspace.id), data),
  });

  const firstName = me.user.name.split(/\s+/)[0] || me.user.email;
  const checklist = [
    { key: 'dashboard.checklist.profile', done: true },
    { key: 'dashboard.checklist.goals', done: (detail.data?.settings.objectives.length ?? 0) > 0 },
    {
      key: 'dashboard.checklist.features',
      done: (features.data ?? []).some((f) => f.interested),
      href: '/features',
    },
    {
      key: 'dashboard.checklist.account',
      done: (accounts.data?.accounts.length ?? 0) > 0,
      href: '/accounts',
    },
    {
      key: 'dashboard.checklist.transaction',
      done: (transactions.data?.pages[0]?.transactions.length ?? 0) > 0,
      href: '/transactions',
    },
    {
      key: 'dashboard.checklist.budget',
      done:
        (currentBudgets.data?.budgets.length ?? 0) > 0 ||
        (currentBudgets.data?.previousMonthCount ?? 0) > 0,
      href: '/budgets',
    },
    {
      key: 'dashboard.checklist.goal',
      done: (goals.data?.goals.length ?? 0) + (goals.data?.archivedCount ?? 0) > 0,
      href: '/goals',
    },
  ] as const;
  const done = checklist.filter((c) => c.done).length;
  /** No accounts yet: guided actions only, no row of ৳0 figures (FR-DASH-005). */
  const hasAccounts = (accounts.data?.accounts.length ?? 0) > 0;
  const monthControls = hasAccounts ? (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label={tr('transactions.month')}
    >
      <MonthNav month={month} max={thisMonth} onChange={(m) => setMonth(m ?? thisMonth)} />
      <Button
        variant={month === thisMonth ? 'secondary' : 'ghost'}
        aria-pressed={month === thisMonth}
        onClick={() => setMonth(thisMonth)}
      >
        {tr('transactions.thisMonth')}
      </Button>
    </div>
  ) : null;

  const layout = useDashboardLayout(workspace.id);
  const [customizing, setCustomizing] = useState(false);
  const widget: Record<DashboardWidgetId, ReactNode> = {
    insights: <InsightsWidget />,
    trend: <TrendWidget month={month} />,
    spending: <SpendingWidget month={month} />,
    budgets: <BudgetsPanel month={month} />,
    pace: <PaceWidget month={month} />,
    accounts: <AccountsPanel accounts={accounts} />,
    recent: <RecentWidget />,
    bills: <BillsPanel />,
    goals: <GoalsPanel />,
    debts: <DebtsPanel />,
    recurring: <RecurringPanel />,
    payees: <PayeesWidget month={month} />,
  };
  const shown = layout.data?.widgets.filter((w) => w.visible) ?? [];

  return (
    <>
      <PageHeader
        title={tr('dashboard.greeting', { name: firstName })}
        subtitle={tr('dashboard.subtitle')}
        actions={
          hasAccounts ? (
            <div className="flex flex-wrap items-center gap-2">
              {monthControls}
              <Button
                variant="secondary"
                disabled={!layout.data}
                onClick={() => setCustomizing(true)}
              >
                <SlidersHorizontal />
                {tr('dashboard.customize.open')}
              </Button>
            </div>
          ) : null
        }
      />
      {hasAccounts ? (
        summary.isPending ? (
          <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : summary.isError ? (
          <div className="mb-6">
            <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
          </div>
        ) : (
          <SummaryKpis summary={summary.data} today={today} loading={summary.isPlaceholderData} />
        )
      ) : null}
      {detail.isPending ? (
        <LoadingCards count={2} />
      ) : detail.isError ? (
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {!detail.data.settings.checklistDismissed && (
            <Card
              role="region"
              className="grid content-start gap-4 lg:col-span-2"
              aria-labelledby="checklist-title"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle id="checklist-title">{tr('dashboard.checklist.title')}</CardTitle>
                  <CardDescription>
                    {tr('dashboard.checklist.subtitle', { done, total: checklist.length })}
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tr('dashboard.checklist.dismiss')}
                  onClick={() => dismiss.mutate()}
                  disabled={dismiss.isPending}
                >
                  <X />
                </Button>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={checklist.length}
                aria-valuenow={done}
              >
                <div
                  className="h-full rounded-full bg-brand-accent"
                  style={{ width: `${(done / checklist.length) * 100}%` }}
                />
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {checklist.map((item) => (
                  <li key={item.key} className="flex items-center gap-3 text-sm">
                    {item.done ? (
                      <CheckCircle2 aria-hidden className="size-5 text-success" />
                    ) : (
                      <Circle aria-hidden className="size-5 text-subtle" />
                    )}
                    {'href' in item ? (
                      <Link
                        href={item.href}
                        className="font-semibold underline-offset-4 hover:underline"
                      >
                        {tr(item.key)}
                      </Link>
                    ) : (
                      <span className={item.done ? 'text-muted-foreground line-through' : ''}>
                        {tr(item.key)}
                      </span>
                    )}
                    <span className="sr-only">{item.done ? '✓' : ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {accounts.isSuccess && !hasAccounts ? (
            <>
              <Card className="grid justify-items-start gap-3 lg:col-span-2">
                <CardTitle>{tr('dashboard.empty.title')}</CardTitle>
                <CardDescription className="max-w-2xl">
                  {tr('dashboard.empty.body')}
                </CardDescription>
                <Link
                  href="/accounts"
                  className="text-sm font-semibold underline-offset-4 hover:underline"
                >
                  {tr('dashboard.checklist.account')}
                </Link>
              </Card>
              <AccountsPanel accounts={accounts} />
            </>
          ) : !hasAccounts ? null : layout.isError ? (
            <div className="lg:col-span-2">
              <ErrorState error={layout.error} onRetry={() => void layout.refetch()} />
            </div>
          ) : !layout.data ? (
            <div className="lg:col-span-2">
              <LoadingCards count={2} />
            </div>
          ) : shown.length === 0 ? (
            <Card className="grid justify-items-start gap-3 lg:col-span-2">
              <CardTitle>{tr('dashboard.customize.noneTitle')}</CardTitle>
              <CardDescription>{tr('dashboard.customize.noneBody')}</CardDescription>
              <Button variant="secondary" onClick={() => setCustomizing(true)}>
                <SlidersHorizontal />
                {tr('dashboard.customize.open')}
              </Button>
            </Card>
          ) : (
            shown.map((w) => (
              <div
                key={w.id}
                className={cn(
                  'grid min-w-0',
                  (w.id === 'insights' || w.id === 'trend') && 'lg:col-span-2',
                )}
              >
                {widget[w.id]}
              </div>
            ))
          )}
        </div>
      )}
      {layout.data ? (
        <CustomizeDialog open={customizing} onOpenChange={setCustomizing} layout={layout.data} />
      ) : null}
    </>
  );
}

/** Plan vs actual for the chosen month: the first few budgets, overall first. */
function BudgetsPanel({ month }: { month: string }) {
  const tr = useT();
  const { workspace } = useSession();
  const budgets = useBudgets(workspace.id, month);
  const label = useBudgetLabel();
  const data = budgets.data?.month === month ? budgets.data : undefined;
  const shown = data?.budgets.slice(0, 4) ?? [];
  return (
    <Card role="region" className="grid gap-3" aria-labelledby="dash-budgets">
      <div className="flex items-start justify-between gap-2">
        <div>
          <CardTitle id="dash-budgets">{tr('dashboard.budgets.title')}</CardTitle>
          <CardDescription>{tr('dashboard.budgets.subtitle')}</CardDescription>
        </div>
        <Link
          href="/budgets"
          className="shrink-0 text-sm font-semibold underline-offset-4 hover:underline"
        >
          {tr('dashboard.budgets.more')}
        </Link>
      </div>
      {budgets.isError ? (
        <ErrorState error={budgets.error} onRetry={() => void budgets.refetch()} />
      ) : !data ? (
        <Skeleton className="h-16" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.budgets.empty')}</p>
      ) : (
        <ul className="grid gap-4">
          {shown.map((b) => (
            <li key={b.id}>
              <BudgetProgress budget={b} label={label(b.categoryId)} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Due and upcoming recurring transactions (active templates, soonest first). */
function RecurringPanel() {
  const tr = useT();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const recurring = useRecurring(workspace.id);
  const shown = (recurring.data?.templates ?? []).filter((t) => t.status === 'active').slice(0, 4);
  return (
    <Card role="region" className="grid gap-3" aria-labelledby="dash-recurring">
      <div className="flex items-start justify-between gap-2">
        <div>
          <CardTitle id="dash-recurring">{tr('dashboard.recurring.title')}</CardTitle>
          <CardDescription>{tr('dashboard.recurring.subtitle')}</CardDescription>
        </div>
        <Link
          href="/transactions/recurring"
          className="shrink-0 text-sm font-semibold underline-offset-4 hover:underline"
        >
          {tr('dashboard.recurring.more')}
        </Link>
      </div>
      {recurring.isError ? (
        <ErrorState error={recurring.error} onRetry={() => void recurring.refetch()} />
      ) : !recurring.data ? (
        <Skeleton className="h-16" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.recurring.empty')}</p>
      ) : (
        <ul className="grid gap-2.5">
          {shown.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="grid min-w-0">
                <strong className="truncate">{t.name}</strong>
                <span className="text-xs text-muted-foreground">{formatDay(t.nextDate)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {t.due ? <Badge tone="warning">{tr('recurring.status.due')}</Badge> : null}
                <Money minor={t.kind === 'income' ? t.amount : `-${t.amount}`} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The next few open bills by due date, overdue first (they are due earliest). */
function BillsPanel() {
  const tr = useT();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const bills = useBills(workspace.id);
  const data = bills.data?.view === 'open' ? bills.data : undefined;
  const shown = data?.bills.slice(0, 3) ?? [];
  return (
    <Card role="region" className="grid gap-3" aria-labelledby="dash-bills">
      <div className="flex items-start justify-between gap-2">
        <div>
          <CardTitle id="dash-bills">{tr('dashboard.bills.title')}</CardTitle>
          <CardDescription>{tr('dashboard.bills.subtitle')}</CardDescription>
        </div>
        <Link
          href="/bills"
          className="shrink-0 text-sm font-semibold underline-offset-4 hover:underline"
        >
          {tr('dashboard.bills.more')}
        </Link>
      </div>
      {bills.isError ? (
        <ErrorState error={bills.error} onRetry={() => void bills.refetch()} />
      ) : !data ? (
        <Skeleton className="h-16" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.bills.empty')}</p>
      ) : (
        <ul className="grid gap-2.5">
          {shown.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="grid min-w-0">
                <strong className="truncate">{b.name}</strong>
                <span className="text-xs text-muted-foreground">{formatDay(b.dueDate)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <BillStatusBadge bill={b} />
                <Money minor={b.outstanding} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** What you owe and what is owed to you; only shown once a debt is open. */
function DebtsPanel() {
  const tr = useT();
  const { workspace } = useSession();
  const debts = useDebts(workspace.id);
  const summary = debts.data?.summary;
  return (
    <WidgetCard
      id="debts"
      title={tr('dashboard.debts.title')}
      subtitle={tr('dashboard.debts.subtitle')}
      more={{ href: '/debt', label: tr('dashboard.debts.more') }}
    >
      {debts.isError ? (
        <ErrorState error={debts.error} onRetry={() => void debts.refetch()} />
      ) : !summary ? (
        <Skeleton className="h-12" />
      ) : summary.borrowedCount + summary.lentCount === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.debts.empty')}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{tr('dashboard.debts.borrowed')}</dt>
            <dd className="font-semibold">
              <Money minor={summary.borrowed} />
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{tr('dashboard.debts.lent')}</dt>
            <dd className="font-semibold">
              <Money minor={summary.lent} />
            </dd>
          </div>
        </dl>
      )}
    </WidgetCard>
  );
}

/** Progress on the first few active goals (virtual allocations, not extra money). */
function GoalsPanel() {
  const tr = useT();
  const { workspace } = useSession();
  const goals = useGoals(workspace.id);
  const shown = (goals.data?.goals ?? []).filter((g) => g.status === 'active').slice(0, 3);
  return (
    <Card role="region" className="grid gap-3" aria-labelledby="dash-goals">
      <div className="flex items-start justify-between gap-2">
        <div>
          <CardTitle id="dash-goals">{tr('dashboard.savings.title')}</CardTitle>
          <CardDescription>{tr('dashboard.savings.subtitle')}</CardDescription>
        </div>
        <Link
          href="/goals"
          className="shrink-0 text-sm font-semibold underline-offset-4 hover:underline"
        >
          {tr('dashboard.savings.more')}
        </Link>
      </div>
      {goals.isError ? (
        <ErrorState error={goals.error} onRetry={() => void goals.refetch()} />
      ) : !goals.data ? (
        <Skeleton className="h-16" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('dashboard.savings.empty')}</p>
      ) : (
        <ul className="grid gap-4">
          {shown.map((g) => (
            <li key={g.id}>
              <GoalProgress goal={g} compact />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Liquid balance, income, expenses and net cash flow for the chosen month (FR-DASH-001). */
function SummaryKpis({
  summary,
  today,
  loading,
}: {
  summary: FinancialSummary;
  today: string;
  loading: boolean;
}) {
  const tr = useT();
  const formatDay = useFormatDay();
  const flow = BigInt(summary.netCashFlow);
  return (
    <section
      aria-label={tr('dashboard.summary')}
      aria-busy={loading}
      className={cn('mb-6 transition-opacity', loading && 'opacity-60')}
    >
      <KpiGrid
        items={[
          {
            label: tr('accounts.kpi.liquid'),
            value: <Money minor={summary.balances.liquid} />,
            hint:
              summary.asOf === today
                ? tr('accounts.kpi.liquidHint')
                : tr('dashboard.kpi.balanceOn', { date: formatDay(summary.asOf) }),
          },
          {
            label: tr('dashboard.kpi.income'),
            value: <Money minor={summary.income} className="text-success" />,
            hint: tr('dashboard.kpi.incomeHint'),
          },
          {
            label: tr('dashboard.kpi.expenses'),
            value: <Money minor={summary.expenses} />,
            hint: tr('dashboard.kpi.expensesHint'),
          },
          {
            label: tr('dashboard.kpi.netCashFlow'),
            value: (
              <span className={cn(flow > 0n && 'text-success', flow < 0n && 'text-danger')}>
                {flow > 0n ? '+' : ''}
                <Money minor={summary.netCashFlow} />
              </span>
            ),
            hint: tr('dashboard.kpi.netCashFlowHint'),
          },
        ]}
      />
    </section>
  );
}

function AccountsPanel({ accounts }: { accounts: ReturnType<typeof useAccounts> }) {
  const tr = useT();
  const active = accounts.data?.accounts.filter((a) => !a.archived) ?? [];
  return (
    <Card role="region" className="grid gap-3" aria-labelledby="dash-accounts">
      <div className="flex items-start justify-between gap-2">
        <div>
          <CardTitle id="dash-accounts">{tr('dashboard.accounts.title')}</CardTitle>
          <CardDescription>{tr('dashboard.accounts.subtitle')}</CardDescription>
        </div>
        <Link href="/accounts" className="text-sm font-semibold underline-offset-4 hover:underline">
          {tr('dashboard.accounts.manage')}
        </Link>
      </div>
      {accounts.isPending ? (
        <p className="text-sm text-muted-foreground">{tr('common.loading')}</p>
      ) : accounts.isError ? (
        <p className="text-sm text-danger">{tr('common.error')}</p>
      ) : active.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('accounts.empty.body')}</p>
      ) : (
        <ul className="grid gap-2">
          {active.slice(0, 5).map((a) => (
            <li key={a.id} className="flex items-center gap-2 text-sm">
              <AccountIcon type={a.type} className="size-8" />
              <Link
                href={`/accounts/${a.id}`}
                className="min-w-0 flex-1 truncate font-semibold hover:underline"
              >
                {a.name}
              </Link>
              <Money minor={a.balance} className="font-semibold" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
