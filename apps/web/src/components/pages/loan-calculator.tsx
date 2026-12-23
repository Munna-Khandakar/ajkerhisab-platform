'use client';

import { AlertTriangle, CheckCircle2, Download, Info, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Debt } from '@ajkerhisab/contracts';
import { formatMonth, toBanglaDigits } from '@ajkerhisab/i18n';
import { Button, Card, FieldError, Input, Label, Select, Skeleton } from '@ajkerhisab/ui';
import {
  formatRate,
  loanPlan,
  monthsUntil,
  parseRateBps,
  parseTermMonths,
  scheduleCsv,
  type LoanPlan,
} from '@/lib/loan-plan';
import { amountInputValue, formatBdt, parseAmountInput, parseTransactionAmount } from '@/lib/money';
import { useAccounts, useCashflowReport, useDebts } from '@/lib/queries';
import { shiftMonth } from '@/lib/report-period';
import { monthlyAverage, PACE_WINDOW_MONTHS, windowNet } from '@/lib/savings-plan';
import { todayDhaka, useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { DebtDialog } from '../debts/debt-dialog';
import { useLocale, useT } from '../i18n-provider';
import { PrintButton } from '../reports/controls';
import { Panel, td, th } from '../reports/panel';
import { ErrorState, PageHeader } from '../states';

type StartFrom = 'typed' | 'debt' | 'card';

/** Rows shown before "Show all". */
const SCHEDULE_PREVIEW = 12;

/**
 * The in-app loan calculator (P5-04, FR-CALC-003): the public calculator's fixed-rate EMI,
 * started from a debt you owe or a credit card balance, with an extra-payment what-if, a
 * calendar schedule and a check against what you've been saving. Read-only: nothing is saved
 * unless you record the loan as a debt.
 */
export function LoanCalculatorPage() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const today = todayDhaka();
  const thisMonth = today.slice(0, 7);
  const accounts = useAccounts(workspace.id);
  const debts = useDebts(workspace.id, 'borrowed');

  const [startFrom, setStartFrom] = useState<StartFrom>('typed');
  const [debtId, setDebtId] = useState('');
  const [cardId, setCardId] = useState('');
  const [principal, setPrincipal] = useState('');
  const [rate, setRate] = useState('');
  const [term, setTerm] = useState('');
  const [extra, setExtra] = useState('');
  const [recording, setRecording] = useState(false);
  const [recorded, setRecorded] = useState<Debt | null>(null);

  const money = (minor: string) => formatBdt(minor, locale);
  const debtChoices = (debts.data?.debts ?? []).filter(
    (d) => (d.status === 'open' || d.status === 'overdue') && BigInt(d.outstanding) > 0n,
  );
  const cardChoices = (accounts.data?.accounts ?? []).filter(
    (a) => a.type === 'credit_card' && !a.archived && BigInt(a.balance) > 0n,
  );

  const pickDebt = (id: string) => {
    setDebtId(id);
    const debt = debtChoices.find((d) => d.id === id);
    if (!debt) return;
    setPrincipal(amountInputValue(debt.outstanding, locale));
    const left = monthsUntil(debt.dueDate, today);
    if (left !== null) setTerm(locale === 'bn' ? toBanglaDigits(String(left)) : String(left));
  };
  const pickCard = (id: string) => {
    setCardId(id);
    const card = cardChoices.find((a) => a.id === id);
    if (card) setPrincipal(amountInputValue(card.balance, locale));
  };

  const principalMinor = parseTransactionAmount(principal);
  const rateBps = rate.trim() ? parseRateBps(rate) : null;
  const months = term.trim() ? parseTermMonths(term) : null;
  const extraMinor = extra.trim() ? parseAmountInput(extra) : '0';
  const errors = {
    principal: principal.trim() && principalMinor === null ? tr('loanCalc.invalidPrincipal') : null,
    rate: rate.trim() && rateBps === null ? tr('loanCalc.invalidRate') : null,
    term: term.trim() && months === null ? tr('loanCalc.invalidTerm') : null,
    extra: extraMinor === null ? tr('loanCalc.invalidExtra') : null,
  };
  const inputs =
    principalMinor !== null && rateBps !== null && months !== null && extraMinor !== null
      ? { principal: principalMinor, annualRateBps: rateBps, months, extra: extraMinor }
      : null;
  const plan: LoanPlan | null = inputs ? loanPlan({ ...inputs, thisMonth }) : null;

  return (
    <>
      <PageHeader
        title={tr('nav.calculators.loan')}
        subtitle={tr('loanCalc.subtitle')}
        actions={plan ? <PrintButton /> : null}
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] print:grid-cols-1">
        <Card className="grid content-start gap-4 print:hidden">
          <Label>
            {tr('loanCalc.startFrom')}
            <Select value={startFrom} onChange={(e) => setStartFrom(e.target.value as StartFrom)}>
              <option value="typed">{tr('loanCalc.start.typed')}</option>
              <option value="debt">{tr('loanCalc.start.debt')}</option>
              <option value="card">{tr('loanCalc.start.card')}</option>
            </Select>
          </Label>

          {startFrom === 'debt' ? (
            <Source
              query={debts}
              empty={debts.data && debtChoices.length === 0}
              emptyText={tr('loanCalc.noDebts')}
              emptyLink={{ href: '/debt', label: tr('loanCalc.viewDebts') }}
            >
              <Label>
                {tr('loanCalc.debt')}
                <Select
                  value={debtId}
                  disabled={!debts.data}
                  onChange={(e) => pickDebt(e.target.value)}
                >
                  <option value="">{tr('loanCalc.chooseDebt')}</option>
                  {debtChoices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {`${d.name} · ${money(d.outstanding)}`}
                    </option>
                  ))}
                </Select>
                {debtId ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    {tr('loanCalc.debtHint')}
                  </span>
                ) : null}
              </Label>
            </Source>
          ) : startFrom === 'card' ? (
            <Source
              query={accounts}
              empty={accounts.data && cardChoices.length === 0}
              emptyText={tr('loanCalc.noCards')}
              emptyLink={{ href: '/accounts', label: tr('loanCalc.viewAccounts') }}
            >
              <Label>
                {tr('loanCalc.card')}
                <Select
                  value={cardId}
                  disabled={!accounts.data}
                  onChange={(e) => pickCard(e.target.value)}
                >
                  <option value="">{tr('loanCalc.chooseCard')}</option>
                  {cardChoices.map((a) => (
                    <option key={a.id} value={a.id}>
                      {`${a.name} · ${money(a.balance)}`}
                    </option>
                  ))}
                </Select>
                {cardId ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    {tr('loanCalc.cardHint')}
                  </span>
                ) : null}
              </Label>
            </Source>
          ) : null}

          <Label>
            {tr('loanCalc.principal')}
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder={tr('common.amountPlaceholder')}
              value={principal}
              aria-invalid={Boolean(errors.principal)}
              onChange={(e) => setPrincipal(e.target.value)}
            />
            <FieldError>{errors.principal}</FieldError>
          </Label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Label>
              {tr('loanCalc.rate')}
              <Input
                inputMode="decimal"
                autoComplete="off"
                value={rate}
                aria-invalid={Boolean(errors.rate)}
                onChange={(e) => setRate(e.target.value)}
              />
              <FieldError>{errors.rate}</FieldError>
            </Label>
            <Label>
              {tr('loanCalc.term')}
              <Input
                inputMode="numeric"
                autoComplete="off"
                value={term}
                aria-invalid={Boolean(errors.term)}
                onChange={(e) => setTerm(e.target.value)}
              />
              <FieldError>{errors.term}</FieldError>
            </Label>
          </div>
          <Label>
            {tr('loanCalc.extra')}
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder={tr('common.amountPlaceholder')}
              value={extra}
              aria-invalid={Boolean(errors.extra)}
              onChange={(e) => setExtra(e.target.value)}
            />
            <FieldError>{errors.extra}</FieldError>
          </Label>

          <p className="flex gap-2 text-xs text-muted-foreground">
            <Info aria-hidden className="size-4 shrink-0" />
            {tr('loanCalc.note')}
          </p>
        </Card>

        <div className="grid min-w-0 content-start gap-4">
          {/* Announce the headline only, not the whole column on every keystroke. */}
          <p className="sr-only" aria-live="polite">
            {plan ? tr('loanCalc.liveResult', { amount: money(plan.monthly) }) : ''}
          </p>
          {!plan || !inputs ? (
            <Card>
              <p className="text-sm text-muted-foreground">{tr('loanCalc.prompt')}</p>
            </Card>
          ) : (
            <>
              <Card className="grid gap-3">
                <div className="hidden gap-1 text-sm print:grid">
                  <p className="font-semibold">
                    {tr(
                      inputs.extra === '0' ? 'loanCalc.printSummary' : 'loanCalc.printSummaryExtra',
                      {
                        amount: money(inputs.principal),
                        rate:
                          locale === 'bn'
                            ? toBanglaDigits(formatRate(inputs.annualRateBps))
                            : formatRate(inputs.annualRateBps),
                        months: inputs.months,
                        extra: money(inputs.extra),
                      },
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">{tr('loanCalc.note')}</p>
                </div>
                <div className="grid gap-1">
                  <p className="text-sm font-semibold text-muted-foreground">
                    {tr('loanCalc.monthly')}
                  </p>
                  <p className="text-3xl font-bold tabular-nums" data-testid="loan-monthly">
                    {money(plan.monthly)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {plan.payments === 1
                      ? tr('loanCalc.onePayment', { month: formatMonth(plan.firstMonth, locale) })
                      : tr('loanCalc.payments', {
                          count: plan.payments,
                          from: formatMonth(plan.firstMonth, locale),
                          to: formatMonth(plan.lastMonth, locale),
                        })}
                  </p>
                </div>
                <dl className="grid gap-1 text-sm" data-testid="loan-totals">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{tr('loanCalc.total')}</dt>
                    <dd className="font-semibold tabular-nums">{money(plan.total)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{tr('loanCalc.interest')}</dt>
                    <dd className="font-semibold tabular-nums">{money(plan.interest)}</dd>
                  </div>
                  {plan.finalPayment !== plan.monthly && inputs.extra === '0' ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{tr('loanCalc.finalPayment')}</dt>
                      <dd className="font-semibold tabular-nums">{money(plan.finalPayment)}</dd>
                    </div>
                  ) : null}
                </dl>
                {inputs.extra === '0' && plan.payments < inputs.months ? (
                  <p className="text-xs text-muted-foreground" data-testid="loan-ends-early">
                    {tr('loanCalc.endsEarly', { count: inputs.months - plan.payments })}
                  </p>
                ) : null}
                {plan.saving ? (
                  <p className="text-sm" data-testid="loan-extra">
                    {plan.saving.months === 0
                      ? tr('loanCalc.extraNone', { amount: money(inputs.extra) })
                      : tr(
                          plan.saving.months === 1
                            ? 'loanCalc.extraSavingOne'
                            : 'loanCalc.extraSaving',
                          {
                            amount: money(inputs.extra),
                            count: plan.saving.months,
                            interest: money(plan.saving.interest),
                          },
                        )}
                  </p>
                ) : null}
                {canWrite && startFrom === 'typed' ? (
                  <div className="flex flex-wrap items-center gap-3 print:hidden">
                    <Button variant="primary" onClick={() => setRecording(true)}>
                      <Plus />
                      {tr('loanCalc.record')}
                    </Button>
                    {recorded ? (
                      <p role="status" className="text-sm font-semibold text-success">
                        {tr('loanCalc.recorded', { name: recorded.name })}{' '}
                        <Link href="/debt" className="underline">
                          {tr('loanCalc.viewDebts')}
                        </Link>
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </Card>

              <FitCard
                payment={(BigInt(plan.monthly) + BigInt(inputs.extra)).toString()}
                thisMonth={thisMonth}
              />
            </>
          )}
        </div>
      </div>

      {plan ? (
        <div className="mt-4">
          <ScheduleCard plan={plan} today={today} />
        </div>
      ) : null}

      {plan && inputs && startFrom === 'typed' ? (
        <DebtDialog
          open={recording}
          onOpenChange={setRecording}
          direction="borrowed"
          prefill={{ amount: inputs.principal, dueDate: lastDayOf(plan.lastMonth) }}
          onCreated={setRecorded}
        />
      ) : null}
    </>
  );
}

/** A picker's data source: an error with retry, an empty message, or the picker itself. */
function Source({
  query,
  empty,
  emptyText,
  emptyLink,
  children,
}: {
  query: { isError: boolean; error: unknown; refetch: () => unknown };
  empty: boolean | undefined;
  emptyText: string;
  emptyLink: { href: string; label: string };
  children: React.ReactNode;
}) {
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (empty) {
    return (
      <p className="text-sm text-muted-foreground">
        {emptyText}{' '}
        <Link href={emptyLink.href} className="font-semibold text-brand-accent underline">
          {emptyLink.label}
        </Link>
      </p>
    );
  }
  return <>{children}</>;
}

/** The monthly payment next to what you've been saving (income minus expenses). */
function FitCard({ payment, thisMonth }: { payment: string; thisMonth: string }) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const report = useCashflowReport(workspace.id, {
    from: shiftMonth(thisMonth, -PACE_WINDOW_MONTHS),
    to: shiftMonth(thisMonth, -1),
  });
  const money = (minor: string) => formatBdt(minor, locale);

  if (report.isError) {
    return <ErrorState error={report.error} onRetry={() => void report.refetch()} />;
  }
  if (!report.data) {
    return (
      <Card aria-busy="true" className="grid gap-2">
        <span className="sr-only">{tr('common.loading')}</span>
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-4 w-full" />
      </Card>
    );
  }
  const net = windowNet(report.data, thisMonth);
  const average = net ? BigInt(monthlyAverage(net.totalNet, net.months)) : null;
  const left = average === null ? null : average - BigInt(payment);

  return (
    <Card className="grid gap-2 print:hidden" data-testid="loan-fit">
      <h2 className="font-semibold">{tr('loanCalc.fit.title')}</h2>
      {!net || average === null || left === null ? (
        <p className="text-sm text-muted-foreground">{tr('savingsCalc.pace.none')}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {net.months === 1
              ? tr('savingsCalc.pace.windowOne')
              : tr('savingsCalc.pace.window', { count: net.months })}
          </p>
          <p className="text-sm">
            {average >= 0n
              ? tr('savingsCalc.pace.average', { amount: money(average.toString()) })
              : tr('savingsCalc.pace.negative', { amount: money((-average).toString()) })}
          </p>
          {left >= 0n ? (
            <p className="flex items-start gap-2 text-sm font-semibold text-success">
              <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                {tr('loanCalc.fit.left', {
                  payment: money(payment),
                  amount: money(left.toString()),
                })}
              </span>
            </p>
          ) : (
            <p className="flex items-start gap-2 text-sm font-semibold text-warning">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                {tr('loanCalc.fit.short', {
                  payment: money(payment),
                  amount: money((-left).toString()),
                })}
              </span>
            </p>
          )}
          <p className="text-xs text-muted-foreground">{tr('loanCalc.fit.note')}</p>
        </>
      )}
      <Link href="/reports/cashflow" className="text-sm font-semibold text-brand-accent underline">
        {tr('savingsCalc.pace.report')}
      </Link>
    </Card>
  );
}

/** Month-by-month payments, the first 12 until "Show all"; printing shows every row. */
function ScheduleCard({ plan, today }: { plan: LoanPlan; today: string }) {
  const tr = useT();
  const locale = useLocale();
  const [all, setAll] = useState(false);
  const money = (minor: string) => formatBdt(minor, locale);
  const long = plan.schedule.length > SCHEDULE_PREVIEW;

  const download = () => {
    const blob = new Blob([scheduleCsv(plan.schedule)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ajkerhisab-loan-schedule-${today}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Panel
      id="loan-schedule"
      title={tr('loanCalc.schedule')}
      action={
        <Button variant="secondary" className="print:hidden" onClick={download}>
          <Download />
          {tr('reports.export')}
        </Button>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className={th}>
                {tr('loanCalc.col.month')}
              </th>
              <th scope="col" className={`${th} text-right`}>
                {tr('loanCalc.col.payment')}
              </th>
              <th scope="col" className={`${th} text-right`}>
                {tr('loanCalc.col.principal')}
              </th>
              <th scope="col" className={`${th} text-right`}>
                {tr('loanCalc.col.interest')}
              </th>
              <th scope="col" className={`${th} text-right`}>
                {tr('loanCalc.col.balance')}
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.schedule.map((row, i) => (
              <tr
                key={row.month}
                className={
                  !all && i >= SCHEDULE_PREVIEW ? 'hidden border-b print:table-row' : 'border-b'
                }
              >
                <th scope="row" className={`${td} font-normal`}>
                  {formatMonth(row.month, locale)}
                </th>
                <td className={`${td} text-right`}>{money(row.payment)}</td>
                <td className={`${td} text-right`}>{money(row.principal)}</td>
                <td className={`${td} text-right`}>{money(row.interest)}</td>
                <td className={`${td} text-right`}>{money(row.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {long ? (
        <Button
          variant="ghost"
          className="justify-self-start print:hidden"
          onClick={() => setAll(!all)}
        >
          {all ? tr('loanCalc.showLess') : tr('loanCalc.showAll', { count: plan.schedule.length })}
        </Button>
      ) : null}
    </Panel>
  );
}

/** The last day of a YYYY-MM month, as YYYY-MM-DD. */
function lastDayOf(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
