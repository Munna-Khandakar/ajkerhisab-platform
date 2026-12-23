'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FolderOpen, Info, LoaderCircle, Plus, Save, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { BANGLADESH_TAX_RULE } from '@ajkerhisab/calculators';
import {
  MAX_TAX_SCENARIOS,
  taxScenarioNameSchema,
  type Goal,
  type TaxIncome,
  type TaxIncomeYear,
  type TaxpayerCategory,
  type TaxScenario,
} from '@ajkerhisab/contracts';
import { formatDate, localizeDigits } from '@ajkerhisab/i18n';
import {
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Select,
  Skeleton,
} from '@ajkerhisab/ui';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatBdt, parseAmountInput } from '@/lib/money';
import { keys, useTaxIncome, useTaxScenarios } from '@/lib/queries';
import {
  coversDate,
  currentIncomeYear,
  defaultCategoryIds,
  emptyForm,
  formFromInputs,
  TAX_INCOME_YEARS,
  taxPlan,
  type TaxField,
  type TaxForm,
  type TaxPlan,
} from '@/lib/tax-plan';
import { todayDhaka, useCanWriteFinance, useFormatDay } from '../accounts/shared';
import { useSession } from '../app-providers';
import { GoalDialog } from '../goals/goal-dialog';
import { useLocale, useT } from '../i18n-provider';
import { PrintButton } from '../reports/controls';
import { Panel, td, th } from '../reports/panel';
import { ErrorState, PageHeader } from '../states';

const CATEGORIES: TaxpayerCategory[] = [
  'general',
  'womenSenior',
  'disabilityThirdGender',
  'gazetted',
];

/**
 * The in-app income tax estimate (P5-07, FR-CALC-005..007): the public calculator's rule, fed
 * with the income you've recorded for the income year (plus recurring income still to come),
 * less exemptions you've verified yourself. Scenarios save the inputs, never a computed tax.
 */
