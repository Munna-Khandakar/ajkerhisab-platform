'use client';

import { AlertTriangle, CheckCircle2, Info, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Goal } from '@ajkerhisab/contracts';
import { formatMonth } from '@ajkerhisab/i18n';
import { Button, Card, FieldError, Input, Label, Select, Skeleton } from '@ajkerhisab/ui';
import { amountInputValue, formatBdt, parseAmountInput, parseTransactionAmount } from '@/lib/money';
import { useAccounts, useCashflowReport, useGoals } from '@/lib/queries';
import { shiftMonth } from '@/lib/report-period';
import {
  paceCheck,
  PACE_WINDOW_MONTHS,
  savingsPlan,
  windowNet,
  type SavingsPlan,
} from '@/lib/savings-plan';
import { todayDhaka, useCanWriteFinance } from '../accounts/shared';
import { useSession } from '../app-providers';
import { GoalDialog } from '../goals/goal-dialog';
import { useLocale, useT } from '../i18n-provider';
import { ErrorState, PageHeader } from '../states';

type StartFrom = 'liquid' | 'account' | 'goal' | 'typed';

/**
 * The in-app savings calculator (P5-03, FR-CALC-002): the public calculator's arithmetic, started
 * from your own balances or a goal, compared with what you've actually been saving. Read-only:
 * it saves nothing until you choose to create a goal from the plan.
 */
