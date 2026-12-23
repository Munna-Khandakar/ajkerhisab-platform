import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  accountTypes,
  type Allocation,
  type AllocationList,
  type CreateAllocation,
  type CreateGoal,
  type Goal,
  type GoalList,
  type UpdateGoal,
} from '@ajkerhisab/contracts';
import {
  and,
  eq,
  goalAllocations,
  goals,
  inArray,
  ledgerAccounts,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../../common/dates.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { canMoveGoal, goalFigures, PACE_DAYS, withdrawableOn } from './goal-math.js';

type GoalRow = typeof goals.$inferSelect;

const notFound = () =>
  new NotFoundException({ message: 'Savings goal not found.', code: 'goal_not_found' });

const badRequest = (code: string, path: string, message: string) =>
  new BadRequestException({ message, code, issues: [{ path, message }] });

const unprocessable = (code: string, message: string) =>
  new UnprocessableEntityException({ error: 'Unprocessable Entity', message, code });

const STATUS_ACTIONS: Record<string, Record<string, string>> = {
  active: { completed: 'goal.completed', archived: 'goal.archived' },
  completed: { active: 'goal.reopened', archived: 'goal.archived' },
  archived: { active: 'goal.restored' },
};

/**
 * Savings goals (FR-GOAL-001..004). Allocations are virtual and never touch the ledger, so
 * balances, income and expenses never change. Allocation history is append-only (enforced by
 * a trigger, migration 0013). Creating a goal with an initial amount and recording an
 * allocation run in the caller's transaction, which holds the idempotency record: a retried
 * request never counts savings twice. Audit events carry no amounts.
 */
@Injectable()
export class GoalsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, includeArchived: boolean): Promise<GoalList> {
    const db = this.database.db;
    const rows = await db.select().from(goals).where(eq(goals.workspaceId, workspaceId));
    const visible = rows.filter((g) => includeArchived || g.status !== 'archived');
    const dtos = await this.toDtos(db, workspaceId, rows, visible);
    const rank = { active: 0, completed: 1, archived: 2 } as const;
    dtos.sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        (a.status === 'active'
          ? (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999')
          : (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt)) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
    return { goals: dtos, archivedCount: rows.filter((g) => g.status === 'archived').length };
  }

  async get(workspaceId: string, goalId: string, db: Database = this.database.db): Promise<Goal> {
    const row = await this.find(db, workspaceId, goalId);
    const all = await db.select().from(goals).where(eq(goals.workspaceId, workspaceId));
    const [dto] = await this.toDtos(db, workspaceId, all, [row]);
    return dto!;
  }

