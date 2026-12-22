import { Inject, Injectable } from '@nestjs/common';
import type {
  BudgetReport,
  BudgetReportCategory,
  DebtReport,
  DebtReportItem,
  ReportRange,
  SavingsReport,
  SavingsReportGoal,
} from '@ajkerhisab/contracts';
import { sql, type DatabaseHandle } from '@ajkerhisab/db';
import { monthRange, shiftMonth } from '../../common/dates.js';
import { BudgetsService } from '../budgets/budgets.service.js';
import { DATABASE } from '../database/database.module.js';
import { debtFigures } from '../debts/debt-math.js';

/** Every month from `from` to `to`, both included. */
export function monthsOf({ from, to }: ReportRange): string[] {
  const months: string[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) months.push(m);
  return months;
}

/** Dates a report range covers: `start`, `next` (exclusive) and its last day `end`. */
export interface RangeBounds {
  start: string;
  next: string;
  lastAsOf: string;
}

/**
 * Budget performance, savings progress and debt summary (FR-REP-004, P4-06b). Budgets reuse the
 * Budgets page's figures month by month; savings and debts are sums of allocations and journal
 * lines in bigint minor units.
 */
@Injectable()
export class PlanningReportsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly budgets: BudgetsService,
  ) {}

  async budgetReport(
    workspaceId: string,
    range: ReportRange,
  ): Promise<Omit<BudgetReport, 'firstMonth'>> {
    const lists = [];
    for (const month of monthsOf(range)) lists.push(await this.budgets.list(workspaceId, month));
    const names = await this.database.db.execute<{
      id: string;
      name: string;
      parent_name: string | null;
    }>(sql`
      select c.id, c.name, p.name as parent_name
        from categories c
        left join categories p on p.workspace_id = c.workspace_id and p.id = c.parent_id
       where c.workspace_id = ${workspaceId} and c.kind = 'expense'`);
    const nameOf = new Map(names.rows.map((r) => [r.id, r]));

    const perCategory = new Map<
      string,
      { months: number; limit: bigint; spent: bigint; over: number }
    >();
    const months = lists.map((list) => {
      const overall = list.budgets.find((b) => b.categoryId === null);
      for (const b of list.budgets) {
        if (!b.categoryId) continue;
        const c = perCategory.get(b.categoryId) ?? { months: 0, limit: 0n, spent: 0n, over: 0 };
        c.months += 1;
        c.limit += BigInt(b.limit);
        c.spent += BigInt(b.spent);
        if (b.over) c.over += 1;
        perCategory.set(b.categoryId, c);
      }
      return {
        month: list.month,
        budgetCount: list.budgets.length,
        overCount: list.budgets.filter((b) => b.over).length,
        overallLimit: overall?.limit ?? null,
        spent: '0',
      };
    });

    // All spending per month, as the overall budget counts it (expenses net of refunds).
    const { start, next } = {
      start: monthRange(range.from).start,
      next: monthRange(range.to).next,
    };
    const spent = await this.database.db.execute<{ month: string; spent: string }>(sql`
      select to_char(e.entry_date, 'YYYY-MM') as month, sum(l.amount)::text as spent
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${workspaceId} and a.class = 'expense'
         and e.entry_date >= ${start}::date and e.entry_date < ${next}::date
       group by 1`);
    const spentOf = new Map(spent.rows.map((r) => [r.month, r.spent]));
    for (const m of months) m.spent = spentOf.get(m.month) ?? '0';

    const categories: BudgetReportCategory[] = [...perCategory.entries()]
      .map(([categoryId, c]) => ({
        categoryId,
        name: nameOf.get(categoryId)?.name ?? '',
        parentName: nameOf.get(categoryId)?.parent_name ?? null,
        budgetedMonths: c.months,
        limit: c.limit.toString(),
        spent: c.spent.toString(),
        overMonths: c.over,
      }))
      .sort(
        (a, b) =>
          (a.parentName ?? a.name).localeCompare(b.parentName ?? b.name) ||
          (a.parentName === null ? -1 : b.parentName === null ? 1 : a.name.localeCompare(b.name)),
      );
    return { ...range, months, categories };
  }

  async savingsReport(
    workspaceId: string,
    range: ReportRange,
    bounds: RangeBounds,
  ): Promise<Omit<SavingsReport, 'firstMonth'>> {
    const { start, next, lastAsOf } = bounds;
    const goals = await this.database.db.execute<{
      id: string;
      name: string;
      status: SavingsReportGoal['status'];
      target: string;
      saved_at_end: string;
      allocated: string;
    }>(sql`
      select g.id, g.name, g.status, g.target_amount::text as target,
             coalesce(sum(a.amount) filter (where a.allocation_date <= ${lastAsOf}::date), 0)::text
               as saved_at_end,
             coalesce(sum(a.amount) filter (
               where a.allocation_date >= ${start}::date and a.allocation_date < ${next}::date), 0)::text
               as allocated
        from goals g
        left join goal_allocations a on a.workspace_id = g.workspace_id and a.goal_id = g.id
       where g.workspace_id = ${workspaceId}
       group by g.id
       order by lower(g.name), g.id`);
    const perMonth = await this.database.db.execute<{ month: string; allocated: string }>(sql`
      select to_char(allocation_date, 'YYYY-MM') as month, sum(amount)::text as allocated
        from goal_allocations
       where workspace_id = ${workspaceId}
         and allocation_date >= ${start}::date and allocation_date < ${next}::date
       group by 1`);
    const allocatedOf = new Map(perMonth.rows.map((r) => [r.month, r.allocated]));

    const totals = { allocated: 0n, savedAtEnd: 0n, target: 0n };
    const list: SavingsReportGoal[] = goals.rows
      .filter((g) => g.status === 'active' || g.saved_at_end !== '0' || g.allocated !== '0')
      .map((g) => {
        const saved = BigInt(g.saved_at_end);
        const target = BigInt(g.target);
        totals.allocated += BigInt(g.allocated);
        totals.savedAtEnd += saved;
        totals.target += target;
        return {
          goalId: g.id,
          name: g.name,
          status: g.status,
          target: g.target,
          savedAtEnd: g.saved_at_end,
          allocated: g.allocated,
          // Rounded down, never negative (a goal can't hold less than nothing).
          percentAtEnd: saved > 0n ? Number((saved * 100n) / target) : 0,
        };
      });
    return {
      ...range,
      months: monthsOf(range).map((month) => ({ month, allocated: allocatedOf.get(month) ?? '0' })),
      totals: {
        allocated: totals.allocated.toString(),
        savedAtEnd: totals.savedAtEnd.toString(),
        target: totals.target.toString(),
      },
      goals: list,
    };
  }

  async debtReport(
    workspaceId: string,
    range: ReportRange,
    bounds: RangeBounds,
  ): Promise<Omit<DebtReport, 'firstMonth'>> {
    const { start, next, lastAsOf } = bounds;
    // Per debt: its account's balance on the last day, and within the range the principal and
    // interest of its repayments, reversals of them included (they are linked through
    // `reverses_entry_id`, not `debt_entries`).
    const rows = await this.database.db.execute<{
      id: string;
      name: string;
      counterparty: string;
      direction: 'borrowed' | 'lent';
      principal: string;
      due_date: string | null;
      balance: string;
      principal_in_period: string;
      interest_in_period: string;
    }>(sql`
      with repayments as (
        select de.debt_id, e.id as entry_id
          from debt_entries de
          join journal_entries e on e.workspace_id = de.workspace_id and e.id = de.entry_id
         where de.workspace_id = ${workspaceId} and e.kind = 'debt_repayment'
        union all
        select de.debt_id, r.id
          from debt_entries de
          join journal_entries r on r.workspace_id = de.workspace_id and r.reverses_entry_id = de.entry_id
          join journal_entries o on o.workspace_id = de.workspace_id and o.id = de.entry_id
         where de.workspace_id = ${workspaceId} and o.kind = 'debt_repayment'
      ),
      in_period as (
        select rp.debt_id,
               coalesce(sum(l.amount) filter (where l.ledger_account_id = d.ledger_account_id), 0)
                 as principal_lines,
               coalesce(sum(l.amount) filter (where a.class in ('income', 'expense')), 0)
                 as interest_lines
          from repayments rp
          join debts d on d.workspace_id = ${workspaceId} and d.id = rp.debt_id
          join journal_entries e on e.workspace_id = ${workspaceId} and e.id = rp.entry_id
          join journal_lines l on l.workspace_id = e.workspace_id and l.entry_id = e.id
          join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
         where e.entry_date >= ${start}::date and e.entry_date < ${next}::date
         group by rp.debt_id
      )
      select d.id, d.name, d.counterparty, d.direction, d.principal::text as principal,
             d.due_date::text as due_date,
             coalesce((
               select sum(l.amount)
                 from journal_lines l
                 join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
                where l.workspace_id = d.workspace_id and l.ledger_account_id = d.ledger_account_id
                  and e.entry_date <= ${lastAsOf}::date), 0)::text as balance,
             coalesce(p.principal_lines, 0)::text as principal_in_period,
             coalesce(p.interest_lines, 0)::text as interest_in_period
        from debts d
        left join in_period p on p.debt_id = d.id
       where d.workspace_id = ${workspaceId}
         and d.cancelled_at is null
         and d.start_date <= ${lastAsOf}::date
       order by d.direction, d.start_date, d.id`);

    const totals = {
      borrowedOutstanding: 0n,
      lentOutstanding: 0n,
      principalRepaid: 0n,
      interestPaid: 0n,
      principalCollected: 0n,
      interestReceived: 0n,
    };
    const debts: DebtReportItem[] = rows.rows.map((r) => {
      const borrowed = r.direction === 'borrowed';
      // Ledger signs are debit-positive. Borrowed: the debt is a liability (owed = −balance),
      // a repayment debits it and interest debits an expense. Lent: the debt is an asset, a
      // collection credits it and interest credits income.
      const outstanding = borrowed ? -BigInt(r.balance) : BigInt(r.balance);
      const principal = borrowed ? BigInt(r.principal_in_period) : -BigInt(r.principal_in_period);
      const interest = borrowed ? BigInt(r.interest_in_period) : -BigInt(r.interest_in_period);
      if (borrowed) {
        totals.borrowedOutstanding += outstanding;
        totals.principalRepaid += principal;
        totals.interestPaid += interest;
      } else {
        totals.lentOutstanding += outstanding;
        totals.principalCollected += principal;
        totals.interestReceived += interest;
      }
      return {
        debtId: r.id,
        name: r.name,
        counterparty: r.counterparty,
        direction: r.direction,
        principal: r.principal,
        outstandingAtEnd: outstanding.toString(),
        principalInPeriod: principal.toString(),
        interestInPeriod: interest.toString(),
        status: debtFigures({
          outstanding,
          dueDate: r.due_date,
          cancelled: false,
          today: lastAsOf,
        }),
      };
    });
    return {
      ...range,
      totals: {
        borrowedOutstanding: totals.borrowedOutstanding.toString(),
        lentOutstanding: totals.lentOutstanding.toString(),
        principalRepaid: totals.principalRepaid.toString(),
        interestPaid: totals.interestPaid.toString(),
        principalCollected: totals.principalCollected.toString(),
        interestReceived: totals.interestReceived.toString(),
      },
      debts,
    };
  }
}
