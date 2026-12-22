'use client';

import { Download, Printer } from 'lucide-react';
import { useState } from 'react';
import type { CategoryKind, ReportName } from '@ajkerhisab/contracts';
import { formatMonth, localizeDigits, type MessageKey } from '@ajkerhisab/i18n';
import { Button, Label, Select } from '@ajkerhisab/ui';
import {
  defaultPeriod,
  periodRange,
  yearOf,
  yearOptions,
  type ReportPeriod,
  type ReportView,
  type YearBasis,
} from '@/lib/report-period';
import { todayDhaka } from '../accounts/shared';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';
import { MonthNav } from '../month-nav';

/** The period chosen on one report page carries over to the others until the page reloads. */
let remembered: ReportPeriod | null = null;

export function useReportPeriod() {
  const thisMonth = todayDhaka().slice(0, 7);
  const [period, setPeriod] = useState<ReportPeriod>(() => remembered ?? defaultPeriod(thisMonth));
  const change = (next: ReportPeriod) => {
    remembered = next;
    setPeriod(next);
  };
  return { period, setPeriod: change, range: periodRange(period, thisMonth), thisMonth };
}

/** "FY 2025–26" or "2025". */
export function useYearLabel() {
  const tr = useT();
  const locale = useLocale();
  return (year: number, basis: YearBasis) =>
    basis === 'fiscal'
      ? tr('reports.period.fiscalYear', {
          start: localizeDigits(String(year), locale),
          end: localizeDigits(String(year + 1).slice(2), locale),
        })
      : localizeDigits(String(year), locale);
}

/** Month · last 12 months · year (calendar or fiscal), and the months it covers. */
export function PeriodPicker({
  period,
  onChange,
  firstMonth,
  thisMonth,
}: {
  period: ReportPeriod;
  onChange: (p: ReportPeriod) => void;
  firstMonth: string | null;
  thisMonth: string;
}) {
  const tr = useT();
  const locale = useLocale();
  const yearLabel = useYearLabel();
  const range = periodRange(period, thisMonth);
  const years = yearOptions(firstMonth, thisMonth, period.basis);

  return (
    <div className="flex flex-wrap items-end gap-2 print:hidden">
      <Label className="w-auto">
        {tr('reports.period')}
        <Select
          className="w-auto"
          value={period.view}
          onChange={(e) => onChange({ ...period, view: e.target.value as ReportView })}
        >
          <option value="last12">{tr('reports.period.last12')}</option>
          <option value="month">{tr('reports.period.month')}</option>
          <option value="year">{tr('reports.period.year')}</option>
        </Select>
      </Label>
      {period.view === 'month' ? (
        <div className="flex items-center gap-2">
          <MonthNav
            month={period.month}
            max={thisMonth}
            onChange={(month) => onChange({ ...period, month: month ?? thisMonth })}
          />
        </div>
      ) : null}
      {period.view === 'year' ? (
        <>
          <Label className="w-auto">
            {tr('reports.period.basis')}
            <Select
              className="w-auto"
              value={period.basis}
              onChange={(e) => {
                const basis = e.target.value as YearBasis;
                // Keep roughly the same months: the year that holds the range's last month.
                onChange({ ...period, basis, year: yearOf(range.to, basis) });
              }}
            >
              <option value="calendar">{tr('reports.period.calendar')}</option>
              <option value="fiscal">{tr('reports.period.fiscal')}</option>
            </Select>
          </Label>
          <Label className="w-auto">
            {tr('reports.period.yearSelect')}
            <Select
              className="w-auto"
              value={String(period.year)}
              onChange={(e) => onChange({ ...period, year: Number(e.target.value) })}
            >
              {(years.includes(period.year) ? years : [period.year, ...years]).map((y) => (
                <option key={y} value={y}>
                  {yearLabel(y, period.basis)}
                </option>
              ))}
            </Select>
          </Label>
        </>
      ) : null}
      {period.view !== 'month' ? (
        <p className="basis-full text-xs text-muted-foreground sm:basis-auto sm:pb-2.5">
          {tr('reports.period.range', {
            from: formatMonth(range.from, locale),
            to: formatMonth(range.to, locale),
          })}
        </p>
      ) : null}
    </div>
  );
}

/** Opens the browser's print dialog; the print layout hides the app's chrome. */
export function PrintButton() {
  const tr = useT();
  return (
    <Button variant="secondary" className="print:hidden" onClick={() => window.print()}>
      <Printer />
      {tr('reports.print')}
    </Button>
  );
}

/**
 * Export one report as CSV for the range. The file is fetched first, so a refusal shows as a
 * message instead of a broken download; nothing is cached.
 */
export function ExportCsvButton({
  report,
  range,
  kind,
  size,
}: {
  report: ReportName;
  range: { from: string; to: string };
  kind?: CategoryKind;
  size?: 'sm';
}) {
  const tr = useT();
  const { workspace } = useSession();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const query = new URLSearchParams({ ...range, ...(kind ? { kind } : {}) }).toString();
      const res = await fetch(
        `/api/v1/workspaces/${workspace.id}/reports/${report}/export?${query}`,
        { credentials: 'same-origin', cache: 'no-store' },
      );
      if (!res.ok) {
        setFailed(true);
        return;
      }
      const name =
        /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
        `ajkerhisab-${report}.csv`;
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1 print:hidden">
      <Button
        size={size}
        variant={size ? 'ghost' : undefined}
        onClick={() => void download()}
        disabled={busy}
        aria-label={size ? `${tr('reports.export')}: ${tr(EXPORT_LABEL[report])}` : undefined}
      >
        <Download />
        {tr(busy ? 'reports.exporting' : 'reports.export')}
      </Button>
      {failed ? (
        <span role="alert" className="text-end text-sm text-danger">
          {tr('reports.exportFailed')}
        </span>
      ) : null}
    </span>
  );
}

const EXPORT_LABEL: Record<ReportName, MessageKey> = {
  cashflow: 'nav.reports.cashflow',
  spending: 'nav.reports.spending',
  networth: 'nav.reports.networth',
  budgets: 'reports.budgets.title',
  savings: 'reports.savings.title',
  debts: 'reports.debts.title',
};

/** Print and export for a report page. */
export function ReportActions({
  report,
  range,
  kind,
}: {
  report: ReportName;
  range: { from: string; to: string };
  kind?: CategoryKind;
}) {
  return (
    <div className="flex flex-wrap items-start justify-end gap-2 print:hidden">
      <PrintButton />
      <ExportCsvButton report={report} range={range} kind={kind} />
    </div>
  );
}
