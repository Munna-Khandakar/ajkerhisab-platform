'use client';

import type { BudgetReport, DebtReport, SavingsReport } from '@ajkerhisab/contracts';
import { formatInteger, formatMonth } from '@ajkerhisab/i18n';
import { Badge, cn } from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { useBudgetReport, useDebtReport, useSavingsReport } from '@/lib/queries';
import { Money } from '../accounts/shared';
import { useSession } from '../app-providers';
import { DebtStatusBadge } from '../debts/shared';
import { useLocale, useT } from '../i18n-provider';
import { BarChart } from '../reports/charts';
import { ExportCsvButton, PeriodPicker, PrintButton, useReportPeriod } from '../reports/controls';
import { EmptyReport, MoreLink, Panel, td, th } from '../reports/panel';
import { ErrorState, LoadingCards, PageHeader } from '../states';

type Range = { from: string; to: string };

/** Budget performance, savings progress and debt summary for a period (FR-REP-004). */
export function PlanningReportPage() {
  const tr = useT();
  const { workspace } = useSession();
  const { period, setPeriod, range, thisMonth } = useReportPeriod();
  const budgets = useBudgetReport(workspace.id, range);
  const savings = useSavingsReport(workspace.id, range);
  const debts = useDebtReport(workspace.id, range);
  const firstMonth =
    budgets.data?.firstMonth ?? savings.data?.firstMonth ?? debts.data?.firstMonth ?? null;

  return (
    <>
      <PageHeader
        title={tr('nav.reports.planning')}
        subtitle={tr('reports.planning.subtitle')}
        actions={<PrintButton />}
      />
      <div className="mb-4">
        <PeriodPicker
          period={period}
          onChange={setPeriod}
          firstMonth={firstMonth}
          thisMonth={thisMonth}
        />
      </div>
      <div className="grid min-w-0 gap-4">
        {budgets.isError ? (
          <ErrorState error={budgets.error} onRetry={() => void budgets.refetch()} />
        ) : !budgets.data ? (
          <LoadingCards count={1} />
        ) : (
          <BudgetsSection report={budgets.data} range={range} />
        )}
        {savings.isError ? (
          <ErrorState error={savings.error} onRetry={() => void savings.refetch()} />
        ) : !savings.data ? (
          <LoadingCards count={1} />
        ) : (
          <SavingsSection report={savings.data} range={range} />
        )}
        {debts.isError ? (
          <ErrorState error={debts.error} onRetry={() => void debts.refetch()} />
        ) : !debts.data ? (
          <LoadingCards count={1} />
        ) : (
          <DebtsSection report={debts.data} range={range} />
        )}
      </div>
    </>
  );
}

