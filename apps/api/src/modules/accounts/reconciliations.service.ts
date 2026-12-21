import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  Account,
  ReconcileAccount,
  Reconciliation,
  ReconciliationComparison,
  ReconciliationList,
} from '@ajkerhisab/contracts';
import {
  accountReconciliations,
  and,
  desc,
  eq,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { todayInDhaka } from '../../common/dates.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { toNatural } from './account-math.js';
import { AccountsService } from './accounts.service.js';

type CheckpointRow = typeof accountReconciliations.$inferSelect;

/** Checkpoints shown per account, newest first. */
const LIST_LIMIT = 20;

/**
 * Account reconciliation (FR-ACC-006): compare a statement's closing balance with the recorded
 * balance on its date, and record a checkpoint when they match. Read-only towards the ledger:
 * a difference is fixed by finding the missing or wrong transactions, never by an automatic
 * adjustment. Balances are sums of journal lines dated on or before the statement date, so a
 * reversed transaction and its reversal cancel out.
 */
@Injectable()
export class ReconciliationsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly accounts: AccountsService,
    private readonly audit: AuditService,
  ) {}

  async compare(
    workspaceId: string,
    accountId: string,
    input: ReconcileAccount,
    db: Database = this.database.db,
  ): Promise<ReconciliationComparison> {
    if (input.statementDate > todayInDhaka()) {
      const message = 'The statement date can’t be in the future.';
      throw new BadRequestException({
        error: 'Bad Request',
        message,
        code: 'future_date',
        issues: [{ path: 'statementDate', message }],
      });
    }
    const account = await this.accounts.get(workspaceId, accountId, db);
    const recorded = await this.balanceAsOf(db, workspaceId, account, input.statementDate);
    const statement = BigInt(input.statementBalance);
    const [latest] = await this.checkpoints(db, workspaceId, accountId, 1);
    const last = latest ? await this.toDto(db, workspaceId, account, latest) : null;
    return {
      statementDate: input.statementDate,
      statementBalance: statement.toString(),
      recordedBalance: recorded.toString(),
      difference: (statement - recorded).toString(),
      matches: statement === recorded,
      last,
      entriesSinceLast:
        latest && latest.statementDate <= input.statementDate
          ? await this.postingsBetween(
              db,
              workspaceId,
              accountId,
              latest.statementDate,
              input.statementDate,
            )
          : null,
    };
  }

  /** Record a checkpoint, in the caller's transaction (with its idempotency record). */
  async record(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    accountId: string,
    input: ReconcileAccount,
    requestId: string,
  ): Promise<Reconciliation> {
    const account = await this.accounts.get(workspaceId, accountId, tx);
    if (account.archived) {
      throw new UnprocessableEntityException({
        error: 'Unprocessable Entity',
        message: 'This account is archived. Restore it to reconcile.',
        code: 'account_archived',
      });
    }
    const comparison = await this.compare(workspaceId, accountId, input, tx);
    if (!comparison.matches) {
      throw new ConflictException({
        error: 'Conflict',
        message:
          'The statement balance doesn’t match the recorded balance on that date. Find the missing or incorrect transactions first.',
        code: 'balance_mismatch',
      });
    }
    const [row] = await tx
      .insert(accountReconciliations)
      .values({
        workspaceId,
        accountId,
        statementDate: input.statementDate,
        statementBalance: BigInt(input.statementBalance),
        createdByUserId: actorUserId,
      })
      .returning();
    await this.audit.record(
      {
        action: 'account.reconciled',
        actorUserId,
        workspaceId,
        targetType: 'account',
        targetId: accountId,
        // The date, not the balance: amounts stay out of the audit trail.
        metadata: { statementDate: input.statementDate },
        requestId,
      },
      tx,
    );
    return { ...this.base(row!), stillMatches: true };
  }

  async list(workspaceId: string, accountId: string): Promise<ReconciliationList> {
    const db = this.database.db;
    const account = await this.accounts.get(workspaceId, accountId, db);
    const rows = await this.checkpoints(db, workspaceId, accountId, LIST_LIMIT);
    const balances = new Map<string, bigint>();
    const reconciliations: Reconciliation[] = [];
    for (const row of rows) {
      if (!balances.has(row.statementDate)) {
        balances.set(
          row.statementDate,
          await this.balanceAsOf(db, workspaceId, account, row.statementDate),
        );
      }
      reconciliations.push({
        ...this.base(row),
        stillMatches: balances.get(row.statementDate) === row.statementBalance,
      });
    }
    return { reconciliations };
  }

  private checkpoints(db: Database, workspaceId: string, accountId: string, limit: number) {
    return db
      .select()
      .from(accountReconciliations)
      .where(
        and(
          eq(accountReconciliations.workspaceId, workspaceId),
          eq(accountReconciliations.accountId, accountId),
        ),
      )
      .orderBy(
        desc(accountReconciliations.statementDate),
        desc(accountReconciliations.createdAt),
        desc(accountReconciliations.id),
      )
      .limit(limit);
  }

  private base(row: CheckpointRow) {
    return {
      id: row.id,
      statementDate: row.statementDate,
      statementBalance: row.statementBalance.toString(),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async toDto(
    db: Database,
    workspaceId: string,
    account: Account,
    row: CheckpointRow,
  ): Promise<Reconciliation> {
    const balance = await this.balanceAsOf(db, workspaceId, account, row.statementDate);
    return { ...this.base(row), stillMatches: balance === row.statementBalance };
  }

  /** The account's balance at the end of `date`, in its natural sign. */
  private async balanceAsOf(db: Database, workspaceId: string, account: Account, date: string) {
    const { rows } = await db.execute<{ total: string }>(sql`
      select coalesce(sum(l.amount), 0)::text as total
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
       where l.workspace_id = ${workspaceId} and l.ledger_account_id = ${account.id}
         and e.entry_date <= ${date}`);
    return toNatural(BigInt(rows[0]?.total ?? '0'), account.class);
  }

  /** Entries touching the account dated after `after`, up to and including `through`. */
  private async postingsBetween(
    db: Database,
    workspaceId: string,
    accountId: string,
    after: string,
    through: string,
  ) {
    const { rows } = await db.execute<{ n: string }>(sql`
      select count(distinct e.id)::text as n
        from journal_lines l
        join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
       where l.workspace_id = ${workspaceId} and l.ledger_account_id = ${accountId}
         and e.entry_date > ${after} and e.entry_date <= ${through}`);
    return Number(rows[0]?.n ?? 0);
  }
}
