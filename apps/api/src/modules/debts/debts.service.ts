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
  type AccountType,
  type CreateDebt,
  type Debt,
  type DebtDirection,
  type DebtList,
  type DebtMovementList,
  type RepayDebt,
  type RepayDebtResult,
  type UpdateDebt,
} from '@ajkerhisab/contracts';
import {
  and,
  categories,
  debtEntries,
  debts,
  eq,
  inArray,
  isNull,
  ledgerAccounts,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { todayInDhaka } from '../../common/dates.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { debtFigures } from './debt-math.js';

type DebtRow = typeof debts.$inferSelect;

interface Loaded {
  row: DebtRow;
  /** Ledger (debit-positive) balance of the debt's account. */
  balance: bigint;
  repaid: bigint;
  interest: bigint;
  existing: boolean;
}

const notFound = () =>
  new NotFoundException({ message: 'Debt not found.', code: 'debt_not_found' });

const fail = (
  status: 'not_found' | 'unprocessable' | 'invalid' | 'conflict',
  code: string,
  message: string,
  path?: string,
) => {
  const body = { message, code, ...(path ? { issues: [{ path, message }] } : {}) };
  if (status === 'not_found') return new NotFoundException(body);
  if (status === 'conflict') return new ConflictException(body);
  if (status === 'unprocessable')
    return new UnprocessableEntityException({ error: 'Unprocessable Entity', ...body });
  return new BadRequestException({ error: 'Bad Request', ...body });
};

/** Default interest categories (seeded `defaultKey`s): paid on borrowing, received on lending. */
const DEFAULT_INTEREST: Record<DebtDirection, { key: string; kind: 'expense' | 'income' }> = {
  borrowed: { key: 'interest', kind: 'expense' },
  lent: { key: 'other_income', kind: 'income' },
};

/**
 * Money borrowed and lent (FR-DEBT-001..005). Each debt owns a loan payable (borrowed) or loan
 * receivable (lent) ledger account, hidden from the accounts list but counted in net worth.
 * Recording posts a `debt_open` entry against a cash or bank account (money moved now) or
 * Opening Balance Equity (already owed); repayments post `debt_repayment` entries where
 * principal moves between the account and the debt and interest is a separate expense or
 * income line. Principal is never income or expense. Outstanding is the debt account's ledger
 * balance; the debt row is locked for every financial change, so repayments can't exceed it.
 * Mistakes are corrected by reversing a repayment, or cancelling a debt with none (its opening
 * is reversed). Audit events carry dates and flags, never amounts or names.
 */
@Injectable()
export class DebtsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async list(
    workspaceId: string,
    direction: DebtDirection | undefined,
    includeClosed: boolean,
  ): Promise<DebtList> {
    const today = todayInDhaka();
    const all = (await this.load(this.database.db, workspaceId)).map((d) => this.toDto(d, today));
    const open = all.filter((d) => d.status === 'open' || d.status === 'overdue');
    const sum = (list: Debt[]) => list.reduce((s, d) => s + BigInt(d.outstanding), 0n).toString();
    const borrowed = open.filter((d) => d.direction === 'borrowed');
    const lent = open.filter((d) => d.direction === 'lent');
    const shown = (includeClosed ? all : open)
      .filter((d) => !direction || d.direction === direction)
      .sort((a, b) => {
        const closedA = a.status === 'settled' || a.status === 'cancelled';
        const closedB = b.status === 'settled' || b.status === 'cancelled';
        if (closedA !== closedB) return closedA ? 1 : -1;
        if (closedA) return b.startDate.localeCompare(a.startDate);
        // Open: by due date, debts without one last.
        return (
          (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') ||
          a.name.localeCompare(b.name)
        );
      });
    return {
      debts: shown,
      summary: {
        borrowed: sum(borrowed),
        borrowedCount: borrowed.length,
        lent: sum(lent),
        lentCount: lent.length,
        overdueCount: open.filter((d) => d.status === 'overdue').length,
      },
    };
  }

  async get(workspaceId: string, id: string, db: Database = this.database.db): Promise<Debt> {
    const [loaded] = await this.load(db, workspaceId, id);
    if (!loaded) throw notFound();
    return this.toDto(loaded, todayInDhaka());
  }

  /** Record a debt and its opening entry, in the caller's transaction (with its idempotency record). */
  async create(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    input: CreateDebt,
    requestId: string,
  ): Promise<Debt> {
    this.assertNotFuture(input.startDate, 'startDate');
    const amount = BigInt(input.amount);
    const counterpart =
      input.opening === 'moved'
        ? await this.assertCashAccount(tx, workspaceId, input.accountId!)
        : await this.ledger.openingEquityAccount(tx, workspaceId, 'BDT');
    const [account] = await tx
      .insert(ledgerAccounts)
      .values({
        workspaceId,
        class: input.direction === 'borrowed' ? 'liability' : 'asset',
        subtype: input.direction === 'borrowed' ? 'loan_payable' : 'loan_receivable',
        name: input.name,
        currency: 'BDT',
      })
      .returning({ id: ledgerAccounts.id });
    const debtAccount = account!.id;
    // Borrowed: money in (or equity) is debited, the loan payable credited. Lent: the reverse.
    const lines =
      input.direction === 'borrowed'
        ? [
            { accountId: counterpart, amount },
            { accountId: debtAccount, amount: -amount },
          ]
        : [
            { accountId: debtAccount, amount },
            { accountId: counterpart, amount: -amount },
          ];
    const posted = await this.ledger.post(tx, {
      workspaceId,
      actorUserId,
      entryDate: input.startDate,
      kind: 'debt_open',
      currency: 'BDT',
      lines,
      description: input.name,
      note: input.note || null,
    });
    const [row] = await tx
      .insert(debts)
      .values({
        workspaceId,
        direction: input.direction,
        name: input.name,
        counterparty: input.counterparty,
        ledgerAccountId: debtAccount,
        principal: amount,
        startDate: input.startDate,
        dueDate: input.dueDate ?? null,
        createdByUserId: actorUserId,
      })
      .returning();
    await tx.insert(debtEntries).values({ workspaceId, debtId: row!.id, entryId: posted.entry.id });
    await this.auditEvent(tx, 'debt.created', workspaceId, actorUserId, row!.id, requestId, {
      direction: input.direction,
      opening: input.opening,
      date: input.startDate,
    });
    return this.get(workspaceId, row!.id, tx);
  }

  /** Name, counterparty and due date. */
  async update(
    workspaceId: string,
    actorUserId: string,
    id: string,
    input: UpdateDebt,
    requestId: string,
  ): Promise<Debt> {
    return this.database.db.transaction(async (tx) => {
      const { row } = await this.lock(tx, workspaceId, id);
      if (row.cancelledAt) throw fail('unprocessable', 'debt_cancelled', 'This debt is cancelled.');
      if (input.dueDate && input.dueDate < row.startDate) {
        throw fail(
          'invalid',
          'due_before_start',
          'The due date can’t be before the start date.',
          'dueDate',
        );
      }
      await tx
        .update(debts)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.counterparty !== undefined ? { counterparty: input.counterparty } : {}),
          ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        })
        .where(and(eq(debts.workspaceId, workspaceId), eq(debts.id, id)));
      if (input.name !== undefined) {
        await tx
          .update(ledgerAccounts)
          .set({ name: input.name })
          .where(
            and(
              eq(ledgerAccounts.workspaceId, workspaceId),
              eq(ledgerAccounts.id, row.ledgerAccountId),
            ),
          );
      }
      await this.auditEvent(tx, 'debt.updated', workspaceId, actorUserId, id, requestId, {
        changed: Object.keys(input),
      });
      return this.get(workspaceId, id, tx);
    });
  }

  /** A repayment (borrowed) or collection (lent), with optional interest, in the caller's transaction. */
  async repay(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    id: string,
    input: RepayDebt,
    requestId: string,
  ): Promise<RepayDebtResult> {
    const loaded = await this.lock(tx, workspaceId, id);
    const { row } = loaded;
    if (row.cancelledAt) throw fail('unprocessable', 'debt_cancelled', 'This debt is cancelled.');
    const principal = BigInt(input.principal ?? '0');
    const interest = BigInt(input.interest ?? '0');
    const outstanding = this.outstandingOf(loaded);
    if (principal > outstanding) {
      throw fail(
        'unprocessable',
        'exceeds_outstanding',
        outstanding > 0n
          ? 'The principal can’t be more than what is outstanding.'
          : 'Nothing is outstanding on this debt.',
        'principal',
      );
    }
    this.assertNotFuture(input.date, 'date');
    if (input.date < row.startDate) {
      throw fail(
        'invalid',
        'before_start',
        'A repayment can’t be dated before the debt started.',
        'date',
      );
    }
    const cash = await this.assertCashAccount(tx, workspaceId, input.accountId);
    const interestAccount =
      interest > 0n
        ? await this.interestAccount(tx, workspaceId, row.direction, input.interestCategoryId)
        : null;
    const total = principal + interest;
    const lines =
      row.direction === 'borrowed'
        ? [
            ...(principal > 0n ? [{ accountId: row.ledgerAccountId, amount: principal }] : []),
            ...(interestAccount ? [{ accountId: interestAccount, amount: interest }] : []),
            { accountId: cash, amount: -total },
          ]
        : [
            { accountId: cash, amount: total },
            ...(principal > 0n ? [{ accountId: row.ledgerAccountId, amount: -principal }] : []),
            ...(interestAccount ? [{ accountId: interestAccount, amount: -interest }] : []),
          ];
    const posted = await this.ledger.post(tx, {
      workspaceId,
      actorUserId,
      entryDate: input.date,
      kind: 'debt_repayment',
      currency: 'BDT',
      lines,
      description: row.name,
      note: input.note || null,
    });
    await tx.insert(debtEntries).values({ workspaceId, debtId: id, entryId: posted.entry.id });
    await this.auditEvent(tx, 'debt.repaid', workspaceId, actorUserId, id, requestId, {
      date: input.date,
      settled: outstanding - principal === 0n,
      withInterest: interest > 0n,
    });
    return { debt: await this.get(workspaceId, id, tx), entryId: posted.entry.id };
  }

  /** Reverse a repayment: its principal is owed (or to collect) again, its interest undone. */
  async reverseRepayment(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    id: string,
    entryId: string,
    requestId: string,
  ): Promise<Debt> {
    await this.lock(tx, workspaceId, id);
    const { rows } = await tx.execute<{ kind: string; status: string }>(sql`
      select e.kind, e.status
        from debt_entries de
        join journal_entries e on e.workspace_id = de.workspace_id and e.id = de.entry_id
       where de.workspace_id = ${workspaceId}::uuid and de.debt_id = ${id}::uuid
         and de.entry_id = ${entryId}::uuid`);
    const entry = rows[0];
    if (!entry) {
      throw fail('not_found', 'repayment_not_found', 'Repayment not found.');
    }
    if (entry.kind !== 'debt_repayment') {
      throw fail(
        'conflict',
        'opening_not_reversible',
        'The opening entry can’t be reversed on its own. Cancel the debt instead.',
      );
    }
    await this.ledger.reverse(tx, { workspaceId, entryId, actorUserId });
    await this.auditEvent(
      tx,
      'debt.repayment_reversed',
      workspaceId,
      actorUserId,
      id,
      requestId,
      {},
    );
    return this.get(workspaceId, id, tx);
  }

  /** A debt recorded by mistake: reverse its opening entry. Only without posted repayments. */
  async cancel(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    id: string,
    requestId: string,
  ): Promise<Debt> {
    const { row } = await this.lock(tx, workspaceId, id);
    if (row.cancelledAt) {
      throw fail('unprocessable', 'debt_cancelled', 'This debt is already cancelled.');
    }
    const { rows } = await tx.execute<{ id: string; kind: string; status: string }>(sql`
      select e.id, e.kind, e.status
        from debt_entries de
        join journal_entries e on e.workspace_id = de.workspace_id and e.id = de.entry_id
       where de.workspace_id = ${workspaceId}::uuid and de.debt_id = ${id}::uuid`);
    if (rows.some((e) => e.kind === 'debt_repayment' && e.status === 'posted')) {
      throw fail(
        'conflict',
        'debt_has_repayments',
        'This debt has repayments. Reverse them before cancelling it.',
      );
    }
    const opening = rows.find((e) => e.kind === 'debt_open');
    if (opening?.status === 'posted') {
      await this.ledger.reverse(tx, { workspaceId, entryId: opening.id, actorUserId });
    }
    const now = new Date();
    await tx
      .update(debts)
      .set({ cancelledAt: now })
      .where(and(eq(debts.workspaceId, workspaceId), eq(debts.id, id)));
    // Nothing can post to a cancelled debt's account any more.
    await tx
      .update(ledgerAccounts)
      .set({ archivedAt: now })
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, row.ledgerAccountId),
        ),
      );
    await this.auditEvent(tx, 'debt.cancelled', workspaceId, actorUserId, id, requestId, {});
    return this.get(workspaceId, id, tx);
  }

  /** Opening and repayments, newest first, read from their journal lines. */
  async movements(workspaceId: string, id: string): Promise<DebtMovementList> {
    const db = this.database.db;
    const [loaded] = await this.load(db, workspaceId, id);
    if (!loaded) throw notFound();
    const debtAccount = loaded.row.ledgerAccountId;
    const { rows } = await db.execute<{
      entry_id: string;
      kind: 'debt_open' | 'debt_repayment';
      entry_date: string;
      status: 'posted' | 'reversed';
      note: string | null;
      created_at: Date | string;
      principal: string;
      interest: string;
      account_id: string | null;
      interest_category_id: string | null;
    }>(sql`
      select e.id as entry_id, e.kind, e.entry_date::text as entry_date, e.status, e.note,
             e.created_at,
             coalesce((select abs(sum(l.amount)) from journal_lines l
                        where l.workspace_id = e.workspace_id and l.entry_id = e.id
                          and l.ledger_account_id = ${debtAccount}::uuid), 0)::text as principal,
             coalesce((select sum(abs(l.amount)) from journal_lines l
                        join ledger_accounts a on a.workspace_id = l.workspace_id
                         and a.id = l.ledger_account_id
                        where l.workspace_id = e.workspace_id and l.entry_id = e.id
                          and a.class in ('income', 'expense')), 0)::text as interest,
             (select l.ledger_account_id from journal_lines l
                join ledger_accounts a on a.workspace_id = l.workspace_id
                 and a.id = l.ledger_account_id
               where l.workspace_id = e.workspace_id and l.entry_id = e.id
                 and a.class in ('asset', 'liability')
                 and l.ledger_account_id <> ${debtAccount}::uuid
               limit 1) as account_id,
             (select c.id from journal_lines l
                join categories c on c.workspace_id = l.workspace_id
                 and c.ledger_account_id = l.ledger_account_id
               where l.workspace_id = e.workspace_id and l.entry_id = e.id
               limit 1) as interest_category_id
        from debt_entries de
        join journal_entries e on e.workspace_id = de.workspace_id and e.id = de.entry_id
       where de.workspace_id = ${workspaceId}::uuid and de.debt_id = ${id}::uuid
       order by e.entry_date desc, e.created_at desc`);
    return {
      movements: rows.map((r) => ({
        id: r.entry_id,
        kind: r.kind === 'debt_open' ? 'opening' : 'repayment',
        date: r.entry_date,
        principal: r.principal,
        interest: r.interest,
        accountId: r.account_id,
        interestCategoryId: r.interest_category_id,
        note: r.note,
        status: r.status,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    };
  }

  /** Debts with their account balance, posted repayments and how they opened. */
  private async load(db: Database, workspaceId: string, id?: string): Promise<Loaded[]> {
    const rows = await db
      .select({
        row: debts,
        balance: sql<string>`coalesce((
          select sum(l.amount) from journal_lines l
           where l.workspace_id = debts.workspace_id
             and l.ledger_account_id = debts.ledger_account_id), 0)::text`,
        repaid: sql<string>`coalesce((
          select abs(sum(l.amount))
            from debt_entries de
            join journal_entries e on e.workspace_id = de.workspace_id and e.id = de.entry_id
            join journal_lines l on l.workspace_id = e.workspace_id and l.entry_id = e.id
           where de.workspace_id = debts.workspace_id and de.debt_id = debts.id
             and e.kind = 'debt_repayment' and e.status = 'posted'
             and l.ledger_account_id = debts.ledger_account_id), 0)::text`,
        interest: sql<string>`coalesce((
          select sum(abs(l.amount))
            from debt_entries de
            join journal_entries e on e.workspace_id = de.workspace_id and e.id = de.entry_id
            join journal_lines l on l.workspace_id = e.workspace_id and l.entry_id = e.id
            join ledger_accounts a on a.workspace_id = l.workspace_id
             and a.id = l.ledger_account_id
           where de.workspace_id = debts.workspace_id and de.debt_id = debts.id
             and e.kind = 'debt_repayment' and e.status = 'posted'
             and a.class in ('income', 'expense')), 0)::text`,
        existing: sql<boolean>`exists (
          select 1
            from debt_entries de
            join journal_entries e on e.workspace_id = de.workspace_id and e.id = de.entry_id
            join journal_lines l on l.workspace_id = e.workspace_id and l.entry_id = e.id
            join ledger_accounts a on a.workspace_id = l.workspace_id
             and a.id = l.ledger_account_id
           where de.workspace_id = debts.workspace_id and de.debt_id = debts.id
             and e.kind = 'debt_open' and a.subtype = 'opening_equity')`,
      })
      .from(debts)
      .where(and(eq(debts.workspaceId, workspaceId), ...(id ? [eq(debts.id, id)] : [])));
    return rows.map((r) => ({
      row: r.row,
      balance: BigInt(r.balance),
      repaid: BigInt(r.repaid),
      interest: BigInt(r.interest),
      existing: Boolean(r.existing),
    }));
  }

  /** Lock the debt row (serializing its financial changes), then load its figures. */
  private async lock(tx: Database, workspaceId: string, id: string): Promise<Loaded> {
    const [locked] = await tx
      .select({ id: debts.id })
      .from(debts)
      .where(and(eq(debts.workspaceId, workspaceId), eq(debts.id, id)))
      .for('update');
    if (!locked) throw notFound();
    const [loaded] = await this.load(tx, workspaceId, id);
    return loaded!;
  }

  private outstandingOf({ row, balance }: Pick<Loaded, 'row' | 'balance'>): bigint {
    return row.direction === 'borrowed' ? -balance : balance;
  }

  private assertNotFuture(date: string, path: string) {
    if (date > todayInDhaka()) {
      throw fail('invalid', 'future_date', 'The date can’t be in the future.', path);
    }
  }

  /** A cash, bank, wallet, savings or other asset account of the workspace (not archived). */
  private async assertCashAccount(db: Database, workspaceId: string, id: string): Promise<string> {
    const [row] = await db
      .select({ subtype: ledgerAccounts.subtype, archivedAt: ledgerAccounts.archivedAt })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, id),
          inArray(ledgerAccounts.subtype, [...accountTypes]),
        ),
      );
    if (!row) throw fail('not_found', 'account_not_found', 'Account not found.', 'accountId');
    if (isLiabilityType(row.subtype as AccountType)) {
      throw fail(
        'invalid',
        'account_not_allowed',
        'Choose a cash, bank, wallet or savings account.',
        'accountId',
      );
    }
    if (row.archivedAt) {
      throw fail('unprocessable', 'account_archived', 'This account is archived.', 'accountId');
    }
    return id;
  }

  /** The interest line's ledger account: the chosen category, or the default one. */
  private async interestAccount(
    db: Database,
    workspaceId: string,
    direction: DebtDirection,
    categoryId: string | undefined,
  ): Promise<string> {
    const { key, kind } = DEFAULT_INTEREST[direction];
    const [row] = await db
      .select({
        kind: categories.kind,
        archivedAt: categories.archivedAt,
        ledgerAccountId: categories.ledgerAccountId,
      })
      .from(categories)
      .where(
        and(
          eq(categories.workspaceId, workspaceId),
          categoryId ? eq(categories.id, categoryId) : eq(categories.defaultKey, key),
          ...(categoryId ? [] : [isNull(categories.archivedAt)]),
        ),
      );
    if (!row) {
      throw categoryId
        ? fail('not_found', 'category_not_found', 'Category not found.', 'interestCategoryId')
        : fail(
            'invalid',
            'interest_category_required',
            'Choose a category for the interest.',
            'interestCategoryId',
          );
    }
    if (row.kind !== kind) {
      throw fail(
        'invalid',
        'category_kind_mismatch',
        `Choose an ${kind} category for the interest.`,
        'interestCategoryId',
      );
    }
    if (row.archivedAt) {
      throw fail(
        'unprocessable',
        'category_archived',
        'This category is archived.',
        'interestCategoryId',
      );
    }
    return row.ledgerAccountId;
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
      { action, actorUserId, workspaceId, targetType: 'debt', targetId, metadata, requestId },
      tx,
    );
  }

  private toDto(loaded: Loaded, today: string): Debt {
    const { row, repaid, interest, existing } = loaded;
    const outstanding = this.outstandingOf(loaded);
    return {
      id: row.id,
      direction: row.direction,
      name: row.name,
      counterparty: row.counterparty,
      principal: row.principal.toString(),
      outstanding: outstanding.toString(),
      repaid: repaid.toString(),
      interest: interest.toString(),
      startDate: row.startDate,
      dueDate: row.dueDate,
      status: debtFigures({
        outstanding,
        dueDate: row.dueDate,
        cancelled: row.cancelledAt !== null,
        today,
      }),
      opening: existing ? 'existing' : 'moved',
      createdAt: row.createdAt.toISOString(),
    };
  }
}