  async create(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    input: CreateGoal,
    requestId: string,
  ): Promise<Goal> {
    const today = todayInDhaka();
    if (input.targetDate && input.targetDate < today) {
      throw badRequest('target_date_past', 'targetDate', 'The target date can’t be in the past.');
    }
    if (input.linkedAccountId) await this.assertLinkable(tx, workspaceId, input.linkedAccountId);
    const [row] = await tx
      .insert(goals)
      .values({
        workspaceId,
        name: input.name,
        targetAmount: BigInt(input.target),
        targetDate: input.targetDate ?? null,
        linkedAccountId: input.linkedAccountId ?? null,
        createdByUserId: actorUserId,
      })
      .returning();
    if (input.initialAmount) {
      await tx.insert(goalAllocations).values({
        workspaceId,
        goalId: row!.id,
        amount: BigInt(input.initialAmount),
        allocationDate: today,
        createdByUserId: actorUserId,
      });
    }
    await this.audit.record(
      {
        action: 'goal.created',
        actorUserId,
        workspaceId,
        targetType: 'goal',
        targetId: row!.id,
        metadata: { linked: Boolean(input.linkedAccountId), initial: Boolean(input.initialAmount) },
        requestId,
      },
      tx,
    );
    return this.get(workspaceId, row!.id, tx);
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    goalId: string,
    input: UpdateGoal,
    requestId: string,
  ): Promise<Goal> {
    return this.database.db.transaction(async (tx) => {
      const current = await this.find(tx, workspaceId, goalId, true);
      const status = input.status ?? current.status;
      if (!canMoveGoal(current.status, status)) {
        throw unprocessable(
          'invalid_status_change',
          'Restore the goal before marking it completed.',
        );
      }
      if (
        input.targetDate !== undefined &&
        input.targetDate !== null &&
        input.targetDate !== current.targetDate &&
        input.targetDate < todayInDhaka()
      ) {
        throw badRequest('target_date_past', 'targetDate', 'The target date can’t be in the past.');
      }
      if (input.linkedAccountId && input.linkedAccountId !== current.linkedAccountId) {
        await this.assertLinkable(tx, workspaceId, input.linkedAccountId);
      }
      const completedAt =
        status === 'completed' && current.status !== 'completed'
          ? new Date()
          : status === 'active'
            ? null
            : current.completedAt;
      await tx
        .update(goals)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.target !== undefined ? { targetAmount: BigInt(input.target) } : {}),
          ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
          ...(input.linkedAccountId !== undefined
            ? { linkedAccountId: input.linkedAccountId }
            : {}),
          status,
          completedAt,
        })
        .where(and(eq(goals.workspaceId, workspaceId), eq(goals.id, goalId)));
      const changed = Object.keys(input).filter((k) => k !== 'status');
      await this.audit.record(
        {
          action:
            status !== current.status
              ? (STATUS_ACTIONS[current.status]?.[status] ?? 'goal.updated')
              : 'goal.updated',
          actorUserId,
          workspaceId,
          targetType: 'goal',
          targetId: goalId,
          metadata: { changed },
          requestId,
        },
        tx,
      );
      return this.get(workspaceId, goalId, tx);
    });
  }

  /** Set money aside or release it, in the caller's transaction (with its idempotency record). */
  async allocate(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    goalId: string,
    input: CreateAllocation,
    requestId: string,
  ): Promise<Goal> {
    if (input.date > todayInDhaka()) {
      throw badRequest('future_date', 'date', 'The date can’t be in the future.');
    }
    // The row lock serializes allocations to one goal, so a withdrawal can't overdraw it.
    const goal = await this.find(tx, workspaceId, goalId, true);
    if (goal.status !== 'active') {
      throw unprocessable(
        'goal_not_active',
        goal.status === 'completed'
          ? 'This goal is completed. Reopen it to change its savings.'
          : 'This goal is archived. Restore it to change its savings.',
      );
    }
    const amount = BigInt(input.amount);
    if (input.type === 'withdraw') {
      // Checked on its date too: a backdated withdrawal can't leave the goal below nothing
      // on any day of its history (or in the savings report for that month).
      const history = await tx
        .select({ amount: goalAllocations.amount, date: goalAllocations.allocationDate })
        .from(goalAllocations)
        .where(
          and(eq(goalAllocations.workspaceId, workspaceId), eq(goalAllocations.goalId, goalId)),
        )
        .orderBy(goalAllocations.allocationDate, goalAllocations.createdAt, goalAllocations.id);
      if (amount > withdrawableOn(history, input.date)) {
        throw unprocessable(
          'insufficient_savings',
          'You can’t withdraw more than this goal had saved on that date.',
        );
      }
    }
    await tx.insert(goalAllocations).values({
      workspaceId,
      goalId,
      amount: input.type === 'withdraw' ? -amount : amount,
      allocationDate: input.date,
      note: input.note || null,
      createdByUserId: actorUserId,
    });
    await this.audit.record(
      {
        action: input.type === 'withdraw' ? 'goal.withdrawn' : 'goal.allocated',
        actorUserId,
        workspaceId,
        targetType: 'goal',
        targetId: goalId,
        metadata: { date: input.date },
        requestId,
      },
      tx,
    );
    return this.get(workspaceId, goalId, tx);
  }

  async allocations(workspaceId: string, goalId: string): Promise<AllocationList> {
    const db = this.database.db;
    await this.find(db, workspaceId, goalId);
    const rows = await db
      .select()
      .from(goalAllocations)
      .where(and(eq(goalAllocations.workspaceId, workspaceId), eq(goalAllocations.goalId, goalId)))
      .orderBy(goalAllocations.allocationDate, goalAllocations.createdAt, goalAllocations.id);
    let saved = 0n;
    const list: Allocation[] = rows.map((r) => {
      saved += r.amount;
      return {
        id: r.id,
        amount: r.amount.toString(),
        date: r.allocationDate,
        note: r.note,
        savedAfter: saved.toString(),
        createdAt: r.createdAt.toISOString(),
      };
    });
    return { allocations: list.reverse() };
  }

  private async find(db: Database, workspaceId: string, goalId: string, lock = false) {
    const query = db
      .select()
      .from(goals)
      .where(and(eq(goals.workspaceId, workspaceId), eq(goals.id, goalId)));
    const [row] = lock ? await query.for('update') : await query;
    if (!row) throw notFound();
    return row;
  }

  /** A linked account must be one of the workspace's active asset accounts. */
  private async assertLinkable(db: Database, workspaceId: string, accountId: string) {
    const [account] = await db
      .select({ class: ledgerAccounts.class, archivedAt: ledgerAccounts.archivedAt })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, accountId),
          inArray(ledgerAccounts.subtype, [...accountTypes]),
        ),
      );
    if (!account) {
      throw new NotFoundException({ message: 'Account not found.', code: 'account_not_found' });
    }
    if (account.class !== 'asset') {
      throw badRequest(
        'account_not_asset',
        'linkedAccountId',
        'Savings can be kept in cash, bank, wallet or savings accounts, not a card or loan.',
      );
    }
    if (account.archivedAt) {
      throw unprocessable('account_archived', 'This account is archived. Restore it to link it.');
    }
  }

  private async savedByGoal(db: Database, workspaceId: string, goalIds: readonly string[]) {
    const result = new Map<string, bigint>();
    if (!goalIds.length) return result;
    const rows = await db
      .select({
        goalId: goalAllocations.goalId,
        total: sql<string>`sum(${goalAllocations.amount})::text`,
      })
      .from(goalAllocations)
      .where(
        and(
          eq(goalAllocations.workspaceId, workspaceId),
          inArray(goalAllocations.goalId, [...goalIds]),
        ),
      )
      .groupBy(goalAllocations.goalId);
    for (const r of rows) result.set(r.goalId, BigInt(r.total));
    return result;
  }

  /**
   * Figures for `visible` goals. `all` (the workspace's goals) is needed for the linked-account
   * shortfall: every active goal kept in the same account counts against its balance.
   */
  private async toDtos(
    db: Database,
    workspaceId: string,
    all: readonly GoalRow[],
    visible: readonly GoalRow[],
  ): Promise<Goal[]> {
    if (!visible.length) return [];
    const today = todayInDhaka();
    const saved = await this.savedByGoal(
      db,
      workspaceId,
      all.map((g) => g.id),
    );
    const recentRows = await db
      .select({
        goalId: goalAllocations.goalId,
        total: sql<string>`sum(${goalAllocations.amount})::text`,
      })
      .from(goalAllocations)
      .where(
        and(
          eq(goalAllocations.workspaceId, workspaceId),
          inArray(
            goalAllocations.goalId,
            visible.map((g) => g.id),
          ),
          sql`${goalAllocations.allocationDate} between ${addDays(today, -(PACE_DAYS - 1))}::date and ${today}::date`,
        ),
      )
      .groupBy(goalAllocations.goalId);
    const recent = new Map(recentRows.map((r) => [r.goalId, BigInt(r.total)]));

    // Linked accounts: allocated (active goals) versus the account's balance.
    const linked = [...new Set(all.map((g) => g.linkedAccountId).filter((id) => id !== null))];
    const balances = await this.ledger.balances(workspaceId, linked, db);
    const allocated = new Map<string, bigint>();
    for (const g of all) {
      if (g.status !== 'active' || !g.linkedAccountId) continue;
      allocated.set(
        g.linkedAccountId,
        (allocated.get(g.linkedAccountId) ?? 0n) + (saved.get(g.id) ?? 0n),
      );
    }

    return visible.map((g) => {
      const goalSaved = saved.get(g.id) ?? 0n;
      const figures = goalFigures({
        target: g.targetAmount,
        saved: goalSaved,
        recentNet: recent.get(g.id) ?? 0n,
        targetDate: g.targetDate,
        today,
      });
      let shortfall: bigint | null = null;
      if (g.status === 'active' && g.linkedAccountId) {
        const gap =
          (allocated.get(g.linkedAccountId) ?? 0n) - (balances.get(g.linkedAccountId) ?? 0n);
        if (gap > 0n) shortfall = gap;
      }
      return {
        id: g.id,
        name: g.name,
        target: g.targetAmount.toString(),
        targetDate: g.targetDate,
        linkedAccountId: g.linkedAccountId,
        status: g.status,
        completedAt: g.completedAt?.toISOString() ?? null,
        saved: goalSaved.toString(),
        remaining: figures.remaining.toString(),
        percent: figures.percent,
        reached: figures.reached,
        monthlyPace: figures.monthlyPace?.toString() ?? null,
        estimatedMonth: figures.estimatedMonth,
        neededPerMonth: figures.neededPerMonth?.toString() ?? null,
        overdue: figures.overdue,
        linkedAccountShortfall: shortfall?.toString() ?? null,
        createdAt: g.createdAt.toISOString(),
      };
    });
  }
}
