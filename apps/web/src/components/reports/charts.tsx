'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { intlLocale, localizeDigits, type Locale } from '@ajkerhisab/i18n';
import { compactBdt, formatBdt } from '@/lib/money';
import { useLocale, useT } from '../i18n-provider';

/**
 * Hand-drawn SVG charts for reports (no chart library). Geometry uses floating point because it
 * is only pixels: every figure shown as text comes from the exact minor-unit strings. Charts are
 * `role="img"` with a label; each report also shows the same figures in a table, which is the
 * keyboard and screen-reader view. Colors come from validated chart tokens.
 */

const HEIGHT = 240;
const MARGIN = { top: 12, right: 8, bottom: 28, left: 60 };

/** Short month label for an axis: "Jul 25" (Bangla in Bangla). */
export function shortMonth(month: string, locale: Locale): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const text = new Intl.DateTimeFormat(intlLocale[locale], {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  return localizeDigits(text, locale);
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round axis ticks (in taka) covering min…max, zero included. */
function niceTicks(minValue: number, maxValue: number, count = 4): number[] {
  let min = Math.min(0, minValue);
  let max = Math.max(0, maxValue);
  if (min === max) max = min + 1000;
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / magnitude;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * magnitude;
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = min; t <= max + step / 2; t += step) ticks.push(Math.round(t * 100) / 100);
  return ticks;
}

const taka = (minor: string) => Number(minor) / 100;

/** Every how many months to label the axis so labels (about 48px wide) never overlap. */
const labelStep = (slot: number) => (slot <= 0 ? 1 : Math.max(1, Math.ceil(52 / slot)));

/** A bar from the baseline with 4px rounded data end (top when positive, bottom when negative). */
function barPath(x: number, w: number, y0: number, y1: number): string {
  const h = Math.abs(y1 - y0);
  if (h < 0.5) return '';
  const r = Math.min(4, w / 2, h);
  if (y1 < y0) {
    // positive: grows upward
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`;
  }
  return `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 - r} V${y0} Z`;
}

export interface ChartSeries {
  label: string;
  /** A CSS color, e.g. `var(--color-chart-in)`. */
  color: string;
  /** Minor-unit strings, one per month. */
  values: readonly string[];
}

function Legend({ series }: { series: readonly ChartSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-hidden>
      {series.map((s) => (
        <li key={s.label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 80), Math.max(80, width - 80));
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-md border border-line bg-card px-3 py-2 text-xs shadow-md"
      style={{ left }}
    >
      {children}
    </div>
  );
}

function Axis({
  ticks,
  y,
  width,
  locale,
}: {
  ticks: number[];
  y: (v: number) => number;
  width: number;
  locale: Locale;
}) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={y(t)}
            y2={y(t)}
            stroke="var(--color-chart-grid)"
            strokeWidth={t === 0 ? 1.5 : 1}
          />
          <text
            x={MARGIN.left - 8}
            y={y(t)}
            dy="0.32em"
            textAnchor="end"
            className="fill-muted-foreground text-[11px]"
          >
            {compactBdt(String(Math.round(t * 100)), locale)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Grouped bars per month (e.g. income and expenses) with a hover tooltip per month. */
export function BarChart({
  title,
  months,
  series,
  withTable = false,
}: {
  title: string;
  months: readonly string[];
  series: readonly ChartSeries[];
  /**
   * Render the figures as a table for screen readers. The chart's label says a table has the
   * same figures: pass this wherever the page shows no table of its own.
   */
  withTable?: boolean;
}) {
  const tr = useT();
  const locale = useLocale();
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values.map(taka));
  const ticks = niceTicks(Math.min(...all, 0), Math.max(...all, 0));
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const y = (v: number) => MARGIN.top + ((hi - v) / (hi - lo)) * plotH;
  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const group = months.length > 0 ? plotW / months.length : 0;
  const barW = Math.max(2, Math.min(18, (group * 0.7 - 2 * (series.length - 1)) / series.length));
  const labelEvery = labelStep(group);

  return (
    <div className="grid gap-3">
      <Legend series={series} />
      <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
        {width > 0 ? (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={tr('reports.chart.label', { title })}
            className="block"
          >
            <Axis ticks={ticks} y={y} width={width} locale={locale} />
            {months.map((month, i) => {
              const gx = MARGIN.left + i * group;
              const start = gx + (group - (barW * series.length + 2 * (series.length - 1))) / 2;
              return (
                <g key={month}>
                  {hover === i ? (
                    <rect
                      x={gx}
                      y={MARGIN.top}
                      width={group}
                      height={plotH}
                      className="fill-muted/60"
                    />
                  ) : null}
                  {series.map((s, j) => (
                    <path
                      key={s.label}
                      d={barPath(start + j * (barW + 2), barW, y(0), y(taka(s.values[i] ?? '0')))}
                      fill={s.color}
                    />
                  ))}
                  {(months.length - 1 - i) % labelEvery === 0 ? (
                    <text
                      x={gx + group / 2}
                      y={HEIGHT - 8}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {shortMonth(month, locale)}
                    </text>
                  ) : null}
                  <rect
                    x={gx}
                    y={0}
                    width={group}
                    height={HEIGHT}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                  />
                </g>
              );
            })}
          </svg>
        ) : (
          <div style={{ height: HEIGHT }} />
        )}
        {hover !== null && months[hover] ? (
          <Tooltip x={MARGIN.left + (hover + 0.5) * group} width={width}>
            <p className="mb-1 font-semibold">{shortMonth(months[hover], locale)}</p>
            {series.map((s) => (
              <p key={s.label} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 rounded-sm" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatBdt(s.values[hover] ?? '0', locale)}
                </span>
              </p>
            ))}
          </Tooltip>
        ) : null}
      </div>
      {withTable ? <FiguresTable title={title} months={months} series={series} /> : null}
    </div>
  );
}

/** The chart's figures as a table, read by screen readers only. */
function FiguresTable({
  title,
  months,
  series,
}: {
  title: string;
  months: readonly string[];
  series: readonly ChartSeries[];
}) {
  const tr = useT();
  const locale = useLocale();
  return (
    <table className="sr-only">
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col">{tr('reports.col.month')}</th>
          {series.map((s) => (
            <th key={s.label} scope="col">
              {s.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {months.map((month, i) => (
          <tr key={month}>
            <th scope="row">{shortMonth(month, locale)}</th>
            {series.map((s) => (
              <td key={s.label}>{formatBdt(s.values[i] ?? '0', locale)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One line over months (e.g. net worth) with a crosshair and tooltip. */
export function LineChart({
  title,
  months,
  values,
  label,
}: {
  title: string;
  months: readonly string[];
  values: readonly string[];
  label: string;
}) {
  const tr = useT();
  const locale = useLocale();
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const nums = values.map(taka);
  const ticks = niceTicks(Math.min(...nums, 0), Math.max(...nums, 0));
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const y = (v: number) => MARGIN.top + ((hi - v) / (hi - lo)) * plotH;
  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const step = months.length > 0 ? plotW / months.length : 0;
  const x = (i: number) => MARGIN.left + (i + 0.5) * step;
  const line = nums.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ');
  const labelEvery = labelStep(step);

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      {width > 0 ? (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={tr('reports.chart.label', { title })}
          className="block"
        >
          <Axis ticks={ticks} y={y} width={width} locale={locale} />
          {hover !== null ? (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={MARGIN.top}
              y2={MARGIN.top + plotH}
              stroke="var(--color-muted-foreground)"
              strokeDasharray="3 3"
            />
          ) : null}
          <path d={line} fill="none" stroke="var(--color-chart-1)" strokeWidth={2} />
          {nums.map((v, i) => (
            <circle
              key={months[i]}
              cx={x(i)}
              cy={y(v)}
              r={hover === i ? 5 : 4}
              fill="var(--color-chart-1)"
              stroke="var(--color-card)"
              strokeWidth={2}
            />
          ))}
          {months.map((month, i) =>
            (months.length - 1 - i) % labelEvery === 0 ? (
              <text
                key={month}
                x={x(i)}
                y={HEIGHT - 8}
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {shortMonth(month, locale)}
              </text>
            ) : null,
          )}
          {months.map((month, i) => (
            <rect
              key={`hit-${month}`}
              x={MARGIN.left + i * step}
              y={0}
              width={step}
              height={HEIGHT}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
      ) : (
        <div style={{ height: HEIGHT }} />
      )}
      {hover !== null && months[hover] ? (
        <Tooltip x={x(hover)} width={width}>
          <p className="mb-1 font-semibold">{shortMonth(months[hover], locale)}</p>
          <p className="flex justify-between gap-3">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-semibold tabular-nums">
              {formatBdt(values[hover] ?? '0', locale)}
            </span>
          </p>
        </Tooltip>
      ) : null}
    </div>
  );
}
