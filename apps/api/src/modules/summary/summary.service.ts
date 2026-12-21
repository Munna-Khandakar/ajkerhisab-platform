import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { liquidAccountTypes, type FinancialSummary } from '@ajkerhisab/contracts';
import { sql, type DatabaseHandle } from '@ajkerhisab/db';
import { monthRange, todayInDhaka } from '../../common/dates.js';
import { summarize } from '../accounts/account-math.js';
import { DATABASE } from '../database/database.module.js';

const LIQUID = sql.join(
  liquidAccountTypes.map((t) => sql`${t}`),
  sql`, `,
);

/**
 * Monthly totals and balances (FR-DASH-001, P3-11). Nothing is stored: every figure is a sum of
 * journal lines in bigint minor units, so the summary always reconciles with the ledger.
 * Reversals and corrections are dated like the entries they cancel, so a reversed transaction
 * nets to zero in its own month, and a refund counts in the month it was received.
 */
@Injectable()
export class SummaryService {
  constructor(@Inject(DATABASE) private readonly database: DatabaseHandle) {}

  async get(workspaceId: string, month?: string): Promise<FinancialSummary> {
    const today = todayInDhaka();
    const thisMonth = today.slice(0, 7);
    const selected = month ?? thisMonth;
    if (selected > thisMonth) {
      const message = 'The month can’t be in the future.';
      throw new BadRequestException({
        message,
        code: 'future_month',
        issues: [{ path: 'month', message }],
      });
    }
    const { start, end, next } = monthRange(selected);
    const asOf = selected === thisMonth ? today : end;
    const db = this.database.db;

    // Income and expense accounts: ledger signs are debit-positive, so income is the negated
    // sum. Liquid accounts: the change from the month's entries, minus opening balances (and
    // anything reversing one), which bring existing money into the books rather than move it.
    const flows = await db.execute<{ income: string; expenses: string; net_cash_flow: string }>(sql`
      select coalesce(-sum(l.amount) filter (where a.class = 'income'), 0)::text as income,
             coalesce(sum(l.amount) filter (where a.class = 'expense'), 0)::text as expenses,
             coalesce(sum(l.amount) filter (
               where a.class = 'asset' and a.subtype in (${LIQUID})
                 and e.kind <> 'opening_balance'
                 and not exists (
                   select 1 from journal_entries o
                    where o.workspace_id = e.workspace_id and o.id = e.reverses_entry_id
                      and o.kind = 'opening_balance')
             ), 0)::text as net_cash_flow
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${workspaceId}
         and e.entry_date >= ${start}::date and e.entry_date < ${next}::date`);

    // Every asset and liability account, archived included: archiving hides an account, it
    // doesn't make its money disappear.
    const accounts = await db.execute<{ class: string; subtype: string; balance: string }>(sql`
      select a.class, a.subtype, coalesce(sum(l.amount), 0)::text as balance
        from ledger_accounts a
        left join (
          journal_lines l
          join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
                                and e.entry_date <= ${asOf}::date
        ) on l.workspace_id = a.workspace_id and l.ledger_account_id = a.id
       where a.workspace_id = ${workspaceId} and a.class in ('asset', 'liability')
       group by a.id, a.class, a.subtype`);

    const totals = flows.rows[0]!;
    return {
      month: selected,
      asOf,
      income: totals.income,
      expenses: totals.expenses,
      netCashFlow: totals.net_cash_flow,
      balances: summarize(
        accounts.rows.map((r) => ({
          subtype: r.subtype,
          cls: r.class === 'liability' ? 'liability' : 'asset',
          ledgerBalance: BigInt(r.balance),
        })),
      ),
    };
  }
}
