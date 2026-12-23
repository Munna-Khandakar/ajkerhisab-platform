'use client';

import { INSIGHT_BUDGET_NEAR_PERCENT, type Budget, type Category } from '@ajkerhisab/contracts';
import { cn } from '@ajkerhisab/ui';
import { formatBdt } from '@/lib/money';
import { useCategories } from '@/lib/queries';
import { useSession } from '../app-providers';
import { useLocale, useT } from '../i18n-provider';

/** "Overall spending", "Groceries" or "Groceries › Fish" (archived categories marked). */
export function useBudgetLabel() {
  const tr = useT();
  const { workspace } = useSession();
  const categories = useCategories(workspace.id);
  const byId = new Map<string, Category>((categories.data ?? []).map((c) => [c.id, c]));
  return (categoryId: string | null): string => {
    if (!categoryId) return tr('budgets.overall');
    const c = byId.get(categoryId);
    if (!c) return '—';
    const parent = c.parentId ? byId.get(c.parentId) : undefined;
    const name = parent ? `${parent.name} › ${c.name}` : c.name;
    return c.archived ? tr('budgets.archivedCategory', { name }) : name;
  };
}

/** Name, % used, a progress bar, "spent of limit" and what's left or over. */
export function BudgetProgress({ budget, label }: { budget: Budget; label: string }) {
  const tr = useT();
  const locale = useLocale();
  const bdt = (minor: string) => formatBdt(minor, locale);
  const shown = Math.min(budget.percentUsed, 100);
  const used = tr('budgets.used', { percent: budget.percentUsed });
  const spent = budget.spent.startsWith('-') ? '0' : budget.spent;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <strong className="min-w-0 truncate">{label}</strong>
        <span className="shrink-0 text-xs text-muted-foreground">{used}</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={used}
      >
        <div
          className={cn(
            'h-full rounded-full',
            budget.over
              ? 'bg-danger'
              : budget.percentUsed >= INSIGHT_BUDGET_NEAR_PERCENT
                ? 'bg-warning'
                : 'bg-brand-accent',
          )}
          style={{ width: `${shown}%` }}
        />
      </div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-muted-foreground tabular-nums">
          {tr('budgets.of', { spent: bdt(spent), limit: bdt(budget.limit) })}
        </span>
        <span
          className={cn(
            'font-semibold tabular-nums',
            budget.over ? 'text-danger' : 'text-muted-foreground',
          )}
        >
          {budget.over
            ? tr('budgets.over', { amount: bdt(budget.remaining.replace(/^-/, '')) })
            : tr('budgets.left', { amount: bdt(budget.remaining) })}
        </span>
      </div>
    </div>
  );
}
