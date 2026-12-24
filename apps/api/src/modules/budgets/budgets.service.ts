import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  Budget,
  BudgetList,
  CopyBudgets,
  CopyBudgetsResult,
  CreateBudget,
  UpdateBudget,
} from '@ajkerhisab/contracts';
import {
  and,
  budgets,
  categories,
  eq,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { monthRange, shiftMonth, todayInDhaka } from '../../common/dates.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../../common/pg-errors.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { budgetFigures, editableMonthError, spendingByCategory } from './budget-math.js';

type BudgetRow = typeof budgets.$inferSelect;
type BudgetCore = Pick<BudgetRow, 'id' | 'categoryId' | 'limitAmount'>;

const notFound = () =>
  new NotFoundException({ message: 'Budget not found.', code: 'budget_not_found' });

const MONTH_MESSAGES = {
  month_in_past: 'Budgets for past months can’t be changed.',
  month_too_far: 'Budgets can be set up to 12 months ahead.',
} as const;

/**
 * Monthly budgets (FR-BUD-001..003). Budgets are plans: nothing here posts to the ledger, and
 * spending is computed on every read from journal lines on expense accounts, so it always
 * reconciles with the summary (P3-11). Budgets are not financial writes, so writes take no
 * Idempotency-Key: the unique (workspace, month, category) constraint makes a repeated create
 * a 409, and copying keeps what is already there.
 */
@Injectable()
export class BudgetsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, month?: string): Promise<BudgetList> {
    const thisMonth = todayInDhaka().slice(0, 7);
    const selected = month ?? thisMonth;
    const db = this.database.db;
    const rows = await this.rowsOf(db, workspaceId, selected);
    const previous = await this.rowsOf(db, workspaceId, shiftMonth(selected, -1));
    return {
      month: selected,
      editable: editableMonthError(selected, thisMonth) === null,
      budgets: await this.withSpending(db, workspaceId, selected, rows),
      previousMonthCount: previous.length,
    };
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    input: CreateBudget,
    requestId: string,
    db: Database = this.database.db,
  ): Promise<Budget> {
    this.assertEditable(input.month);
    return db.transaction(async (tx) => {
      if (input.categoryId) await this.assertBudgetableCategory(tx, workspaceId, input.categoryId);
      let row: BudgetRow;
      try {
        [row] = (await tx
          .insert(budgets)
          .values({
            workspaceId,
            month: `${input.month}-01`,
            categoryId: input.categoryId,
            limitAmount: BigInt(input.limit),
            createdByUserId: actorUserId,
          })
          .returning()) as [BudgetRow];
      } catch (error) {
        if (pgErrorCode(error) === UNIQUE_VIOLATION) {
          throw new ConflictException({
            message: 'This budget already exists for the chosen month.',
            code: 'duplicate_budget',
          });
        }
        throw error;
      }
      await this.audit.record(
        {
          action: 'budget.created',
          actorUserId,
          workspaceId,
          targetType: 'budget',
          targetId: row.id,
          metadata: { month: input.month, categoryId: input.categoryId },
          requestId,
        },
        tx,
      );
      const [budget] = await this.withSpending(tx, workspaceId, input.month, [row]);
      return budget!;
    });
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    budgetId: string,
    input: UpdateBudget,
    requestId: string,
  ): Promise<Budget> {
    return this.database.db.transaction(async (tx) => {
      const current = await this.find(tx, workspaceId, budgetId);
      const month = current.month.slice(0, 7);
      this.assertEditable(month);
      const [row] = (await tx
        .update(budgets)
        .set({ limitAmount: BigInt(input.limit) })
        .where(and(eq(budgets.workspaceId, workspaceId), eq(budgets.id, budgetId)))
        .returning()) as [BudgetRow];
      await this.audit.record(
        {
          action: 'budget.updated',
          actorUserId,
          workspaceId,
          targetType: 'budget',
          targetId: budgetId,
          metadata: { month, categoryId: row.categoryId, changed: ['limit'] },
          requestId,
        },
        tx,
      );
      const [budget] = await this.withSpending(tx, workspaceId, month, [row]);
      return budget!;
    });
  }

  async remove(workspaceId: string, actorUserId: string, budgetId: string, requestId: string) {
    await this.database.db.transaction(async (tx) => {
      const current = await this.find(tx, workspaceId, budgetId);
      const month = current.month.slice(0, 7);
      this.assertEditable(month);
      await tx
        .delete(budgets)
        .where(and(eq(budgets.workspaceId, workspaceId), eq(budgets.id, budgetId)));
      await this.audit.record(
        {
          action: 'budget.deleted',
          actorUserId,
          workspaceId,
          targetType: 'budget',
          targetId: budgetId,
          metadata: { month, categoryId: current.categoryId },
          requestId,
        },
        tx,
      );
    });
  }

  /**
   * Copy the previous month's budgets into `month` (FR-BUD-003). Budgets `month` already has
   * are kept as they are, and archived categories aren't carried forward.
   */
  async copy(
    workspaceId: string,
    actorUserId: string,
    input: CopyBudgets,
    requestId: string,
  ): Promise<CopyBudgetsResult> {
    this.assertEditable(input.month);
    const from = shiftMonth(input.month, -1);
    return this.database.db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ id: string }>(sql`
        insert into budgets (workspace_id, month, category_id, limit_amount, currency, created_by_user_id)
        select s.workspace_id, ${`${input.month}-01`}::date, s.category_id, s.limit_amount, s.currency, ${actorUserId}
          from budgets s
          left join categories c on c.workspace_id = s.workspace_id and c.id = s.category_id
         where s.workspace_id = ${workspaceId} and s.month = ${`${from}-01`}::date
           and (s.category_id is null or c.archived_at is null)
        on conflict on constraint budgets_month_category_unique do nothing
        returning id`);
      const source = await this.rowsOf(tx, workspaceId, from);
      const copied = rows.length;
      if (copied > 0) {
        await this.audit.record(
          {
            action: 'budgets.copied',
            actorUserId,
            workspaceId,
            targetType: 'workspace',
            targetId: workspaceId,
            metadata: { from, to: input.month, copied },
            requestId,
          },
          tx,
        );
      }
      return { month: input.month, copied, kept: source.length - copied };
    });
  }

  private assertEditable(month: string) {
    const error = editableMonthError(month, todayInDhaka().slice(0, 7));
    if (!error) return;
    throw new UnprocessableEntityException({
      error: 'Unprocessable Entity',
      message: MONTH_MESSAGES[error],
      code: error,
      issues: [{ path: 'month', message: MONTH_MESSAGES[error] }],
    });
  }

  private async assertBudgetableCategory(tx: Database, workspaceId: string, categoryId: string) {
    const [category] = await tx
      .select({ kind: categories.kind, archivedAt: categories.archivedAt })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, categoryId)));
    if (!category) {
      throw new NotFoundException({ message: 'Category not found.', code: 'category_not_found' });
    }
    if (category.kind !== 'expense') {
      const message = 'Budgets are for expense categories.';
      throw new BadRequestException({
        message,
        code: 'category_not_expense',
        issues: [{ path: 'categoryId', message }],
      });
    }
    if (category.archivedAt) {
      throw new UnprocessableEntityException({
        error: 'Unprocessable Entity',
        message: 'This category is archived. Restore it to budget for it.',
        code: 'category_archived',
      });
    }
  }

  private async find(tx: Database, workspaceId: string, budgetId: string) {
    const [row] = await tx
      .select()
      .from(budgets)
      .where(and(eq(budgets.workspaceId, workspaceId), eq(budgets.id, budgetId)))
      .for('update');
    if (!row) throw notFound();
    return row;
  }

  /** A month's budgets: overall first, then by main category name and subcategory name. */
  private async rowsOf(db: Database, workspaceId: string, month: string): Promise<BudgetCore[]> {
    const { rows } = await db.execute<{
      id: string;
      category_id: string | null;
      limit: string;
    }>(sql`
      select b.id, b.category_id, b.limit_amount::text as limit
        from budgets b
        left join categories c on c.workspace_id = b.workspace_id and c.id = b.category_id
        left join categories p on p.workspace_id = c.workspace_id and p.id = c.parent_id
       where b.workspace_id = ${workspaceId} and b.month = ${`${month}-01`}::date
       order by b.category_id is not null, lower(coalesce(p.name, c.name)), c.parent_id is not null,
                lower(c.name), b.id`);
    return rows.map((r) => ({ id: r.id, categoryId: r.category_id, limitAmount: BigInt(r.limit) }));
  }

  /** Spending for the month, from journal lines: expenses net of refunds and reversals. */
  private async withSpending(
    db: Database,
    workspaceId: string,
    month: string,
    rows: readonly BudgetCore[],
  ): Promise<Budget[]> {
    if (!rows.length) return [];
    const { start, next } = monthRange(month);
    const sums = await db.execute<{ ledger_account_id: string; total: string }>(sql`
      select l.ledger_account_id, sum(l.amount)::text as total
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
       where l.workspace_id = ${workspaceId} and a.class = 'expense'
         and e.entry_date >= ${start}::date and e.entry_date < ${next}::date
       group by l.ledger_account_id`);
    const byAccount = new Map(sums.rows.map((r) => [r.ledger_account_id, BigInt(r.total)]));
    let total = 0n;
    for (const amount of byAccount.values()) total += amount;
    const nodes = await db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        ledgerAccountId: categories.ledgerAccountId,
      })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.kind, 'expense')));
    const byCategory = spendingByCategory(nodes, byAccount);

    return rows.map((row) => {
      const spent = row.categoryId ? (byCategory.get(row.categoryId) ?? 0n) : total;
      const figures = budgetFigures(row.limitAmount, spent);
      return {
        id: row.id,
        month,
        categoryId: row.categoryId,
        limit: row.limitAmount.toString(),
        spent: spent.toString(),
        remaining: figures.remaining.toString(),
        percentUsed: figures.percentUsed,
        over: figures.over,
      };
    });
  }
}