export function SavingsCalculatorPage() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const today = todayDhaka();
  const thisMonth = today.slice(0, 7);
  const accounts = useAccounts(workspace.id);
  const goals = useGoals(workspace.id);
  const cashflow = useCashflowReport(workspace.id, {
    from: shiftMonth(thisMonth, -PACE_WINDOW_MONTHS),
    to: shiftMonth(thisMonth, -1),
  });

  const [target, setTarget] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [startFrom, setStartFrom] = useState<StartFrom>('liquid');
  const [accountId, setAccountId] = useState('');
  const [goalId, setGoalId] = useState('');
  const [typed, setTyped] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Goal | null>(null);

  const money = (minor: string) => formatBdt(minor, locale);
  const accountChoices = (accounts.data?.accounts ?? []).filter(
    (a) => a.class === 'asset' && !a.archived,
  );
  const goalChoices = (goals.data?.goals ?? []).filter((g) => g.status === 'active');
  const goal = goalChoices.find((g) => g.id === goalId);

  const pickGoal = (id: string) => {
    setGoalId(id);
    const picked = goalChoices.find((g) => g.id === id);
    if (!picked) return;
    setTarget(amountInputValue(picked.target, locale));
    if (picked.targetDate && picked.targetDate >= today) setTargetDate(picked.targetDate);
  };

  // The starting amount, in minor units; null while it can't be known (or is invalid).
  const typedMinor = typed.trim() ? parseAmountInput(typed) : '0';
  const start: string | null =
    startFrom === 'liquid'
      ? (accounts.data?.summary.liquid ?? null)
      : startFrom === 'account'
        ? (accountChoices.find((a) => a.id === accountId)?.balance ?? null)
        : startFrom === 'goal'
          ? (goal?.saved ?? null)
          : typedMinor;

  const targetMinor = parseTransactionAmount(target);
  const targetError = target.trim() && targetMinor === null ? tr('goals.form.invalidAmount') : null;
  const plan: SavingsPlan | null =
    targetMinor !== null && targetDate && start !== null
      ? savingsPlan({ target: targetMinor, saved: start, targetDate, today })
      : null;
  const dateError =
    plan && !plan.ok
      ? tr(plan.problem === 'past_date' ? 'savingsCalc.pastDate' : 'savingsCalc.tooFar')
      : targetMinor !== null && !targetDate
        ? tr('savingsCalc.dateRequired')
        : null;

  return (
    <>
      <PageHeader title={tr('nav.calculators.savings')} subtitle={tr('savingsCalc.subtitle')} />

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="grid content-start gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Label>
              {tr('savingsCalc.target')}
              <Input
                inputMode="decimal"
                autoComplete="off"
                placeholder={tr('common.amountPlaceholder')}
                value={target}
                aria-invalid={Boolean(targetError)}
                onChange={(e) => setTarget(e.target.value)}
              />
              <FieldError>{targetError}</FieldError>
            </Label>
            <Label>
              {tr('savingsCalc.targetDate')}
              <Input
                type="date"
                min={today}
                value={targetDate}
                aria-invalid={Boolean(dateError)}
                onChange={(e) => setTargetDate(e.target.value)}
              />
              <FieldError>{dateError}</FieldError>
            </Label>
          </div>

          <Label>
            {tr('savingsCalc.startFrom')}
            <Select value={startFrom} onChange={(e) => setStartFrom(e.target.value as StartFrom)}>
              <option value="liquid">{tr('savingsCalc.start.liquid')}</option>
              <option value="account">{tr('savingsCalc.start.account')}</option>
              <option value="goal">{tr('savingsCalc.start.goal')}</option>
              <option value="typed">{tr('savingsCalc.start.typed')}</option>
            </Select>
          </Label>

          {accounts.isError && (startFrom === 'liquid' || startFrom === 'account') ? (
            // Only these two start options need accounts; a goal or a typed amount still works.
            <ErrorState error={accounts.error} onRetry={() => void accounts.refetch()} />
          ) : startFrom === 'account' && !accounts.data ? (
            <div aria-busy="true" className="grid gap-2">
              <span className="sr-only">{tr('common.loading')}</span>
              <Skeleton className="h-10 w-full" />
            </div>
          ) : startFrom === 'account' ? (
            <Label>
              {tr('savingsCalc.account')}
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">{tr('savingsCalc.chooseAccount')}</option>
                {accountChoices.map((a) => (
                  <option key={a.id} value={a.id}>
                    {`${a.name} · ${money(a.balance)}`}
                  </option>
                ))}
              </Select>
            </Label>
          ) : startFrom === 'goal' ? (
            goals.isError ? (
              <ErrorState error={goals.error} onRetry={() => void goals.refetch()} />
            ) : goals.data && goalChoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {tr('savingsCalc.noGoals')}{' '}
                <Link href="/goals" className="font-semibold text-brand-accent underline">
                  {tr('savingsCalc.viewGoals')}
                </Link>
              </p>
            ) : (
              <Label>
                {tr('savingsCalc.goal')}
                <Select
                  value={goalId}
                  disabled={!goals.data}
                  onChange={(e) => pickGoal(e.target.value)}
                >
                  <option value="">{tr('savingsCalc.chooseGoal')}</option>
                  {goalChoices.map((g) => (
                    <option key={g.id} value={g.id}>
                      {`${g.name} · ${money(g.saved)}`}
                    </option>
                  ))}
                </Select>
                {goal ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    {tr('savingsCalc.goalHint')}
                  </span>
                ) : null}
              </Label>
            )
          ) : startFrom === 'typed' ? (
            <Label>
              {tr('savingsCalc.saved')}
              <Input
                inputMode="decimal"
                autoComplete="off"
                placeholder={tr('common.amountPlaceholder')}
                value={typed}
                aria-invalid={typedMinor === null}
                onChange={(e) => setTyped(e.target.value)}
              />
              <FieldError>{typedMinor === null ? tr('savingsCalc.invalidSaved') : null}</FieldError>
            </Label>
          ) : null}

          {startFrom !== 'typed' && !(accounts.isError && startFrom !== 'goal') ? (
            <div className="grid gap-1 rounded-md bg-muted/50 p-3 text-sm">
              {start !== null ? (
                <p className="font-semibold">
                  {tr('savingsCalc.startAmount', { amount: money(start) })}
                </p>
              ) : startFrom === 'liquid' ? (
                <Skeleton className="h-5 w-48" />
              ) : null}
              {startFrom === 'liquid' ? (
                <p className="text-muted-foreground">{tr('savingsCalc.liquidHint')}</p>
              ) : null}
            </div>
          ) : null}

          <p className="flex gap-2 text-xs text-muted-foreground">
            <Info aria-hidden className="size-4 shrink-0" />
            {tr('savingsCalc.note')}
          </p>
        </Card>

        <div className="grid min-w-0 content-start gap-4">
          {/* Announce the headline only, not the whole column on every keystroke. */}
          <p className="sr-only" aria-live="polite">
            {plan?.ok && start !== null
              ? tr('savingsCalc.liveResult', { amount: money(plan.monthly) })
              : ''}
          </p>
          {!plan?.ok || start === null ? (
            <Card>
              <p className="text-sm text-muted-foreground">{tr('savingsCalc.prompt')}</p>
            </Card>
          ) : (
            <>
              <Card className="grid gap-2">
                <p className="text-sm font-semibold text-muted-foreground">
                  {tr('savingsCalc.monthly')}
                </p>
                <p className="text-3xl font-bold tabular-nums" data-testid="savings-monthly">
                  {money(plan.monthly)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {plan.months === 1
                    ? tr('savingsCalc.oneMonth', { month: formatMonth(thisMonth, locale) })
                    : tr('savingsCalc.months', {
                        count: plan.months,
                        from: formatMonth(thisMonth, locale),
                        to: formatMonth(targetDate.slice(0, 7), locale),
                      })}
                </p>
                <p className="text-sm">
                  {plan.remaining === '0'
                    ? tr('savingsCalc.covered')
                    : tr('savingsCalc.remaining', {
                        amount: money(plan.remaining),
                        start: money(BigInt(start) > 0n ? start : '0'),
                      })}
                </p>
                {canWrite && startFrom !== 'goal' ? (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <Button variant="primary" onClick={() => setCreating(true)}>
                      <Plus />
                      {tr('savingsCalc.createGoal')}
                    </Button>
                    {created ? (
                      <p role="status" className="text-sm font-semibold text-success">
                        {tr('savingsCalc.created', { name: created.name })}{' '}
                        <Link href="/goals" className="underline">
                          {tr('savingsCalc.viewGoals')}
                        </Link>
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </Card>

              <PaceCard report={cashflow} plan={plan} thisMonth={thisMonth} />
            </>
          )}
        </div>
      </div>

      {plan?.ok && targetMinor !== null ? (
        <GoalDialog
          open={creating}
          onOpenChange={setCreating}
          prefill={{
            target: targetMinor,
            targetDate,
            linkedAccountId: startFrom === 'account' && accountId ? accountId : null,
          }}
          onCreated={setCreated}
        />
      ) : null}
    </>
  );
}

/** What you've been saving (income minus expenses) next to what the plan needs. */
function PaceCard({
  report,
  plan,
  thisMonth,
}: {
  report: ReturnType<typeof useCashflowReport>;
  plan: Extract<SavingsPlan, { ok: true }>;
  thisMonth: string;
}) {
  const tr = useT();
  const locale = useLocale();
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
  const check = net
    ? paceCheck({
        totalNet: net.totalNet,
        windowMonths: net.months,
        monthly: plan.monthly,
        remaining: plan.remaining,
        thisMonth,
      })
    : null;
  const average = check ? BigInt(check.average) : 0n;

  return (
    <Card className="grid gap-2" data-testid="savings-pace">
      <h2 className="font-semibold">{tr('savingsCalc.pace.title')}</h2>
      {!net || !check ? (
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
              ? tr('savingsCalc.pace.average', { amount: money(check.average) })
              : tr('savingsCalc.pace.negative', { amount: money((-average).toString()) })}
          </p>
          {plan.remaining === '0' ? null : check.shortfall === null ? (
            <p className="flex items-start gap-2 text-sm font-semibold text-success">
              <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                {tr('savingsCalc.pace.covers')}{' '}
                {check.reachMonth
                  ? tr('savingsCalc.pace.reach', { month: formatMonth(check.reachMonth, locale) })
                  : null}
              </span>
            </p>
          ) : (
            <p className="flex items-start gap-2 text-sm font-semibold text-warning">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                {tr('savingsCalc.pace.short', { amount: money(check.shortfall) })}{' '}
                {check.reachMonth
                  ? tr('savingsCalc.pace.reach', { month: formatMonth(check.reachMonth, locale) })
                  : tr('savingsCalc.pace.noEstimate')}
              </span>
            </p>
          )}
          <p className="text-xs text-muted-foreground">{tr('savingsCalc.pace.note')}</p>
        </>
      )}
      <Link href="/reports/cashflow" className="text-sm font-semibold text-brand-accent underline">
        {tr('savingsCalc.pace.report')}
      </Link>
    </Card>
  );
}
