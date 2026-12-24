import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  accountTypes,
  isLiabilityType,
  RECURRING_DAYS_BACK,
  RECURRING_YEARS_AHEAD,
  type AccountType,
  type Bill,
  type BillList,
  type BillPaymentList,
  type CreateBill,
  type PayBill,
  type PayBillResult,
  type UpdateBill,
} from '@ajkerhisab/contracts';
import {
  and,
  billPayments,
  bills,
  categories,
  eq,
  inArray,
  ledgerAccounts,
  payees,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { addDays, monthRange, todayInDhaka } from '../../common/dates.js';
import { anchorOf, nextOccurrence } from '../../common/schedule.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { billFigures } from './bill-math.js';

type BillRow = typeof bills.$inferSelect;

interface Loaded {
  row: BillRow;
  paid: bigint;
  nextBillId: string | null;
}

const notFound = () =>
  new NotFoundException({ message: 'Bill not found.', code: 'bill_not_found' });

const fail = (
  status: 'not_found' | 'archived' | 'invalid',
  code: string,
  message: string,
  path?: string,
) => {
  const body = { message, code, ...(path ? { issues: [{ path, message }] } : {}) };
  if (status === 'not_found') return new NotFoundException(body);
  if (status === 'archived')
    return new UnprocessableEntityException({ error: 'Unprocessable Entity', ...body });
  return new BadRequestException({ error: 'Bad Request', ...body });
};

/** Settled bills listed at most. */
const SETTLED_LIMIT = 50;

/**
 * Bills and subscriptions (FR-BILL-001..003). A payment is an expense posted through
 * TransactionsService (`source: bill`) and linked in `bill_payments`; the paid amount counts
 * posted entries only, so reversing a payment reopens the bill, and financial edits of a payment
 * are refused there. Fully paying or closing a repeating bill inserts its next occurrence with
 * ON CONFLICT on unique(previous_bill_id): exactly once, whatever retries or reversals happen.
 * Audit events carry dates, never amounts or names.
 */
@Injectable()
export class BillsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly transactions: TransactionsService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, view: 'open' | 'settled'): Promise<BillList> {
    const db = this.database.db;
    const today = todayInDhaka();
    const all = (await this.load(db, workspaceId)).map((b) => this.toDto(b, today));
    const open = all.filter((b) => b.status !== 'paid' && b.status !== 'closed');
    const settled = all.length - open.length;
    const shown =
      view === 'open'
        ? open.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name))
        : all
            .filter((b) => b.status === 'paid' || b.status === 'closed')
            .sort((a, b) => b.dueDate.localeCompare(a.dueDate) || a.name.localeCompare(b.name))
            .slice(0, SETTLED_LIMIT);
    const overdue = open.filter((b) => b.status === 'overdue');
    const sum = (list: Bill[]) => list.reduce((s, b) => s + BigInt(b.outstanding), 0n).toString();

    const { start, end } = monthRange(today.slice(0, 7));
    const { rows } = await db.execute<{ total: string | null }>(sql`
      select sum(l.amount)::text as total
        from bill_payments bp
        join journal_entries e on e.workspace_id = bp.workspace_id and e.id = bp.entry_id
        join journal_lines l on l.workspace_id = e.workspace_id and l.entry_id = e.id
       where bp.workspace_id = ${workspaceId}::uuid and e.status = 'posted' and l.amount > 0
         and e.entry_date between ${start}::date and ${end}::date`);

    return {
      view,
      bills: shown,
      summary: {
        outstanding: sum(open),
        openCount: open.length,
        overdue: sum(overdue),
        overdueCount: overdue.length,
        settledCount: settled,
        paidThisMonth: rows[0]?.total ?? '0',
      },
    };
  }

  async get(workspaceId: string, id: string, db: Database = this.database.db): Promise<Bill> {
    const [loaded] = await this.load(db, workspaceId, id);
    if (!loaded) throw notFound();
    return this.toDto(loaded, todayInDhaka());
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    input: CreateBill,
    requestId: string,
    db: Database = this.database.db,
  ): Promise<Bill> {
    this.assertDueDate(input.dueDate);
    return db.transaction(async (tx) => {
      await this.assertCategory(tx, workspaceId, input.categoryId);
      if (input.payeeId) await this.assertPayee(tx, workspaceId, input.payeeId);
      const [row] = await tx
        .insert(bills)
        .values({
          workspaceId,
          name: input.name,
          amount: BigInt(input.amount),
          dueDate: input.dueDate,
          categoryId: input.categoryId,
          payeeId: input.payeeId ?? null,
          frequency: input.frequency,
          anchorDay: anchorOf(input.dueDate),
          createdByUserId: actorUserId,
        })
        .returning();
      await this.auditEvent(tx, 'bill.created', workspaceId, actorUserId, row!.id, requestId, {
        frequency: input.frequency,
      });
      return this.get(workspaceId, row!.id, tx);
    });
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    id: string,
    input: UpdateBill,
    requestId: string,
  ): Promise<Bill> {
    return this.database.db.transaction(async (tx) => {
      const { row, paid } = await this.lock(tx, workspaceId, id);
      if (row.closedAt) throw fail('archived', 'bill_closed', 'This bill is closed.');
      if (paid >= row.amount) throw fail('archived', 'bill_paid', 'This bill is already paid.');
      if (input.amount !== undefined && BigInt(input.amount) < paid) {
        throw fail(
          'invalid',
          'amount_below_paid',
          'The amount can’t be less than what is already paid.',
          'amount',
        );
      }
      if (input.dueDate !== undefined && input.dueDate !== row.dueDate) {
        this.assertDueDate(input.dueDate);
      }
      // A bill reopened by reversing its payment keeps the next bill made when it was paid; a
      // new schedule here would leave that next bill on the old one, so change it there.
      const scheduleChanges =
        (input.dueDate !== undefined && input.dueDate !== row.dueDate) ||
        (input.frequency !== undefined && input.frequency !== row.frequency);
      if (scheduleChanges) {
        const [next] = await tx
          .select({ id: bills.id })
          .from(bills)
          .where(and(eq(bills.workspaceId, workspaceId), eq(bills.previousBillId, id)))
          .limit(1);
        if (next) {
          throw fail(
            'archived',
            'next_bill_exists',
            'The next bill was already created. Change the schedule on that bill.',
            input.dueDate !== undefined ? 'dueDate' : 'frequency',
          );
        }
      }
      if (input.categoryId && input.categoryId !== row.categoryId) {
        await this.assertCategory(tx, workspaceId, input.categoryId);
      }
      if (input.payeeId && input.payeeId !== row.payeeId) {
        await this.assertPayee(tx, workspaceId, input.payeeId);
      }
      const dueDate = input.dueDate ?? row.dueDate;
      const [updated] = await tx
        .update(bills)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.amount !== undefined ? { amount: BigInt(input.amount) } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.payeeId !== undefined ? { payeeId: input.payeeId } : {}),
          ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
          dueDate,
          anchorDay: dueDate !== row.dueDate ? anchorOf(dueDate) : row.anchorDay,
        })
        .where(and(eq(bills.workspaceId, workspaceId), eq(bills.id, id)))
        .returning();
      // Lowering the amount to what is paid settles the bill.
      if (paid >= updated!.amount) await this.ensureNext(tx, updated!);
      await this.auditEvent(tx, 'bill.updated', workspaceId, actorUserId, id, requestId, {
        changed: Object.keys(input),
      });
      return this.get(workspaceId, id, tx);
    });
  }

  /** Only a bill with no history: never paid, not closed, no next occurrence. */
  async remove(workspaceId: string, actorUserId: string, id: string, requestId: string) {
    await this.database.db.transaction(async (tx) => {
      const { row, nextBillId } = await this.lock(tx, workspaceId, id);
      const [payment] = await tx
        .select({ id: billPayments.id })
        .from(billPayments)
        .where(and(eq(billPayments.workspaceId, workspaceId), eq(billPayments.billId, id)))
        .limit(1);
      if (payment || row.closedAt || nextBillId) {
        throw new ConflictException({
          message: 'This bill has payments or history, so it can’t be deleted. Close it instead.',
          code: 'bill_has_history',
        });
      }
      await tx.delete(bills).where(and(eq(bills.workspaceId, workspaceId), eq(bills.id, id)));
      await this.auditEvent(tx, 'bill.deleted', workspaceId, actorUserId, id, requestId, {});
    });
  }

  /** Record a payment as an expense, in the caller's transaction (with its idempotency record). */
  async pay(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    id: string,
    input: PayBill,
    requestId: string,
  ): Promise<PayBillResult> {
    const { row, paid } = await this.lock(tx, workspaceId, id);
    if (row.closedAt) throw fail('archived', 'bill_closed', 'This bill is closed.');
    const outstanding = row.amount - paid;
    if (outstanding <= 0n) throw fail('archived', 'bill_paid', 'This bill is already paid.');
    const amount = BigInt(input.amount);
    if (amount > outstanding) {
      throw fail(
        'archived',
        'exceeds_outstanding',
        'A payment can’t be more than what is outstanding.',
        'amount',
      );
    }
    await this.assertPayable(tx, workspaceId, input.accountId);
    const transaction = await this.transactions.create(
      tx,
      workspaceId,
      actorUserId,
      {
        kind: 'expense',
        amount,
        date: input.date,
        accountId: input.accountId,
        categoryId: row.categoryId,
        payeeId: row.payeeId,
        description: row.name,
        ...(input.note ? { note: input.note } : {}),
        source: 'bill',
      },
      requestId,
    );
    await tx.insert(billPayments).values({
      workspaceId,
      billId: id,
      entryId: transaction.id,
      createdByUserId: actorUserId,
    });
    const next = paid + amount >= row.amount ? await this.ensureNext(tx, row) : null;
    await this.auditEvent(tx, 'bill.paid', workspaceId, actorUserId, id, requestId, {
      date: input.date,
      settled: paid + amount >= row.amount,
    });
    return {
      bill: await this.get(workspaceId, id, tx),
      transactionId: transaction.id,
      nextBill: next ? await this.get(workspaceId, next, tx) : null,
    };
  }

  /** Settle without paying the rest; a repeating bill moves on to its next occurrence. */
  async close(workspaceId: string, actorUserId: string, id: string, requestId: string) {
    return this.database.db.transaction(async (tx) => {
      const { row, paid } = await this.lock(tx, workspaceId, id);
      if (row.closedAt) throw fail('archived', 'bill_closed', 'This bill is already closed.');
      if (paid >= row.amount) throw fail('archived', 'bill_paid', 'This bill is already paid.');
      const [closed] = await tx
        .update(bills)
        .set({ closedAt: new Date() })
        .where(and(eq(bills.workspaceId, workspaceId), eq(bills.id, id)))
        .returning();
      await this.ensureNext(tx, closed!);
      await this.auditEvent(tx, 'bill.closed', workspaceId, actorUserId, id, requestId, {});
      return this.get(workspaceId, id, tx);
    });
  }

  async payments(workspaceId: string, id: string): Promise<BillPaymentList> {
    const db = this.database.db;
    await this.get(workspaceId, id, db);
    const { rows } = await db.execute<{
      id: string;
      entry_id: string;
      entry_date: string;
      status: 'posted' | 'reversed';
      amount: string;
      account_id: string;
      created_at: Date | string;
    }>(sql`
      select bp.id, e.id as entry_id, e.entry_date::text as entry_date, e.status, bp.created_at,
             (select sum(l.amount)::text from journal_lines l
               where l.workspace_id = e.workspace_id and l.entry_id = e.id and l.amount > 0) as amount,
             (select l.ledger_account_id from journal_lines l
               where l.workspace_id = e.workspace_id and l.entry_id = e.id and l.amount < 0
               limit 1) as account_id
        from bill_payments bp
        join journal_entries e on e.workspace_id = bp.workspace_id and e.id = bp.entry_id
       where bp.workspace_id = ${workspaceId}::uuid and bp.bill_id = ${id}::uuid
       order by e.entry_date desc, bp.created_at desc`);
    return {
      payments: rows.map((r) => ({
        id: r.id,
        transactionId: r.entry_id,
        date: r.entry_date,
        amount: r.amount,
        accountId: r.account_id,
        status: r.status,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    };
  }

  /** The next occurrence of a repeating bill, created at most once. Returns its id if new. */
  private async ensureNext(tx: Database, row: BillRow): Promise<string | null> {
    if (row.frequency === 'one_time') return null;
    const dueDate = nextOccurrence(row.dueDate, {
      frequency: row.frequency,
      interval: 1,
      anchorDay: row.anchorDay,
    });
    const [created] = await tx
      .insert(bills)
      .values({
        workspaceId: row.workspaceId,
        name: row.name,
        amount: row.amount,
        currency: row.currency,
        dueDate,
        categoryId: row.categoryId,
        payeeId: row.payeeId,
        frequency: row.frequency,
        anchorDay: row.anchorDay,
        previousBillId: row.id,
        createdByUserId: row.createdByUserId,
      })
      .onConflictDoNothing({ target: bills.previousBillId })
      .returning({ id: bills.id });
    return created?.id ?? null;
  }

  /**
   * Bills with their paid amount (posted payments) and next occurrence. The subqueries name
   * `bills.` explicitly: drizzle renders this table's columns unqualified, which would bind to
   * the subquery's own tables.
   */
  private async load(db: Database, workspaceId: string, id?: string): Promise<Loaded[]> {
    const rows = await db
      .select({
        row: bills,
        paid: sql<string>`coalesce((
          select sum(l.amount)
            from bill_payments bp
            join journal_entries e on e.workspace_id = bp.workspace_id and e.id = bp.entry_id
            join journal_lines l on l.workspace_id = e.workspace_id and l.entry_id = e.id
           where bp.workspace_id = bills.workspace_id and bp.bill_id = bills.id
             and e.status = 'posted' and l.amount > 0), 0)::text`,
        nextBillId: sql<string | null>`(
          select n.id from bills n
           where n.workspace_id = bills.workspace_id and n.previous_bill_id = bills.id)`,
      })
      .from(bills)
      .where(and(eq(bills.workspaceId, workspaceId), ...(id ? [eq(bills.id, id)] : [])));
    return rows.map((r) => ({ row: r.row, paid: BigInt(r.paid), nextBillId: r.nextBillId }));
  }

  /** Lock the bill row (serializing payments and closing), then load its figures. */
  private async lock(tx: Database, workspaceId: string, id: string): Promise<Loaded> {
    const [locked] = await tx
      .select({ id: bills.id })
      .from(bills)
      .where(and(eq(bills.workspaceId, workspaceId), eq(bills.id, id)))
      .for('update');
    if (!locked) throw notFound();
    const [loaded] = await this.load(tx, workspaceId, id);
    return loaded!;
  }

  private assertDueDate(date: string) {
    const today = todayInDhaka();
    if (date < addDays(today, -RECURRING_DAYS_BACK)) {
      throw fail('invalid', 'date_too_early', 'Choose a date within the last year.', 'dueDate');
    }
    const latest = `${Number(today.slice(0, 4)) + RECURRING_YEARS_AHEAD}${today.slice(4)}`;
    if (date > latest) {
      throw fail('invalid', 'date_too_far', 'Choose a date within the next two years.', 'dueDate');
    }
  }

  private async assertCategory(db: Database, workspaceId: string, id: string) {
    const [row] = await db
      .select({ kind: categories.kind, archivedAt: categories.archivedAt })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, id)));
    if (!row) throw fail('not_found', 'category_not_found', 'Category not found.', 'categoryId');
    if (row.kind !== 'expense') {
      throw fail('invalid', 'category_kind_mismatch', 'Choose an expense category.', 'categoryId');
    }
    if (row.archivedAt) {
      throw fail('archived', 'category_archived', 'This category is archived.', 'categoryId');
    }
  }

  private async assertPayee(db: Database, workspaceId: string, id: string) {
    const [row] = await db
      .select({ archivedAt: payees.archivedAt })
      .from(payees)
      .where(and(eq(payees.workspaceId, workspaceId), eq(payees.id, id)));
    if (!row) throw fail('not_found', 'payee_not_found', 'Payee not found.', 'payeeId');
    if (row.archivedAt)
      throw fail('archived', 'payee_archived', 'This payee is archived.', 'payeeId');
  }

  /** Bills are paid from cash, bank, wallet or savings accounts, or a credit card. */
  private async assertPayable(db: Database, workspaceId: string, id: string) {
    const [row] = await db
      .select({ subtype: ledgerAccounts.subtype })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, id),
          inArray(ledgerAccounts.subtype, [...accountTypes]),
        ),
      );
    if (!row) throw fail('not_found', 'account_not_found', 'Account not found.', 'accountId');
    const type = row.subtype as AccountType;
    if (isLiabilityType(type) && type !== 'credit_card') {
      throw fail(
        'invalid',
        'account_not_payable',
        'Pay bills from a cash, bank, wallet or savings account, or a credit card.',
        'accountId',
      );
    }
  }

  private auditEvent(
    tx: Database,
    action: string,
    workspaceId: string,
    actorUserId: string,
    targetId: string,
    requestId: string,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record(
      { action, actorUserId, workspaceId, targetType: 'bill', targetId, metadata, requestId },
      tx,
    );
  }

  private toDto({ row, paid, nextBillId }: Loaded, today: string): Bill {
    const figures = billFigures({
      amount: row.amount,
      paid,
      dueDate: row.dueDate,
      closed: row.closedAt !== null,
      today,
    });
    return {
      id: row.id,
      name: row.name,
      amount: row.amount.toString(),
      dueDate: row.dueDate,
      categoryId: row.categoryId,
      payeeId: row.payeeId,
      frequency: row.frequency,
      paid: paid.toString(),
      outstanding: figures.outstanding.toString(),
      status: figures.status,
      dueSoon: figures.dueSoon,
      closedAt: row.closedAt?.toISOString() ?? null,
      previousBillId: row.previousBillId,
      nextBillId,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
