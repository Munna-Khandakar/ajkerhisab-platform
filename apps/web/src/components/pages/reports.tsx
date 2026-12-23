'use client';

import { useState, type ReactNode } from 'react';
import type { CategoryKind, NetworthAccount, SpendingGroup } from '@ajkerhisab/contracts';
import { formatMonth, type MessageKey } from '@ajkerhisab/i18n';
import { Badge, Card, cn, Label, Select } from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { shiftMonth } from '@/lib/report-period';
import { useCashflowReport, useNetworthReport, useSpendingReport, useSummary } from '@/lib/queries';
import { Money, todayDhaka, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { KpiGrid } from '../kpis';
import { MonthNav } from '../month-nav';
import { BarChart, LineChart } from '../reports/charts';
import { PeriodPicker, ReportActions, useReportPeriod } from '../reports/controls';
import { EmptyReport, MoreLink, Panel, td, th } from '../reports/panel';
import { PlanningOverview } from './reports-planning';
import { ErrorState, LoadingCards, PageHeader } from '../states';

/* ------------------------------------------------------------------ Cash flow */

export function CashflowReportPage() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const { period, setPeriod, range, thisMonth } = useReportPeriod();
  const report = useCashflowReport(workspace.id, range);
  const data = report.data;
  const months = data?.months ?? [];
  const empty =
    data !== undefined &&
    data.totals.income === '0' &&
    data.totals.expenses === '0' &&
    data.totals.cashIn === '0' &&
    data.totals.cashOut === '0';

  return (
    <>
      <PageHeader
        title={tr('nav.reports.cashflow')}
        subtitle={tr('reports.cashflow.subtitle')}
        actions={<ReportActions report="cashflow" range={range} />}
      />
      <div className="mb-4">
        <PeriodPicker
          period={period}
          onChange={setPeriod}
          firstMonth={data?.firstMonth ?? null}
          thisMonth={thisMonth}
        />
      </div>
      {report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data ? (
        <LoadingCards count={2} />
      ) : (
        <div className="grid min-w-0 gap-4">
          <KpiGrid
            items={[
              {
                label: tr('reports.kpi.income'),
                value: <Money minor={data.totals.income} />,
                hint: tr('reports.kpi.incomeHint'),
              },
              {
                label: tr('reports.kpi.expenses'),
                value: <Money minor={data.totals.expenses} />,
                hint: tr('reports.kpi.expensesHint'),
              },
              {
                label: tr('reports.kpi.net'),
                value: <Money minor={data.totals.net} />,
                hint: tr('reports.kpi.netHint'),
              },
              {
                label: tr('reports.kpi.netCash'),
                value: <Money minor={data.totals.netCash} />,
                hint: tr('reports.kpi.netCashHint'),
              },
            ]}
          />
          {empty ? (
            <Card>
              <EmptyReport />
            </Card>
          ) : (
            <>
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                <Panel
                  id="cf-income"
                  title={tr('reports.cashflow.incomeVsExpenses')}
                  description={tr('reports.cashflow.incomeVsExpensesHint')}
                >
                  <BarChart
                    title={tr('reports.cashflow.incomeVsExpenses')}
                    months={months.map((m) => m.month)}
                    series={[
                      {
                        label: tr('reports.col.income'),
                        color: 'var(--color-chart-in)',
                        values: months.map((m) => m.income),
                      },
                      {
                        label: tr('reports.col.expenses'),
                        color: 'var(--color-chart-out)',
                        values: months.map((m) => m.expenses),
                      },
                    ]}
                  />
                </Panel>
                <Panel
                  id="cf-money"
                  title={tr('reports.cashflow.money')}
                  description={tr('reports.cashflow.moneyHint')}
                >
                  <BarChart
                    title={tr('reports.cashflow.money')}
                    months={months.map((m) => m.month)}
                    series={[
                      {
                        label: tr('reports.col.in'),
                        color: 'var(--color-chart-in)',
                        values: months.map((m) => m.cashIn),
                      },
                      {
                        label: tr('reports.col.out'),
                        color: 'var(--color-chart-out)',
                        values: months.map((m) => m.cashOut),
                      },
                    ]}
                  />
                </Panel>
              </div>
              <Panel id="cf-table" title={tr('reports.networth.points')}>
                <div className="relative min-w-0 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr className="border-b border-line">
                        <th scope="col" className={th}>
                          {tr('reports.col.month')}
                        </th>
                        {(
                          [
                            'reports.col.income',
                            'reports.col.expenses',
                            'reports.col.net',
                            'reports.col.in',
                            'reports.col.out',
                            'reports.col.netCash',
                          ] as const
                        ).map((k) => (
                          <th key={k} scope="col" className={cn(th, 'text-right')}>
                            {tr(k)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {months.map((m) => (
                        <tr key={m.month} className="border-b border-line/60">
                          <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                            {formatMonth(m.month, locale)}
                          </th>
                          {[m.income, m.expenses, m.net, m.cashIn, m.cashOut, m.netCash].map(
                            (v, i) => (
                              <td key={i} className={cn(td, 'text-right')}>
                                {formatBdt(v, locale)}
                              </td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold">
                        <th scope="row" className="py-2.5 pr-3 text-left">
                          {tr('reports.total')}
                        </th>
                        {[
                          data.totals.income,
                          data.totals.expenses,
                          data.totals.net,
                          data.totals.cashIn,
                          data.totals.cashOut,
                          data.totals.netCash,
                        ].map((v, i) => (
                          <td key={i} className={cn(td, 'text-right')}>
                            {formatBdt(v, locale)}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Panel>
            </>
          )}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ Spending */

export function SpendingBars({
  groups,
  limit,
}: {
  groups: readonly SpendingGroup[];
  limit?: number;
}) {
  const tr = useT();
  const locale = useLocale();
  const shown = limit ? groups.slice(0, limit) : groups;
  // Bar widths are pixels only; the figures beside them are exact.
  const max = Math.max(...shown.map((g) => Number(g.amount)), 1);
  const share = (bp: number | null) =>
    bp === null
      ? '—'
      : new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(bp / 10000);

  const bar = (amount: string, color: string, thin = false) => (
    <div className={cn('h-2 w-full rounded-full bg-muted', thin && 'h-1.5')} aria-hidden>
      <div
        className="h-full rounded-full"
        style={{
          width: `${Math.max(0, (Number(amount) / max) * 100)}%`,
          background: color,
        }}
      />
    </div>
  );

  return (
    <div className="relative min-w-0 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b border-line">
            <th scope="col" className={th}>
              {tr('reports.col.category')}
            </th>
            <th scope="col" className={cn(th, 'hidden w-2/5 sm:table-cell')}>
              <span className="sr-only">{tr('reports.col.share')}</span>
            </th>
            <th scope="col" className={cn(th, 'text-right')}>
              {tr('reports.col.amount')}
            </th>
            <th scope="col" className={cn(th, 'text-right')}>
              {tr('reports.col.share')}
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((g) => (
            <SpendingRows key={g.categoryId} group={g} bar={bar} share={share} limit={limit} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SpendingRows({
  group: g,
  bar,
  share,
  limit,
}: {
  group: SpendingGroup;
  bar: (amount: string, color: string, thin?: boolean) => ReactNode;
  share: (bp: number | null) => string;
  limit?: number;
}) {
  const tr = useT();
  const locale = useLocale();
  const subs = limit ? [] : g.subcategories;
  return (
    <>
      <tr className="border-b border-line/60" aria-label={g.name}>
        <th scope="row" className="py-2.5 pr-3 text-left font-semibold">
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: g.color }}
            />
            {g.name}
            {g.archived ? <Badge>{tr('reports.archived')}</Badge> : null}
          </span>
        </th>
        <td className="hidden py-2.5 pr-3 sm:table-cell">
          {bar(g.amount, 'var(--color-chart-1)')}
        </td>
        <td className={cn(td, 'text-right font-semibold')}>{formatBdt(g.amount, locale)}</td>
        <td className={cn(td, 'text-right text-muted-foreground')}>{share(g.shareBp)}</td>
      </tr>
      {subs.length > 0 && g.own !== '0' ? (
        <tr className="border-b border-line/40 text-muted-foreground">
          <th scope="row" className="py-2 pr-3 pl-6 text-left font-normal">
            {tr('reports.spending.itself', { name: g.name })}
          </th>
          <td className="hidden py-2 pr-3 sm:table-cell">
            {bar(g.own, 'var(--color-chart-2)', true)}
          </td>
          <td className={cn(td, 'py-2 text-right')}>{formatBdt(g.own, locale)}</td>
          <td />
        </tr>
      ) : null}
      {subs.map((s) => (
        <tr key={s.categoryId} className="border-b border-line/40 text-muted-foreground">
          <th scope="row" className="py-2 pr-3 pl-6 text-left font-normal">
            ↳ {s.name}
            {s.archived ? <Badge className="ml-2">{tr('reports.archived')}</Badge> : null}
          </th>
          <td className="hidden py-2 pr-3 sm:table-cell">
            {bar(s.amount, 'var(--color-chart-2)', true)}
          </td>
          <td className={cn(td, 'py-2 text-right')}>{formatBdt(s.amount, locale)}</td>
          <td />
        </tr>
      ))}
    </>
  );
}

export function SpendingReportPage() {
  const tr = useT();
  const { workspace } = useSession();
  const { period, setPeriod, range, thisMonth } = useReportPeriod();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const report = useSpendingReport(workspace.id, range, kind);
  const data = report.data;

  return (
    <>
      <PageHeader
        title={tr('nav.reports.spending')}
        subtitle={tr('reports.spending.subtitle')}
        actions={<ReportActions report="spending" range={range} kind={kind} />}
      />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <PeriodPicker
          period={period}
          onChange={setPeriod}
          firstMonth={data?.firstMonth ?? null}
          thisMonth={thisMonth}
        />
        <Label className="w-auto print:hidden">
          {tr('reports.spending.kind')}
          <Select
            className="w-auto"
            value={kind}
            onChange={(e) => setKind(e.target.value as CategoryKind)}
          >
            <option value="expense">{tr('reports.spending.expense')}</option>
            <option value="income">{tr('reports.spending.income')}</option>
          </Select>
        </Label>
      </div>
      {report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data ? (
        <LoadingCards count={1} />
      ) : (
        <Panel
          id="spending-list"
          title={tr(kind === 'income' ? 'reports.spending.income' : 'reports.spending.byCategory')}
          description={tr('reports.spending.byCategoryHint')}
          action={
            <p className="sm:text-right">
              <span className="block text-xs text-muted-foreground">{tr('reports.total')}</span>
              <Money minor={data.total} className="text-xl font-extrabold" />
            </p>
          }
        >
          {data.categories.length === 0 ? (
            <EmptyReport />
          ) : (
            <SpendingBars groups={data.categories} />
          )}
        </Panel>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ Net worth */

function typeLabel(a: NetworthAccount): MessageKey {
  if (a.subtype === 'loan_payable') return 'debt.title.borrowed';
  if (a.subtype === 'loan_receivable') return 'debt.title.lent';
  return `accounts.type.${a.subtype}` as MessageKey;
}

export function NetworthReportPage() {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const { workspace } = useSession();
  const { period, setPeriod, range, thisMonth } = useReportPeriod();
  const report = useNetworthReport(workspace.id, range);
  const data = report.data;
  const points = data?.points ?? [];
  const last = points.at(-1);
  const first = points[0];

  return (
    <>
      <PageHeader
        title={tr('nav.reports.networth')}
        subtitle={tr('reports.networth.subtitle')}
        actions={<ReportActions report="networth" range={range} />}
      />
      <div className="mb-4">
        <PeriodPicker
          period={period}
          onChange={setPeriod}
          firstMonth={data?.firstMonth ?? null}
          thisMonth={thisMonth}
        />
      </div>
      {report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data || !last || !first ? (
        <LoadingCards count={2} />
      ) : (
        <div className="grid min-w-0 gap-4">
          <KpiGrid
            items={[
              {
                label: tr('reports.kpi.netWorth'),
                value: <Money minor={last.netWorth} />,
                hint: tr('reports.kpi.asOf', { date: formatDay(last.asOf) }),
              },
              {
                label: tr('reports.kpi.assets'),
                value: <Money minor={last.assets} />,
                hint: tr('reports.kpi.liquid') + ': ' + formatBdt(last.liquid, locale),
              },
              {
                label: tr('reports.kpi.liabilities'),
                value: <Money minor={last.liabilities} />,
                hint: tr('reports.kpi.asOf', { date: formatDay(last.asOf) }),
              },
              {
                label: tr('reports.kpi.change'),
                value: (
                  <Money minor={(BigInt(last.netWorth) - BigInt(first.netWorth)).toString()} />
                ),
                hint: tr('reports.period.range', {
                  from: formatMonth(first.month, locale),
                  to: formatMonth(last.month, locale),
                }),
              },
            ]}
          />
          {data.firstMonth === null ? (
            <Card>
              <EmptyReport />
            </Card>
          ) : (
            <>
              <Panel
                id="nw-trend"
                title={tr('reports.networth.trend')}
                description={tr('reports.networth.trendHint')}
              >
                <LineChart
                  title={tr('reports.networth.trend')}
                  months={points.map((p) => p.month)}
                  values={points.map((p) => p.netWorth)}
                  label={tr('reports.col.netWorth')}
                />
              </Panel>
              <Panel
                id="nw-accounts"
                title={tr('reports.networth.accounts')}
                description={tr('reports.networth.accountsHint', {
                  date: formatDay(last.asOf),
                })}
              >
                <div className="relative min-w-0 overflow-x-auto">
                  <table className="w-full min-w-[420px] text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr className="border-b border-line">
                        <th scope="col" className={th}>
                          {tr('reports.col.account')}
                        </th>
                        <th scope="col" className={th}>
                          {tr('reports.col.type')}
                        </th>
                        <th scope="col" className={cn(th, 'text-right')}>
                          {tr('reports.col.balance')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.accounts.map((a) => (
                        <tr key={a.id} className="border-b border-line/60" aria-label={a.name}>
                          <th scope="row" className="py-2.5 pr-3 text-left font-semibold">
                            {a.name}
                            {a.archived ? (
                              <Badge className="ml-2">{tr('reports.archived')}</Badge>
                            ) : null}
                          </th>
                          <td className="py-2.5 pr-3 text-muted-foreground">{tr(typeLabel(a))}</td>
                          <td
                            className={cn(
                              td,
                              'text-right',
                              a.class === 'liability' && 'text-danger',
                            )}
                          >
                            {a.class === 'liability' && a.balance !== '0' ? '−' : ''}
                            {formatBdt(a.balance, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <Panel id="nw-points" title={tr('reports.networth.points')}>
                <div className="relative min-w-0 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr className="border-b border-line">
                        <th scope="col" className={th}>
                          {tr('reports.col.month')}
                        </th>
                        {(
                          [
                            'reports.col.assets',
                            'reports.col.liabilities',
                            'reports.col.netWorth',
                          ] as const
                        ).map((k) => (
                          <th key={k} scope="col" className={cn(th, 'text-right')}>
                            {tr(k)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[...points].reverse().map((p) => (
                        <tr key={p.month} className="border-b border-line/60">
                          <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                            {formatMonth(p.month, locale)}
                          </th>
                          <td className={cn(td, 'text-right')}>{formatBdt(p.assets, locale)}</td>
                          <td className={cn(td, 'text-right')}>
                            {formatBdt(p.liabilities, locale)}
                          </td>
                          <td className={cn(td, 'text-right font-semibold')}>
                            {formatBdt(p.netWorth, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </>
          )}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ Overview */

export function ReportsOverviewPage() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const thisMonth = todayDhaka().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const summary = useSummary(workspace.id, month);
  const trend = useCashflowReport(workspace.id, { from: shiftMonth(month, -5), to: month });
  const spending = useSpendingReport(workspace.id, { from: month, to: month });
  const s = summary.data;

  return (
    <>
      <PageHeader
        title={tr('nav.reports')}
        subtitle={tr('reports.subtitle')}
        actions={
          <div className="flex items-center gap-2 print:hidden">
            <MonthNav month={month} max={thisMonth} onChange={(m) => setMonth(m ?? thisMonth)} />
          </div>
        }
      />
      {summary.isError ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : !s ? (
        <LoadingCards count={2} />
      ) : (
        <div className="grid min-w-0 gap-4">
          <KpiGrid
            items={[
              {
                label: tr('reports.kpi.income'),
                value: <Money minor={s.income} />,
                hint: formatMonth(month, locale),
              },
              {
                label: tr('reports.kpi.expenses'),
                value: <Money minor={s.expenses} />,
                hint: tr('reports.kpi.expensesHint'),
              },
              {
                label: tr('reports.kpi.netCash'),
                value: <Money minor={s.netCashFlow} />,
                hint: tr('reports.kpi.netCashHint'),
              },
              {
                label: tr('reports.kpi.netWorth'),
                value: <Money minor={s.balances.netWorth} />,
                hint: tr('reports.kpi.netWorthHint', { date: formatMonth(month, locale) }),
              },
            ]}
          />
          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            <Panel
              id="ov-trend"
              title={tr('reports.overview.trend')}
              description={tr('reports.overview.trendHint', { month: formatMonth(month, locale) })}
              action={<MoreLink href="/reports/cashflow" />}
            >
              {trend.isError ? (
                <ErrorState error={trend.error} onRetry={() => void trend.refetch()} />
              ) : !trend.data ? (
                <LoadingCards count={1} />
              ) : (
                <BarChart
                  withTable
                  title={tr('reports.overview.trend')}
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
            </Panel>
            <Panel
              id="ov-top"
              title={tr('reports.overview.top')}
              description={formatMonth(month, locale)}
              action={<MoreLink href="/reports/spending" />}
            >
              {spending.isError ? (
                <ErrorState error={spending.error} onRetry={() => void spending.refetch()} />
              ) : !spending.data ? (
                <LoadingCards count={1} />
              ) : spending.data.categories.length === 0 ? (
                <EmptyReport />
              ) : (
                <SpendingBars groups={spending.data.categories} limit={6} />
              )}
            </Panel>
          </div>
          <PlanningOverview month={month} />
          <p className="text-xs text-muted-foreground">
            {tr('reports.cashflow.incomeVsExpensesHint')}
          </p>
        </div>
      )}
    </>
  );
}
