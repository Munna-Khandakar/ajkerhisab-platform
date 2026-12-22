import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type DashboardLayout,
  type DashboardLayoutItem,
  type InsightList,
} from '@ajkerhisab/contracts';
import { and, eq, sql, workspaceMembers, type DatabaseHandle } from '@ajkerhisab/db';
import { todayInDhaka } from '../../common/dates.js';
import { BillsService } from '../bills/bills.service.js';
import { BudgetsService } from '../budgets/budgets.service.js';
import { DATABASE } from '../database/database.module.js';
import { DebtsService } from '../debts/debts.service.js';
import { GoalsService } from '../goals/goals.service.js';
import { buildInsights, previousWindow } from './insight-rules.js';
import { defaultLayout, readLayout } from './layout.js';

/** Per-member dashboard layout (FR-DASH-003) and rule-based insights (FR-DASH-006). */
@Injectable()
export class DashboardService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly budgets: BudgetsService,
    private readonly bills: BillsService,
    private readonly debts: DebtsService,
    private readonly goals: GoalsService,
  ) {}

  async layout(workspaceId: string, userId: string): Promise<DashboardLayout> {
    const [row] = await this.database.db
      .select({ layout: workspaceMembers.dashboardLayout })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      );
    if (!row) throw new NotFoundException();
    const defaults = defaultLayout();
    const stored = readLayout(row.layout, defaults);
    return { widgets: stored ?? defaults, customized: stored !== null };
  }

  /** Save (or with null, forget) this member's layout. A preference: not audited. */
  async saveLayout(
    workspaceId: string,
    userId: string,
    widgets: readonly DashboardLayoutItem[] | null,
  ): Promise<DashboardLayout> {
    await this.database.db
      .update(workspaceMembers)
      .set({
        dashboardLayout:
          widgets === null ? null : widgets.map(({ id, visible }) => ({ id, visible })),
      })
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      );
    return this.layout(workspaceId, userId);
  }

  async insights(workspaceId: string): Promise<InsightList> {
    const today = todayInDhaka();
    const month = today.slice(0, 7);
    const previous = previousWindow(today);
    const [budgetList, billList, debtList, goalList, names, current, before] = await Promise.all([
      this.budgets.list(workspaceId, month),
      this.bills.list(workspaceId, 'open'),
      this.debts.list(workspaceId, undefined, false),
      this.goals.list(workspaceId, false),
      this.database.db.execute<{ id: string; name: string }>(sql`
        select id, name from categories where workspace_id = ${workspaceId} and kind = 'expense'`),
      this.expenses(workspaceId, `${month}-01`, today),
      this.expenses(workspaceId, previous.start, previous.end),
    ]);
    return {
      month,
      asOf: today,
      insights: buildInsights({
        today,
        budgets: budgetList.budgets,
        categoryNames: new Map(names.rows.map((r) => [r.id, r.name])),
        bills: billList.bills,
        debts: debtList.debts,
        goals: goalList.goals,
        spending: { current, previous: before },
      }),
    };
  }

  /** Expenses net of refunds over inclusive dates: the same lines the spending report sums. */
  private async expenses(workspaceId: string, from: string, to: string): Promise<bigint> {
    const result = await this.database.db.execute<{ amount: string }>(sql`
      select coalesce(sum(l.amount), 0)::text as amount
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join categories c on c.workspace_id = l.workspace_id and c.ledger_account_id = l.ledger_account_id
       where l.workspace_id = ${workspaceId}
         and c.kind = 'expense'
         and e.entry_date >= ${from}::date and e.entry_date <= ${to}::date`);
    return BigInt(result.rows[0]?.amount ?? '0');
  }
}