function BudgetsSection({ report, range }: { report: BudgetReport; range: Range }) {
  const tr = useT();
  const locale = useLocale();
  const budgeted = report.months.filter((m) => m.budgetCount > 0);

  return (
    <Panel
      id="rep-budgets"
      title={tr('reports.budgets.title')}
      description={tr('reports.budgets.hint')}
      action={<ExportCsvButton report="budgets" range={range} size="sm" />}
    >
      {budgeted.length === 0 ? (
        <EmptyReport message={tr('reports.budgets.empty')} />
      ) : (
        <div className="grid gap-6">
          <div className="relative min-w-0 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-line">
                  <th scope="col" className={th}>
                    {tr('reports.col.month')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.overallLimit')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.spent')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.budgets')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.over')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...budgeted].reverse().map((m) => {
                  const over = m.overallLimit !== null && BigInt(m.spent) > BigInt(m.overallLimit);
                  return (
                    <tr key={m.month} className="border-b border-line/60">
                      <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                        {formatMonth(m.month, locale)}
                      </th>
                      <td className={cn(td, 'text-right')}>
                        {m.overallLimit === null ? '—' : formatBdt(m.overallLimit, locale)}
                      </td>
                      <td className={cn(td, 'text-right', over && 'font-semibold text-danger')}>
                        {formatBdt(m.spent, locale)}
                      </td>
                      <td className={cn(td, 'text-right')}>
                        {formatInteger(m.budgetCount, locale)}
                      </td>
                      <td className={cn(td, 'text-right', m.overCount > 0 && 'text-danger')}>
                        {formatInteger(m.overCount, locale)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {report.categories.length > 0 ? (
            <div className="grid gap-2">
              <h3 className="text-sm font-semibold">{tr('reports.budgets.byCategory')}</h3>
              <div className="relative min-w-0 overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-line">
                      <th scope="col" className={th}>
                        {tr('reports.col.category')}
                      </th>
                      <th scope="col" className={cn(th, 'text-right')}>
                        {tr('reports.col.months')}
                      </th>
                      <th scope="col" className={cn(th, 'text-right')}>
                        {tr('reports.col.limit')}
                      </th>
                      <th scope="col" className={cn(th, 'text-right')}>
                        {tr('reports.col.spent')}
                      </th>
                      <th scope="col" className={cn(th, 'text-right')}>
                        {tr('reports.col.overMonths')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.categories.map((c) => (
                      <tr
                        key={c.categoryId}
                        className="border-b border-line/60"
                        aria-label={c.name}
                      >
                        <th scope="row" className="py-2.5 pr-3 text-left font-semibold">
                          {c.parentName ? (
                            <span className="font-normal text-muted-foreground">
                              {c.parentName} ›{' '}
                            </span>
                          ) : null}
                          {c.name}
                        </th>
                        <td className={cn(td, 'text-right')}>
                          {formatInteger(c.budgetedMonths, locale)}
                        </td>
                        <td className={cn(td, 'text-right')}>{formatBdt(c.limit, locale)}</td>
                        <td
                          className={cn(
                            td,
                            'text-right',
                            BigInt(c.spent) > BigInt(c.limit) && 'font-semibold text-danger',
                          )}
                        >
                          {formatBdt(c.spent, locale)}
                        </td>
                        <td className={cn(td, 'text-right', c.overMonths > 0 && 'text-danger')}>
                          {formatInteger(c.overMonths, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Panel>
  );
}

function SavingsSection({ report, range }: { report: SavingsReport; range: Range }) {
  const tr = useT();
  const locale = useLocale();

  return (
    <Panel
      id="rep-savings"
      title={tr('reports.savings.title')}
      description={tr('reports.savings.hint')}
      action={<ExportCsvButton report="savings" range={range} size="sm" />}
    >
      {report.goals.length === 0 ? (
        <EmptyReport message={tr('reports.savings.empty')} />
      ) : (
        <div className="grid gap-6">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <Figure label={tr('reports.col.allocated')} minor={report.totals.allocated} />
            <Figure label={tr('reports.col.saved')} minor={report.totals.savedAtEnd} />
            <Figure label={tr('reports.col.target')} minor={report.totals.target} />
          </dl>
          {report.months.length > 1 ? (
            <BarChart
              title={tr('reports.savings.chart')}
              months={report.months.map((m) => m.month)}
              series={[
                {
                  label: tr('reports.col.allocated'),
                  color: 'var(--color-chart-1)',
                  values: report.months.map((m) => m.allocated),
                },
              ]}
            />
          ) : null}
          <div className="relative min-w-0 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-line">
                  <th scope="col" className={th}>
                    {tr('reports.col.goal')}
                  </th>
                  <th scope="col" className={cn(th, 'w-1/4')}>
                    {tr('reports.col.progress')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.saved')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.target')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.allocated')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.goals.map((g) => (
                  <tr key={g.goalId} className="border-b border-line/60" aria-label={g.name}>
                    <th scope="row" className="py-2.5 pr-3 text-left font-semibold">
                      {g.name}
                      {g.status !== 'active' ? (
                        <Badge className="ml-2">{tr(`goals.status.${g.status}`)}</Badge>
                      ) : null}
                    </th>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded-full bg-muted" aria-hidden>
                          <div
                            className="h-full rounded-full bg-chart-1"
                            style={{ width: `${Math.min(100, g.percentAtEnd)}%` }}
                          />
                        </div>
                        <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                          {formatInteger(g.percentAtEnd, locale)}%
                        </span>
                      </div>
                    </td>
                    <td className={cn(td, 'text-right')}>{formatBdt(g.savedAtEnd, locale)}</td>
                    <td className={cn(td, 'text-right')}>{formatBdt(g.target, locale)}</td>
                    <td className={cn(td, 'text-right')}>{formatBdt(g.allocated, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Figure({ label, minor }: { label: string; minor: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-bold">
        <Money minor={minor} />
      </dd>
    </div>
  );
}

function DebtsSection({ report, range }: { report: DebtReport; range: Range }) {
  const tr = useT();
  const locale = useLocale();
  const t = report.totals;

  return (
    <Panel
      id="rep-debts"
      title={tr('reports.debts.title')}
      description={tr('reports.debts.hint')}
      action={<ExportCsvButton report="debts" range={range} size="sm" />}
    >
      {report.debts.length === 0 ? (
        <EmptyReport message={tr('reports.debts.empty')} />
      ) : (
        <div className="grid gap-6">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <Figure label={tr('reports.debts.owed')} minor={t.borrowedOutstanding} />
            <Figure label={tr('reports.debts.repaid')} minor={t.principalRepaid} />
            <Figure label={tr('reports.debts.interestPaid')} minor={t.interestPaid} />
            <Figure label={tr('reports.debts.owedToYou')} minor={t.lentOutstanding} />
            <Figure label={tr('reports.debts.collected')} minor={t.principalCollected} />
            <Figure label={tr('reports.debts.interestReceived')} minor={t.interestReceived} />
          </dl>
          <div className="relative min-w-0 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-line">
                  <th scope="col" className={th}>
                    {tr('reports.col.debt')}
                  </th>
                  <th scope="col" className={th}>
                    {tr('reports.col.type')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.outstanding')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.principalPeriod')}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    {tr('reports.col.interestPeriod')}
                  </th>
                  <th scope="col" className={th}>
                    {tr('reports.col.status')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.debts.map((d) => (
                  <tr key={d.debtId} className="border-b border-line/60" aria-label={d.name}>
                    <th scope="row" className="py-2.5 pr-3 text-left">
                      <span className="font-semibold">{d.name}</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {d.counterparty}
                      </span>
                    </th>
                    <td className="py-2.5 pr-3">
                      <Badge>{tr(`debt.direction.${d.direction}`)}</Badge>
                    </td>
                    <td className={cn(td, 'text-right font-semibold')}>
                      {formatBdt(d.outstandingAtEnd, locale)}
                    </td>
                    <td className={cn(td, 'text-right')}>
                      {formatBdt(d.principalInPeriod, locale)}
                    </td>
                    <td className={cn(td, 'text-right')}>
                      {formatBdt(d.interestInPeriod, locale)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <DebtStatusBadge status={d.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Panel>
  );
}

/** Overview row: the month's budgets, savings and debts, linking to the full report. */
export function PlanningOverview({ month }: { month: string }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const range = { from: month, to: month };
  const budgets = useBudgetReport(workspace.id, range);
  const savings = useSavingsReport(workspace.id, range);
  const debts = useDebtReport(workspace.id, range);
  const b = budgets.data?.months[0];
  const s = savings.data;
  const d = debts.data;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-3">
      <Panel
        id="ov-budgets"
        title={tr('reports.overview.budgets')}
        action={<MoreLink href="/reports/planning" />}
      >
        {budgets.isError ? (
          <ErrorState error={budgets.error} onRetry={() => void budgets.refetch()} />
        ) : !b ? (
          <LoadingCards count={1} />
        ) : b.budgetCount === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('reports.overview.noBudgets')}</p>
        ) : (
          <div className="grid gap-2 text-sm">
            {b.overallLimit !== null ? (
              <>
                <p>
                  {tr('reports.overview.spentOf', {
                    spent: formatBdt(b.spent, locale),
                    limit: formatBdt(b.overallLimit, locale),
                  })}
                </p>
                <div className="h-2 rounded-full bg-muted" aria-hidden>
                  <div
                    className={cn(
                      'h-full rounded-full',
                      BigInt(b.spent) > BigInt(b.overallLimit) ? 'bg-danger' : 'bg-chart-1',
                    )}
                    style={{
                      width: `${Math.min(100, (Number(b.spent) / Math.max(1, Number(b.overallLimit))) * 100)}%`,
                    }}
                  />
                </div>
              </>
            ) : null}
            <p className={cn('text-muted-foreground', b.overCount > 0 && 'text-danger')}>
              {tr('reports.overview.budgetsLine', {
                over: formatInteger(b.overCount, locale),
                count: formatInteger(b.budgetCount, locale),
              })}
            </p>
          </div>
        )}
      </Panel>
      <Panel
        id="ov-savings"
        title={tr('reports.overview.savings')}
        action={<MoreLink href="/reports/planning" />}
      >
        {savings.isError ? (
          <ErrorState error={savings.error} onRetry={() => void savings.refetch()} />
        ) : !s ? (
          <LoadingCards count={1} />
        ) : s.goals.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('reports.savings.empty')}</p>
        ) : (
          <dl className="grid gap-3 text-sm">
            <div className="grid gap-0.5">
              <dt className="text-xs text-muted-foreground">{tr('reports.overview.setAside')}</dt>
              <dd className="text-lg font-bold">
                <Money minor={s.totals.allocated} />
              </dd>
            </div>
            <dd className="text-muted-foreground">
              {tr('reports.overview.savedOf', {
                saved: formatBdt(s.totals.savedAtEnd, locale),
                target: formatBdt(s.totals.target, locale),
              })}
            </dd>
          </dl>
        )}
      </Panel>
      <Panel
        id="ov-debts"
        title={tr('reports.overview.debts')}
        action={<MoreLink href="/reports/planning" />}
      >
        {debts.isError ? (
          <ErrorState error={debts.error} onRetry={() => void debts.refetch()} />
        ) : !d ? (
          <LoadingCards count={1} />
        ) : d.debts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('reports.debts.empty')}</p>
        ) : (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Figure label={tr('reports.debts.owed')} minor={d.totals.borrowedOutstanding} />
            <Figure label={tr('reports.debts.owedToYou')} minor={d.totals.lentOutstanding} />
            <Figure label={tr('reports.debts.interestPaid')} minor={d.totals.interestPaid} />
            <Figure
              label={tr('reports.debts.interestReceived')}
              minor={d.totals.interestReceived}
            />
          </dl>
        )}
      </Panel>
    </div>
  );
}
