import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  liquidAccountTypes,
  type CashflowMonth,
  type BudgetReport,
  type CashflowReport,
  type DebtReport,
  type CategoryKind,
  type NetworthAccount,
  type NetworthReport,
  type PayeeReport,
  type ReportName,
  type ReportRange,
  type SavingsReport,
  type SpendingGroup,
  type SpendingReport,
} from '@ajkerhisab/contracts';
import { sql, type DatabaseHandle } from '@ajkerhisab/db';
import { monthRange, todayInDhaka } from '../../common/dates.js';
import { summarize, toNatural } from '../accounts/account-math.js';
import { AuditService } from '../audit/audit.service.js';
import { csvRow, CSV_BOM, decimal } from '../transactions/csv.js';
import { DATABASE } from '../database/database.module.js';
import { monthsOf, PlanningReportsService } from './planning-reports.service.js';
import { shareBasisPoints } from './report-math.js';

const LIQUID = sql.join(
  liquidAccountTypes.map((t) => sql`${t}`),
  sql`, `,
);

/**
 * Reports (FR-REP-*, P4-06). Nothing is stored: every figure is a sum of journal lines in bigint
 * minor units, so reports reconcile with the ledger and with `/summary`. Reversals are dated like
 * the entries they cancel, so a reversed transaction nets to zero in its own month.
 */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
    private readonly planning: PlanningReportsService,
  ) {}

  async budgets(workspaceId: string, range: ReportRange): Promise<BudgetReport> {
    this.bounds(range);
    const report = await this.planning.budgetReport(workspaceId, range);
    return { ...report, firstMonth: await this.firstMonth(workspaceId) };
  }

  async savings(workspaceId: string, range: ReportRange): Promise<SavingsReport> {
    const report = await this.planning.savingsReport(workspaceId, range, this.bounds(range));
    return { ...report, firstMonth: await this.firstMonth(workspaceId) };
  }

  async debts(workspaceId: string, range: ReportRange): Promise<DebtReport> {
    const report = await this.planning.debtReport(workspaceId, range, this.bounds(range));
    return { ...report, firstMonth: await this.firstMonth(workspaceId) };
  }

  /**
   * Spending by payee: the spending report's lines, each credited to its entry's payee. A refund
   * counts for its original's payee unless it names its own, and a reversal for the payee of what
   * it reverses, so the payees (with "no payee") add up to the spending total.
   */
  async payees(workspaceId: string, range: ReportRange): Promise<PayeeReport> {
    const { start, next } = this.bounds(range);
    const rows = await this.database.db.execute<{
      payee_id: string | null;
      name: string | null;
      archived: boolean | null;
      amount: string;
    }>(sql`
      with spent as (
        select case when e.kind = 'reversal' then coalesce(r.payee_id, ro.payee_id)
                    else coalesce(e.payee_id, o.payee_id) end as payee_id,
               l.amount
          from journal_lines l
          join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
          join categories c on c.workspace_id = l.workspace_id and c.ledger_account_id = l.ledger_account_id
          left join journal_entries o on o.workspace_id = e.workspace_id and o.id = e.refund_of_entry_id
          left join journal_entries r on r.workspace_id = e.workspace_id and r.id = e.reverses_entry_id
          left join journal_entries ro on ro.workspace_id = r.workspace_id and ro.id = r.refund_of_entry_id
         where l.workspace_id = ${workspaceId}
           and c.kind = 'expense'
           and e.entry_date >= ${start}::date and e.entry_date < ${next}::date
      )
      select s.payee_id, p.name, p.archived_at is not null as archived, sum(s.amount)::text as amount
        from spent s
        left join payees p on p.workspace_id = ${workspaceId} and p.id = s.payee_id
       group by s.payee_id, p.name, p.archived_at`);
    let total = 0n;
    const payees = rows.rows
      .map((r) => ({ ...r, value: BigInt(r.amount) }))
      .filter((r) => {
        total += r.value;
        return r.value !== 0n;
      })
      .sort((a, b) => (a.value === b.value ? 0 : a.value > b.value ? -1 : 1))
      .map((r) => ({
        payeeId: r.payee_id,
        name: r.name,
        archived: r.archived ?? false,
        amount: r.amount,
      }));
    return {
      from: range.from,
      to: range.to,
      firstMonth: await this.firstMonth(workspaceId),
      total: total.toString(),
      payees,
    };
  }

  async cashflow(workspaceId: string, range: ReportRange): Promise<CashflowReport> {
    const { start, next } = this.bounds(range);
    const db = this.database.db;

    const flows = await db.execute<{ month: string; income: string; expenses: string }>(sql`
      select to_char(e.entry_date, 'YYYY-MM') as month,
             coalesce(-sum(l.amount) filter (where a.class = 'income'), 0)::text as income,
             coalesce(sum(l.amount) filter (where a.class = 'expense'), 0)::text as expenses
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${workspaceId}
         and e.entry_date >= ${start}::date and e.entry_date < ${next}::date
         and a.class in ('income', 'expense')
       group by 1`);

    // Per entry, its net change to liquid accounts: in when positive, out when negative.
    // Opening balances (and reversals of one) bring existing money into the books, so they are
    // not cash flow. A reversed entry and its reversal in the same month cancel, so both are
    // left out of the gross figures; the net is the same either way.
    const cash = await db.execute<{ month: string; cash_in: string; cash_out: string }>(sql`
      select month,
             coalesce(sum(net) filter (where net > 0), 0)::text as cash_in,
             coalesce(-sum(net) filter (where net < 0), 0)::text as cash_out
        from (
          select e.id, to_char(e.entry_date, 'YYYY-MM') as month, sum(l.amount) as net
            from journal_lines l
            join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
            join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
           where l.workspace_id = ${workspaceId}
             and e.entry_date >= ${start}::date and e.entry_date < ${next}::date
             and a.class = 'asset' and a.subtype in (${LIQUID})
             and e.kind <> 'opening_balance'
             and not exists (
               select 1 from journal_entries o
                where o.workspace_id = e.workspace_id and o.id = e.reverses_entry_id
                  and (o.kind = 'opening_balance'
                       or date_trunc('month', o.entry_date) = date_trunc('month', e.entry_date)))
             and not exists (
               select 1 from journal_entries r
                where r.workspace_id = e.workspace_id and r.reverses_entry_id = e.id
                  and date_trunc('month', r.entry_date) = date_trunc('month', e.entry_date))
           group by e.id, 2
        ) per_entry
       group by month`);

    const byMonth = new Map<
      string,
      { income: bigint; expenses: bigint; cashIn: bigint; cashOut: bigint }
    >();
    const slot = (month: string) => {
      let s = byMonth.get(month);
      if (!s) {
        s = { income: 0n, expenses: 0n, cashIn: 0n, cashOut: 0n };
        byMonth.set(month, s);
      }
      return s;
    };
    for (const r of flows.rows) {
      const s = slot(r.month);
      s.income = BigInt(r.income);
      s.expenses = BigInt(r.expenses);
    }
    for (const r of cash.rows) {
      const s = slot(r.month);
      s.cashIn = BigInt(r.cash_in);
      s.cashOut = BigInt(r.cash_out);
    }

    const total = { income: 0n, expenses: 0n, cashIn: 0n, cashOut: 0n };
    const months: CashflowMonth[] = monthsOf(range).map((month) => {
      const s = byMonth.get(month) ?? { income: 0n, expenses: 0n, cashIn: 0n, cashOut: 0n };
      total.income += s.income;
      total.expenses += s.expenses;
      total.cashIn += s.cashIn;
      total.cashOut += s.cashOut;
      return { month, ...figures(s) };
    });
    return {
      ...range,
      firstMonth: await this.firstMonth(workspaceId),
      firstActivityMonth: await this.firstMonth(workspaceId, true),
      months,
      totals: figures(total),
    };
  }

  async spending(
    workspaceId: string,
    range: ReportRange,
    kind: CategoryKind,
  ): Promise<SpendingReport> {
    const { start, next } = this.bounds(range);
    const db = this.database.db;

    // Each category owns one ledger account; split lines post to their own categories, refunds
    // and reversals credit them back. Income is the negated (credit) sum.
    const sums = await db.execute<{ category_id: string; amount: string }>(sql`
      select c.id as category_id,
             (case when ${kind} = 'income' then -sum(l.amount) else sum(l.amount) end)::text as amount
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join categories c on c.workspace_id = l.workspace_id and c.ledger_account_id = l.ledger_account_id
       where l.workspace_id = ${workspaceId}
         and e.entry_date >= ${start}::date and e.entry_date < ${next}::date
         and c.kind = ${kind}
       group by c.id`);
    const categories = await db.execute<{
      id: string;
      parent_id: string | null;
      name: string;
      color: string;
      icon: SpendingGroup['icon'];
      archived: boolean;
    }>(sql`
      select id, parent_id, name, color, icon, archived_at is not null as archived
        from categories
       where workspace_id = ${workspaceId} and kind = ${kind}`);

    const amountOf = new Map(sums.rows.map((r) => [r.category_id, BigInt(r.amount)]));
    const byId = new Map(categories.rows.map((c) => [c.id, c]));
    const groups = new Map<string, { group: SpendingGroup; amount: bigint; own: bigint }>();
    const groupFor = (id: string) => {
      let g = groups.get(id);
      if (!g) {
        const c = byId.get(id)!;
        g = {
          group: {
            categoryId: c.id,
            name: c.name,
            color: c.color,
            icon: c.icon,
            archived: c.archived,
            amount: '0',
            own: '0',
            shareBp: null,
            subcategories: [],
          },
          amount: 0n,
          own: 0n,
        };
        groups.set(id, g);
      }
      return g;
    };
    let total = 0n;
    for (const [id, amount] of amountOf) {
      if (amount === 0n) continue;
      const c = byId.get(id);
      if (!c) continue;
      total += amount;
      if (c.parent_id && byId.has(c.parent_id)) {
        const g = groupFor(c.parent_id);
        g.amount += amount;
        g.group.subcategories.push({
          categoryId: c.id,
          name: c.name,
          archived: c.archived,
          amount: amount.toString(),
        });
      } else {
        const g = groupFor(c.id);
        g.amount += amount;
        g.own += amount;
      }
    }

    const result = [...groups.values()]
      .filter((g) => g.amount !== 0n || g.group.subcategories.length > 0)
      .sort((a, b) =>
        a.amount === b.amount
          ? a.group.name.localeCompare(b.group.name)
          : a.amount > b.amount
            ? -1
            : 1,
      )
      .map(({ group, amount, own }) => ({
        ...group,
        amount: amount.toString(),
        own: own.toString(),
        shareBp: shareBasisPoints(amount, total),
        subcategories: group.subcategories.sort((a, b) => {
          const x = BigInt(a.amount);
          const y = BigInt(b.amount);
          return x === y ? a.name.localeCompare(b.name) : x > y ? -1 : 1;
        }),
      }));
    return {
      ...range,
      firstMonth: await this.firstMonth(workspaceId),
      kind,
      total: total.toString(),
      categories: result,
    };
  }

  async networth(workspaceId: string, range: ReportRange): Promise<NetworthReport> {
    const { start, lastAsOf, today } = this.bounds(range);
    const db = this.database.db;

    // Every asset and liability account, archived and debt accounts included: archiving hides
    // an account, it doesn't make its money disappear.
    const accounts = await db.execute<{
      id: string;
      class: 'asset' | 'liability';
      subtype: string;
      name: string;
      archived: boolean;
    }>(sql`
      select id, class, subtype, name, archived_at is not null as archived
        from ledger_accounts
       where workspace_id = ${workspaceId} and class in ('asset', 'liability')`);
    // Everything before the range in one bucket, then one bucket per month.
    const sums = await db.execute<{ account_id: string; bucket: string; amount: string }>(sql`
      select l.ledger_account_id as account_id,
             case when e.entry_date < ${start}::date then 'before'
                  else to_char(e.entry_date, 'YYYY-MM') end as bucket,
             sum(l.amount)::text as amount
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${workspaceId}
         and a.class in ('asset', 'liability')
         and e.entry_date <= ${lastAsOf}::date
       group by 1, 2`);

    const balance = new Map<string, bigint>(accounts.rows.map((a) => [a.id, 0n]));
    const perMonth = new Map<string, { id: string; amount: bigint }[]>();
    for (const r of sums.rows) {
      const amount = BigInt(r.amount);
      if (r.bucket === 'before') {
        balance.set(r.account_id, (balance.get(r.account_id) ?? 0n) + amount);
      } else {
        const list = perMonth.get(r.bucket) ?? [];
        list.push({ id: r.account_id, amount });
        perMonth.set(r.bucket, list);
      }
    }

    const thisMonth = today.slice(0, 7);
    const points = monthsOf(range).map((month) => {
      for (const { id, amount } of perMonth.get(month) ?? []) {
        balance.set(id, (balance.get(id) ?? 0n) + amount);
      }
      return {
        month,
        asOf: month === thisMonth ? today : monthRange(month).end,
        ...summarize(
          accounts.rows.map((a) => ({
            subtype: a.subtype,
            cls: a.class,
            ledgerBalance: balance.get(a.id) ?? 0n,
          })),
        ),
      };
    });

    const breakdown: NetworthAccount[] = accounts.rows
      .map((a) => ({ a, natural: toNatural(balance.get(a.id) ?? 0n, a.class) }))
      .filter(({ a, natural }) => !a.archived || natural !== 0n)
      .sort((x, y) =>
        x.a.class !== y.a.class
          ? x.a.class === 'asset'
            ? -1
            : 1
          : x.natural === y.natural
            ? x.a.name.localeCompare(y.a.name)
            : x.natural > y.natural
              ? -1
              : 1,
      )
      .map(({ a, natural }) => ({
        id: a.id,
        name: a.name,
        subtype: a.subtype,
        class: a.class,
        balance: natural.toString(),
        archived: a.archived,
      }));

    return {
      ...range,
      firstMonth: await this.firstMonth(workspaceId),
      points,
      accounts: breakdown,
    };
  }

  /** A report as CSV (FR-REP-005): plain decimals, formula-safe text, a UTF-8 BOM for Excel. */
  async exportCsv(
    workspaceId: string,
    actorUserId: string,
    report: ReportName,
    range: ReportRange,
    kind: CategoryKind,
    requestId?: string,
  ): Promise<string> {
    let lines: string[];
    if (report === 'cashflow') {
      const r = await this.cashflow(workspaceId, range);
      const row = (label: string, m: Omit<CashflowMonth, 'month'>) =>
        csvRow([
          label,
          ...[m.income, m.expenses, m.net, m.cashIn, m.cashOut, m.netCash].map((v) =>
            decimal(BigInt(v)),
          ),
        ]);
      lines = [
        csvRow(['Month', 'Income', 'Expenses', 'Net', 'Money in', 'Money out', 'Net money']),
        ...r.months.map((m) => row(m.month, m)),
        row('Total', r.totals),
      ];
    } else if (report === 'spending') {
      const r = await this.spending(workspaceId, range, kind);
      const share = (bp: number | null) =>
        bp === null ? '' : `${Math.trunc(bp / 100)}.${String(bp % 100).padStart(2, '0')}`;
      lines = [csvRow(['Category', 'Subcategory', 'Amount', 'Share %'])];
      for (const g of r.categories) {
        lines.push(csvRow([g.name, '', decimal(BigInt(g.amount)), share(g.shareBp)]));
        if (g.subcategories.length > 0 && g.own !== '0') {
          lines.push(csvRow([g.name, `(${g.name})`, decimal(BigInt(g.own)), '']));
        }
        for (const s of g.subcategories) {
          lines.push(csvRow([g.name, s.name, decimal(BigInt(s.amount)), '']));
        }
      }
      lines.push(csvRow(['Total', '', decimal(BigInt(r.total)), '']));
    } else if (report === 'budgets') {
      const r = await this.budgets(workspaceId, range);
      const withOverall = r.months.filter((m) => m.overallLimit !== null);
      const overallLimit = withOverall.reduce((sum, m) => sum + BigInt(m.overallLimit!), 0n);
      const overallSpent = withOverall.reduce((sum, m) => sum + BigInt(m.spent), 0n);
      const overallOver = withOverall.filter((m) => BigInt(m.spent) > BigInt(m.overallLimit!));
      lines = [
        csvRow(['Budget', 'Main category', 'Budgeted months', 'Limit', 'Spent', 'Over months']),
        ...(withOverall.length
          ? [
              csvRow([
                'Overall',
                '',
                String(withOverall.length),
                decimal(overallLimit),
                decimal(overallSpent),
                String(overallOver.length),
              ]),
            ]
          : []),
        ...r.categories.map((c) =>
          csvRow([
            c.name,
            c.parentName ?? '',
            String(c.budgetedMonths),
            decimal(BigInt(c.limit)),
            decimal(BigInt(c.spent)),
            String(c.overMonths),
          ]),
        ),
      ];
    } else if (report === 'savings') {
      const r = await this.savings(workspaceId, range);
      lines = [
        csvRow(['Goal', 'Status', 'Target', 'Saved at end', 'Allocated in period', '% of target']),
        ...r.goals.map((g) =>
          csvRow([
            g.name,
            g.status,
            decimal(BigInt(g.target)),
            decimal(BigInt(g.savedAtEnd)),
            decimal(BigInt(g.allocated)),
            String(g.percentAtEnd),
          ]),
        ),
        csvRow([
          'Total',
          '',
          decimal(BigInt(r.totals.target)),
          decimal(BigInt(r.totals.savedAtEnd)),
          decimal(BigInt(r.totals.allocated)),
          '',
        ]),
      ];
    } else if (report === 'debts') {
      const r = await this.debts(workspaceId, range);
      lines = [
        csvRow([
          'Debt',
          'Counterparty',
          'Type',
          'Principal',
          'Outstanding at end',
          'Principal in period',
          'Interest in period',
          'Status',
        ]),
        ...r.debts.map((d) =>
          csvRow([
            d.name,
            d.counterparty,
            d.direction,
            decimal(BigInt(d.principal)),
            decimal(BigInt(d.outstandingAtEnd)),
            decimal(BigInt(d.principalInPeriod)),
            decimal(BigInt(d.interestInPeriod)),
            d.status,
          ]),
        ),
      ];
    } else {
      const r = await this.networth(workspaceId, range);
      lines = [
        csvRow(['Month', 'As of', 'Liquid', 'Assets', 'Liabilities', 'Net worth']),
        ...r.points.map((p) =>
          csvRow([
            p.month,
            p.asOf,
            ...[p.liquid, p.assets, p.liabilities, p.netWorth].map((v) => decimal(BigInt(v))),
          ]),
        ),
      ];
    }

    await this.audit.record({
      action: 'reports.exported',
      actorUserId,
      workspaceId,
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { report, from: range.from, to: range.to, format: 'csv' },
      requestId,
    });
    return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
  }

  /** Dates for a range; a range ending after this month (Asia/Dhaka) is refused. */
  private bounds(range: ReportRange) {
    const today = todayInDhaka();
    if (range.to > today.slice(0, 7)) {
      const message = 'The month can’t be in the future.';
      throw new BadRequestException({
        message,
        code: 'future_month',
        issues: [{ path: 'to', message }],
      });
    }
    const end = monthRange(range.to);
    return {
      today,
      start: monthRange(range.from).start,
      next: end.next,
      lastAsOf: range.to === today.slice(0, 7) ? today : end.end,
    };
  }

  /**
   * The month of the earliest entry; with `activity`, of the earliest income, expense or refund
   * (an opening balance or an existing debt dated in the past isn't when you started).
   */
  private async firstMonth(workspaceId: string, activity = false): Promise<string | null> {
    const r = await this.database.db.execute<{ first: string | null }>(sql`
      select to_char(min(entry_date), 'YYYY-MM') as first
        from journal_entries
       where workspace_id = ${workspaceId}
         ${activity ? sql`and kind in ('income', 'expense', 'refund')` : sql``}`);
    return r.rows[0]?.first ?? null;
  }
}

function figures(s: { income: bigint; expenses: bigint; cashIn: bigint; cashOut: bigint }) {
  return {
    income: s.income.toString(),
    expenses: s.expenses.toString(),
    net: (s.income - s.expenses).toString(),
    cashIn: s.cashIn.toString(),
    cashOut: s.cashOut.toString(),
    netCash: (s.cashIn - s.cashOut).toString(),
  };
}