export function TaxCalculatorPage() {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const canWrite = useCanWriteFinance();
  const formatDay = useFormatDay();
  const today = todayDhaka();
  const [incomeYear, setIncomeYear] = useState<TaxIncomeYear>(() => currentIncomeYear(today));
  const income = useTaxIncome(workspace.id, incomeYear);
  // `null` until you change the categories: then the defaults follow the loaded income.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [form, setForm] = useState<Omit<TaxForm, 'categoryIds'>>(() => emptyForm());
  const [opened, setOpened] = useState<TaxScenario | null>(null);
  // Kept as a key so it follows a language switch.
  const [notice, setNotice] = useState<{ key: 'saved' | 'opened'; name: string } | null>(null);
  const [creatingGoal, setCreatingGoal] = useState(false);
  const [goal, setGoal] = useState<Goal | null>(null);
  // Open while it holds values or you open it; never shut by itself while you type in it.
  const [adjustmentsOpen, setAdjustmentsOpen] = useState(false);

  const data = income.data && income.data.incomeYear === incomeYear ? income.data : null;
  const categoryIds = picked ?? (data ? defaultCategoryIds(data) : []);
  const fullForm: TaxForm = { ...form, categoryIds };
  const plan = taxPlan(fullForm, data, incomeYear);
  const year = (y: string) => localizeDigits(y, locale);
  const set = <K extends keyof TaxForm>(field: K, value: TaxForm[K]) =>
    setForm((f) => ({ ...f, [field]: value }));
  const error = (field: TaxField) =>
    plan.errors[field] && (field !== 'confirmed' || plan.taxable !== null)
      ? tr(`taxCalc.error.${plan.errors[field]}`)
      : null;

  const open = (scenario: TaxScenario) => {
    const next = formFromInputs(scenario.inputs, locale);
    setIncomeYear(scenario.incomeYear);
    setForm(next);
    setPicked(next.categoryIds);
    setAdjustmentsOpen(hasAdjustments(next));
    setOpened(scenario);
    setNotice({ key: 'opened', name: scenario.name });
  };
  const known = data ? new Set(data.categories.map((c) => c.categoryId)) : null;
  const missing =
    form.source === 'records' && known && picked ? picked.some((id) => !known.has(id)) : false;

  const yearEnd = `${Number(incomeYear.slice(0, 4)) + 1}-06-30`;
  const owed = plan.result?.remaining.minor ?? 0n;

  return (
    <>
      <PageHeader
        title={tr('nav.calculators.tax')}
        subtitle={tr('taxCalc.subtitle')}
        actions={plan.result ? <PrintButton /> : null}
      />

      {coversDate(today) ? null : (
        <p
          role="note"
          data-testid="tax-year-not-covered"
          className="mb-4 flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>{tr('taxCalc.yearNotCovered', { year: year(TAX_INCOME_YEARS.at(-1)!) })}</span>
        </p>
      )}

      <div
        role="note"
        data-testid="tax-advice"
        className="mb-4 flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
      >
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="grid gap-1">
          <p className="font-semibold">{tr('taxCalc.advice')}</p>
          <p className="text-muted-foreground">{tr('taxCalc.scope')}</p>
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] print:grid-cols-1">
        <Card className="grid content-start gap-4 print:hidden">
          <div className="grid gap-4">
            <Label>
              {tr('taxCalc.incomeYear')}
              <Select
                value={incomeYear}
                onChange={(e) => setIncomeYear(e.target.value as TaxIncomeYear)}
              >
                {TAX_INCOME_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {tr('taxCalc.incomeYearOption', {
                      year: year(y),
                      assessment: year(BANGLADESH_TAX_RULE.years[y]),
                    })}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              {tr('taxCalc.incomeFrom')}
              <Select
                value={form.source}
                onChange={(e) => set('source', e.target.value as TaxForm['source'])}
              >
                <option value="records">{tr('taxCalc.incomeFrom.records')}</option>
                <option value="typed">{tr('taxCalc.incomeFrom.typed')}</option>
              </Select>
            </Label>
          </div>

          {form.source === 'records' ? (
            income.isError ? (
              <ErrorState error={income.error} onRetry={() => void income.refetch()} />
            ) : !data ? (
              <div aria-busy="true" className="grid gap-2">
                <span className="sr-only">{tr('common.loading')}</span>
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            ) : (
              <>
                <fieldset className="grid gap-2" data-testid="tax-categories">
                  <legend className="mb-1 text-sm font-semibold">{tr('taxCalc.categories')}</legend>
                  {data.categories.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{tr('taxCalc.noCategories')}</p>
                  ) : (
                    data.categories.map((c) => (
                      <label key={c.categoryId} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={categoryIds.includes(c.categoryId)}
                          onChange={(e) =>
                            setPicked(
                              e.target.checked
                                ? [...categoryIds, c.categoryId]
                                : categoryIds.filter((id) => id !== c.categoryId),
                            )
                          }
                        />
                        {c.archived ? tr('taxCalc.archived', { name: c.name }) : c.name}
                      </label>
                    ))
                  )}
                  <p className="text-xs text-muted-foreground">{tr('taxCalc.categoriesHint')}</p>
                  {missing ? (
                    <p className="text-xs text-warning">{tr('taxCalc.scenarios.missing')}</p>
                  ) : null}
                </fieldset>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.includeForecast}
                    onChange={(e) => set('includeForecast', e.target.checked)}
                  />
                  {tr('taxCalc.includeForecast')}
                </label>
                <AmountField
                  label={tr('taxCalc.expected', { date: formatDay(yearEnd) })}
                  hint={tr('taxCalc.expectedHint')}
                  value={form.expected}
                  error={error('expected')}
                  onChange={(v) => set('expected', v)}
                />
              </>
            )
          ) : (
            <AmountField
              label={tr('taxCalc.typedIncome')}
              value={form.typedIncome}
              error={form.typedIncome.trim() ? error('typedIncome') : null}
              onChange={(v) => set('typedIncome', v)}
            />
          )}

          <AmountField
            label={tr('taxCalc.exemptions')}
            hint={tr('taxCalc.exemptionsHint')}
            value={form.exemptions}
            error={error('exemptions')}
            onChange={(v) => set('exemptions', v)}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Label>
              {tr('taxCalc.category')}
              <Select
                value={form.category}
                onChange={(e) => set('category', e.target.value as TaxpayerCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {tr(`taxCalc.category.${c}`)}
                  </option>
                ))}
              </Select>
            </Label>
            <Label>
              {tr('taxCalc.dependants')}
              <Input
                inputMode="numeric"
                autoComplete="off"
                value={localizeDigits(form.dependants, locale)}
                aria-invalid={Boolean(error('dependants'))}
                onChange={(e) => set('dependants', e.target.value)}
              />
              <FieldError>{error('dependants')}</FieldError>
            </Label>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">{tr('taxCalc.dependantsHint')}</p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.firstTime}
              onChange={(e) => set('firstTime', e.target.checked)}
            />
            {tr('taxCalc.firstTime')}
          </label>

          <details
            className="grid gap-3 rounded-lg border p-3"
            open={adjustmentsOpen || hasAdjustments(form)}
            onToggle={(e) => setAdjustmentsOpen(e.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-semibold">
              {tr('taxCalc.adjustments')}
            </summary>
            <div className="mt-3 grid gap-3">
              <AmountField
                label={tr('taxCalc.rebate')}
                value={form.rebate}
                error={error('rebate')}
                onChange={(v) => set('rebate', v)}
              />
              <AmountField
                label={tr('taxCalc.surcharge')}
                value={form.surcharge}
                error={error('surcharge')}
                onChange={(v) => set('surcharge', v)}
              />
              <AmountField
                label={tr('taxCalc.paid')}
                value={form.paid}
                error={error('paid')}
                onChange={(v) => set('paid', v)}
              />
              <p className="text-xs text-muted-foreground">{tr('taxCalc.adjustmentsHint')}</p>
            </div>
          </details>

          <div className="grid gap-1">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={form.confirmed}
                aria-invalid={Boolean(error('confirmed'))}
                onChange={(e) => set('confirmed', e.target.checked)}
              />
              <span>{tr('taxCalc.confirm')}</span>
            </label>
            <FieldError>{error('confirmed')}</FieldError>
          </div>

          <p className="flex gap-2 text-xs text-muted-foreground">
            <Info aria-hidden className="size-4 shrink-0" />
            <span>
              {tr('taxCalc.rulesChecked', {
                date: formatDay(BANGLADESH_TAX_RULE.review.reviewedOn),
              })}{' '}
              <a
                href={BANGLADESH_TAX_RULE.source}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-brand-accent underline"
              >
                {tr('taxCalc.source')}
              </a>{' '}
              <a
                href={BANGLADESH_TAX_RULE.rebateSource}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-brand-accent underline"
              >
                {tr('taxCalc.rebateSource')}
              </a>
            </span>
          </p>
        </Card>

        <div className="grid min-w-0 content-start gap-4">
          {/* Announce the headline only, not the whole column on every keystroke. */}
          <p className="sr-only" aria-live="polite">
            {plan.result
              ? tr('taxCalc.liveResult', {
                  amount: formatBdt(plan.result.liability.minor.toString(), locale),
                })
              : ''}
          </p>
          {plan.result ? (
            <PrintedInputs form={fullForm} data={data} incomeYear={incomeYear} />
          ) : null}
          {notice ? (
            <p role="status" className="text-sm font-semibold text-success print:hidden">
              {tr(`taxCalc.scenarios.${notice.key}`, { name: notice.name })}
            </p>
          ) : null}
          {opened && opened.ruleVersion !== BANGLADESH_TAX_RULE.version ? (
            <p className="flex items-start gap-2 text-sm text-warning print:hidden">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                {tr('taxCalc.scenarios.oldRule', {
                  version: opened.ruleVersion,
                  current: BANGLADESH_TAX_RULE.version,
                })}
              </span>
            </p>
          ) : null}
          <IncomeCard plan={plan} form={fullForm} data={data} />
          {plan.result ? (
            <ResultCard result={plan.result}>
              {canWrite && owed > 0n && today < yearEnd ? (
                <div className="flex flex-wrap items-center gap-3 print:hidden">
                  <Button variant="secondary" onClick={() => setCreatingGoal(true)}>
                    <Plus />
                    {tr('taxCalc.createGoal')}
                  </Button>
                  {goal ? (
                    <p role="status" className="text-sm font-semibold text-success">
                      {tr('savingsCalc.created', { name: goal.name })}{' '}
                      <Link href="/goals" className="underline">
                        {tr('savingsCalc.viewGoals')}
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </ResultCard>
          ) : plan.taxable !== null ? (
            <Card>
              <p className="text-sm text-muted-foreground">{tr('taxCalc.prompt')}</p>
            </Card>
          ) : null}
        </div>
      </div>

      <div className="mt-4 print:hidden">
        <Scenarios
          plan={plan}
          incomeYear={incomeYear}
          opened={opened}
          canWrite={canWrite}
          onOpen={open}
          onSaved={(s) => {
            setOpened(s);
            setNotice({ key: 'saved', name: s.name });
          }}
          onDeleted={(id) => {
            if (opened?.id === id) setOpened(null);
            setNotice(null);
          }}
        />
      </div>

      {plan.result && owed > 0n ? (
        <GoalDialog
          open={creatingGoal}
          onOpenChange={setCreatingGoal}
          prefill={{ target: owed.toString(), targetDate: yearEnd, linkedAccountId: null }}
          onCreated={setGoal}
        />
      ) : null}
    </>
  );
}

function hasAdjustments(form: Omit<TaxForm, 'categoryIds'>) {
  return Boolean(form.rebate.trim() || form.surcharge.trim() || form.paid.trim());
}

function AmountField({
  label,
  hint,
  value,
  error,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  error: string | null | undefined;
  onChange: (value: string) => void;
}) {
  const tr = useT();
  return (
    <Label>
      {label}
      <Input
        inputMode="decimal"
        autoComplete="off"
        placeholder={tr('common.amountPlaceholder')}
        value={value}
        aria-invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
      <FieldError>{error}</FieldError>
    </Label>
  );
}

/** Gross income (per category, or as typed), less verified exemptions, to taxable income. */
function IncomeCard({
  plan,
  form,
  data,
}: {
  plan: TaxPlan;
  form: TaxForm;
  data: TaxIncome | null;
}) {
  const tr = useT();
  const locale = useLocale();
  const formatDay = useFormatDay();
  const money = (minor: string) => formatBdt(minor, locale);
  if (!plan.gross) return null;
  const chosen =
    form.source === 'records' && data
      ? data.categories.filter((c) => form.categoryIds.includes(c.categoryId))
      : [];
  // Recurring income already due but not recorded: counted with the forecast, shown apart.
  const showDue = form.includeForecast && chosen.some((c) => c.due !== '0');
  const row = (label: string, amount: string, strong = false, testId?: string) => (
    <div className={`flex justify-between gap-3 ${strong ? 'font-semibold' : ''}`}>
      <dt className={strong ? '' : 'text-muted-foreground'}>{label}</dt>
      <dd className="tabular-nums" data-testid={testId}>
        {money(amount)}
      </dd>
    </div>
  );

  return (
    <Panel
      id="tax-income"
      title={tr('taxCalc.income.title')}
      description={
        form.source === 'records' && data
          ? tr('taxCalc.income.asOf', { from: formatDay(data.from), asOf: formatDay(data.asOf) })
          : undefined
      }
    >
      {form.source === 'records' ? (
        chosen.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr('taxCalc.income.none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="tax-income-table">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className={th}>
                    {tr('taxCalc.col.category')}
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    {tr('taxCalc.col.actual')}
                  </th>
                  {showDue ? (
                    <th scope="col" className={`${th} text-right`}>
                      {tr('taxCalc.col.due')}
                    </th>
                  ) : null}
                  {form.includeForecast ? (
                    <th scope="col" className={`${th} text-right`}>
                      {tr('taxCalc.col.projected')}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {chosen.map((c) => (
                  <tr key={c.categoryId} className="border-b">
                    <th scope="row" className={`${td} font-normal whitespace-normal`}>
                      {c.archived ? tr('taxCalc.archived', { name: c.name }) : c.name}
                    </th>
                    <td className={`${td} text-right`}>{money(c.actual)}</td>
                    {showDue ? <td className={`${td} text-right`}>{money(c.due)}</td> : null}
                    {form.includeForecast ? (
                      <td className={`${td} text-right`}>{money(c.projected)}</td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
              {chosen.length > 1 ? (
                <tfoot>
                  <tr className="font-semibold">
                    <th scope="row" className={td}>
                      {tr('taxCalc.row.total')}
                    </th>
                    <td className={`${td} text-right`}>{money(plan.gross.actual)}</td>
                    {showDue ? (
                      <td className={`${td} text-right`}>{money(plan.gross.due)}</td>
                    ) : null}
                    {form.includeForecast ? (
                      <td className={`${td} text-right`}>{money(plan.gross.projected)}</td>
                    ) : null}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        )
      ) : null}
      <dl className="grid gap-1 text-sm">
        {form.source === 'records' && plan.gross.expected !== '0'
          ? row(tr('taxCalc.row.expected'), plan.gross.expected)
          : null}
        {row(tr('taxCalc.row.gross'), plan.gross.gross, true, 'tax-gross')}
        {plan.inputs && plan.inputs.exemptions !== '0'
          ? row(tr('taxCalc.row.exemptions'), plan.inputs.exemptions)
          : null}
        {plan.taxable !== null
          ? row(tr('taxCalc.row.taxable'), plan.taxable, true, 'tax-taxable')
          : null}
      </dl>
    </Panel>
  );
}

/** The calculator's result: the tax for the year, how it was reached, and the bands. */
function ResultCard({
  result,
  children,
}: {
  result: NonNullable<TaxPlan['result']>;
  children: React.ReactNode;
}) {
  const tr = useT();
  const locale = useLocale();
  const money = (minor: bigint) => formatBdt(minor.toString(), locale);
  const line = (label: string, amount: bigint, show = true) =>
    show ? (
      <div className="flex justify-between gap-3">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="font-semibold tabular-nums">{money(amount)}</dd>
      </div>
    ) : null;

  return (
    <Card className="grid gap-3">
      <div className="grid gap-1">
        <p className="text-sm font-semibold text-muted-foreground">{tr('taxCalc.liability')}</p>
        <p className="text-3xl font-bold tabular-nums" data-testid="tax-liability">
          {money(result.liability.minor)}
        </p>
        <p className="text-sm text-muted-foreground">
          {tr('taxCalc.assessment', {
            year: localizeDigits(result.incomeYear, locale),
            assessment: localizeDigits(result.assessmentYear, locale),
          })}
        </p>
      </div>
      <dl className="grid gap-1 text-sm" data-testid="tax-breakdown">
        {line(tr('taxCalc.threshold'), result.threshold.minor)}
        {line(tr('taxCalc.slab'), result.slab.minor)}
        {line(tr('taxCalc.minimum'), result.minimum.minor, result.minimum.minor > 0n)}
        {line(tr('taxCalc.lessRebate'), result.rebate.minor, result.rebate.minor > 0n)}
        {line(tr('taxCalc.addSurcharge'), result.surcharge.minor, result.surcharge.minor > 0n)}
        {line(tr('taxCalc.lessPaid'), result.paid.minor, result.paid.minor > 0n)}
        {result.paid.minor > 0n
          ? result.excess.minor > 0n
            ? line(tr('taxCalc.excess'), result.excess.minor)
            : line(tr('taxCalc.remaining'), result.remaining.minor)
          : null}
      </dl>
      <details className="text-sm print:hidden">
        <summary className="cursor-pointer font-semibold">{tr('taxCalc.bands')}</summary>
        <BandTable result={result} testId="tax-bands" />
      </details>
      {/* A closed <details> doesn't print, so the printout gets its own copy. */}
      <div className="hidden text-sm print:block">
        <p className="font-semibold">{tr('taxCalc.bands')}</p>
        <BandTable result={result} />
      </div>
      <p className="hidden text-xs text-muted-foreground print:block">{tr('taxCalc.advice')}</p>
      {children}
    </Card>
  );
}

function BandTable({
  result,
  testId,
}: {
  result: NonNullable<TaxPlan['result']>;
  testId?: string;
}) {
  const tr = useT();
  const locale = useLocale();
  const money = (minor: bigint) => formatBdt(minor.toString(), locale);
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid={testId}>
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className={th}>
              {tr('taxCalc.col.rate')}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {tr('taxCalc.col.bandIncome')}
            </th>
            <th scope="col" className={`${th} text-right`}>
              {tr('taxCalc.col.tax')}
            </th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r, i) => (
            <tr key={i} className="border-b">
              <th scope="row" className={`${td} font-normal`}>
                {localizeDigits(`${r.rate}%`, locale)}
              </th>
              <td className={`${td} text-right`}>{money(r.income.minor)}</td>
              <td className={`${td} text-right`}>{money(r.tax.minor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The inputs, for the printout only (the input card doesn't print). FR-CALC-008. */
function PrintedInputs({
  form,
  data,
  incomeYear,
}: {
  form: TaxForm;
  data: TaxIncome | null;
  incomeYear: TaxIncomeYear;
}) {
  const tr = useT();
  const locale = useLocale();
  const yesNo = (v: boolean) => tr(v ? 'common.yes' : 'common.no');
  const amount = (text: string) => {
    const minor = text.trim() ? parseAmountInput(text) : '0';
    return minor === null ? text : formatBdt(minor, locale);
  };
  const names =
    data?.categories
      .filter((c) => form.categoryIds.includes(c.categoryId))
      .map((c) => c.name)
      .join(', ') ?? '';
  const rows: [string, string][] = [
    [
      tr('taxCalc.incomeYear'),
      tr('taxCalc.incomeYearOption', {
        year: localizeDigits(incomeYear, locale),
        assessment: localizeDigits(BANGLADESH_TAX_RULE.years[incomeYear], locale),
      }),
    ],
    [tr('taxCalc.incomeFrom'), tr(`taxCalc.incomeFrom.${form.source}`)],
    ...(form.source === 'records'
      ? ([
          [tr('taxCalc.categories'), names || tr('taxCalc.income.none')],
          [tr('taxCalc.includeForecast'), yesNo(form.includeForecast)],
        ] as [string, string][])
      : []),
    [tr('taxCalc.exemptions'), amount(form.exemptions)],
    [tr('taxCalc.category'), tr(`taxCalc.category.${form.category}`)],
    [tr('taxCalc.dependants'), localizeDigits(form.dependants.trim() || '0', locale)],
    [tr('taxCalc.firstTime'), yesNo(form.firstTime)],
    [tr('taxCalc.rebate'), amount(form.rebate)],
    [tr('taxCalc.surcharge'), amount(form.surcharge)],
    [tr('taxCalc.paid'), amount(form.paid)],
    [tr('taxCalc.confirm'), yesNo(form.confirmed)],
  ];
  return (
    <section className="hidden gap-1 text-sm print:grid" aria-hidden>
      <p className="font-semibold">{tr('taxCalc.print.inputs')}</p>
      <dl className="grid gap-1">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Saved scenarios: inputs only, in the workspace (FR-CALC-012). */
function Scenarios({
  plan,
  incomeYear,
  opened,
  canWrite,
  onOpen,
  onSaved,
  onDeleted,
}: {
  plan: TaxPlan;
  incomeYear: TaxIncomeYear;
  opened: TaxScenario | null;
  canWrite: boolean;
  onOpen: (s: TaxScenario) => void;
  onSaved: (s: TaxScenario) => void;
  onDeleted: (id: string) => void;
}) {
  const tr = useT();
  const locale = useLocale();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const scenarios = useTaxScenarios(workspace.id);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TaxScenario | null>(null);

  const save = useMutation({
    mutationFn: ({ id, name }: { id: string | null; name: string }) =>
      api<TaxScenario>(
        id
          ? `/workspaces/${workspace.id}/tax/scenarios/${id}`
          : `/workspaces/${workspace.id}/tax/scenarios`,
        {
          method: id ? 'PUT' : 'POST',
          json: {
            name,
            incomeYear,
            ruleVersion: BANGLADESH_TAX_RULE.version,
            inputs: plan.inputs,
          },
        },
      ),
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: keys.taxScenarios(workspace.id) });
      setName('');
      onSaved(saved);
    },
  });

  const submit = (id: string | null, fallback: string) => {
    if (!plan.inputs) {
      setNameError(tr('taxCalc.scenarios.invalid'));
      return;
    }
    const chosen = taxScenarioNameSchema.safeParse(name.trim() || fallback);
    if (!chosen.success) {
      setNameError(tr('taxCalc.scenarios.nameRequired'));
      return;
    }
    setNameError(null);
    save.mutate({ id, name: chosen.data });
  };

  const code = save.error instanceof ApiRequestError ? save.error.code : undefined;
  const saveError = save.isError
    ? tr(
        code === 'too_many_tax_scenarios'
          ? 'taxCalc.scenarios.tooMany'
          : code === 'unknown_category'
            ? 'taxCalc.scenarios.unknownCategory'
            : save.error instanceof ApiRequestError && save.error.status === 0
              ? 'common.offline'
              : 'common.error',
      )
    : null;
  const list = scenarios.data?.scenarios ?? [];
  const full = list.length >= MAX_TAX_SCENARIOS;
  const defaultName = tr('taxCalc.scenarios.defaultName', {
    year: localizeDigits(incomeYear, locale),
  });

  return (
    <Panel id="tax-scenarios" title={tr('taxCalc.scenarios.title')}>
      {canWrite ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-end gap-2">
            <Label className="min-w-0 flex-1 basis-56">
              {tr('taxCalc.scenarios.name')}
              <Input
                value={name}
                maxLength={80}
                placeholder={opened?.name ?? defaultName}
                aria-invalid={Boolean(nameError)}
                onChange={(e) => setName(e.target.value)}
              />
            </Label>
            {opened ? (
              <>
                <Button
                  variant="primary"
                  disabled={save.isPending}
                  onClick={() => submit(opened.id, opened.name)}
                >
                  {save.isPending ? <LoaderCircle className="animate-spin" /> : <Save />}
                  {save.isPending
                    ? tr('common.saving')
                    : tr('taxCalc.scenarios.update', { name: opened.name })}
                </Button>
                <Button
                  variant="secondary"
                  disabled={save.isPending || full}
                  onClick={() => submit(null, defaultName)}
                >
                  {tr('taxCalc.scenarios.saveNew')}
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                disabled={save.isPending || full}
                onClick={() => submit(null, defaultName)}
              >
                {save.isPending ? <LoaderCircle className="animate-spin" /> : <Save />}
                {save.isPending ? tr('common.saving') : tr('taxCalc.scenarios.save')}
              </Button>
            )}
          </div>
          <FieldError>
            {nameError ?? saveError ?? (full ? tr('taxCalc.scenarios.tooMany') : null)}
          </FieldError>
        </div>
      ) : null}

      {scenarios.isError ? (
        <ErrorState error={scenarios.error} onRetry={() => void scenarios.refetch()} />
      ) : !scenarios.data ? (
        <div aria-busy="true" className="grid gap-2">
          <span className="sr-only">{tr('common.loading')}</span>
          <Skeleton className="h-10 w-full" />
        </div>
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr('taxCalc.scenarios.empty')}</p>
      ) : (
        <ul className="grid divide-y" data-testid="tax-scenario-list">
          {list.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="grid min-w-0">
                <span className="truncate font-semibold">{s.name}</span>
                <span className="text-xs text-muted-foreground">
                  {tr('taxCalc.scenarios.meta', {
                    year: localizeDigits(s.incomeYear, locale),
                    date: formatDate(new Date(s.updatedAt), locale),
                  })}
                </span>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" onClick={() => onOpen(s)}>
                  <FolderOpen />
                  {tr('taxCalc.scenarios.open')}
                </Button>
                {canWrite ? (
                  <Button
                    variant="ghost"
                    aria-label={`${tr('taxCalc.scenarios.delete')}: ${s.name}`}
                    onClick={() => setDeleting(s)}
                  >
                    <Trash2 />
                    {tr('taxCalc.scenarios.delete')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <DeleteDialog scenario={deleting} onClose={() => setDeleting(null)} onDeleted={onDeleted} />
    </Panel>
  );
}

function DeleteDialog({
  scenario,
  onClose,
  onDeleted,
}: {
  scenario: TaxScenario | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const tr = useT();
  const { workspace } = useSession();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (s: TaxScenario) =>
      api(`/workspaces/${workspace.id}/tax/scenarios/${s.id}`, { method: 'DELETE' }),
    onSuccess: async (_, s) => {
      await qc.invalidateQueries({ queryKey: keys.taxScenarios(workspace.id) });
      onDeleted(s.id);
      onClose();
    },
  });
  return (
    <Dialog
      open={scenario !== null}
      onOpenChange={(open) => {
        if (!open) {
          remove.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        {scenario ? (
          <div className="grid gap-4">
            <DialogTitle>
              {tr('taxCalc.scenarios.deleteTitle', { name: scenario.name })}
            </DialogTitle>
            <DialogDescription>{tr('taxCalc.scenarios.deleteBody')}</DialogDescription>
            <FieldError>
              {remove.isError
                ? tr(
                    remove.error instanceof ApiRequestError && remove.error.status === 0
                      ? 'common.offline'
                      : 'common.error',
                  )
                : null}
            </FieldError>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="secondary">{tr('common.cancel')}</Button>
              </DialogClose>
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate(scenario)}
              >
                {remove.isPending ? <LoaderCircle className="animate-spin" /> : <Trash2 />}
                {tr('taxCalc.scenarios.delete')}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
