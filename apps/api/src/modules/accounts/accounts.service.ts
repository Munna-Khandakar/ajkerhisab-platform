import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  accountTypes,
  type Account,
  type AccountEntry,
  type AccountEntryPage,
  type AccountList,
  type AccountType,
  type JournalEntryKind,
  type UpdateAccount,
} from '@ajkerhisab/contracts';
import {
  and,
  asc,
  eq,
  inArray,
  ledgerAccounts,
  sql,
  users,
  type Database,
  type DatabaseHandle,
  type LedgerAccountRow,
} from '@ajkerhisab/db';
import type { Locale } from '@ajkerhisab/i18n';
import { todayInDhaka } from '../../common/dates.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { classOf, isAccountType, openingLines, summarize, toNatural } from './account-math.js';
import { GroupsService } from './groups.service.js';

export interface NewAccount {
  name: string;
  type: AccountType;
  openingBalance: bigint;
  openingDate?: string;
  /** undefined = default group for the type; null = no group. */
  groupId?: string | null;
  institutionLabel?: string;
}

const notFound = () =>
  new NotFoundException({ message: 'Account not found.', code: 'account_not_found' });

/** Cursor = base64url("<YYYY-MM-DD>|<created_at as PostgreSQL text>|<line uuid>"). */
function decodeCursor(cursor: string | undefined) {
  if (!cursor) return null;
  const [date, createdAt, lineId] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (
    !date ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !createdAt ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/.test(createdAt) ||
    Number.isNaN(Date.parse(createdAt.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))) ||
    !lineId ||
    !/^[0-9a-f-]{36}$/.test(lineId)
  ) {
    throw new BadRequestException({ message: 'Invalid cursor.', code: 'invalid_cursor' });
  }
  return { date, createdAt, lineId };
}

const encodeCursor = (date: string, createdAt: string, lineId: string) =>
  Buffer.from(`${date}|${createdAt}|${lineId}`, 'utf8').toString('base64url');

/**
 * Accounts the user tracks (cash, bank, mobile wallets, cards). Balances always come from the
 * journal — there is no stored balance column to drift out of sync.
 */
@Injectable()
export class AccountsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly ledger: LedgerService,
    private readonly groups: GroupsService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, includeArchived: boolean): Promise<AccountList> {
    const rows = await this.database.db
      .select()
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          inArray(ledgerAccounts.class, ['asset', 'liability']),
        ),
      )
      // Accounts created together (onboarding) share a timestamp: then type order, then name.
      .orderBy(
        asc(ledgerAccounts.createdAt),
        asc(ledgerAccounts.subtype),
        asc(ledgerAccounts.name),
        asc(ledgerAccounts.id),
      );
    const balances = await this.ledger.balances(
      workspaceId,
      rows.map((r) => r.id),
    );
    const balanceOf = (id: string) => balances.get(id) ?? 0n;
    return {
      accounts: rows
        .filter((r) => isAccountType(r.subtype) && (includeArchived || !r.archivedAt))
        .map((r) => this.toDto(r, balanceOf(r.id))),
      summary: summarize(
        rows.map((r) => ({
          subtype: r.subtype,
          cls: r.class === 'liability' ? 'liability' : 'asset',
          ledgerBalance: balanceOf(r.id),
        })),
      ),
    };
  }

  async get(workspaceId: string, accountId: string, db: Database = this.database.db) {
    const row = await this.findVisible(db, workspaceId, accountId);
    const balances = await this.ledger.balances(workspaceId, [row.id], db);
    return this.toDto(row, balances.get(row.id) ?? 0n);
  }

  /**
   * Create an account and post its opening balance against Opening Balance Equity, in the
   * caller's transaction (which also holds the idempotency record).
   */
  async create(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    input: NewAccount,
    requestId: string,
    locale?: Locale,
  ): Promise<Account> {
    const today = todayInDhaka();
    const openingDate = input.openingDate ?? today;
    if (openingDate > today) {
      const message = 'The opening balance date can’t be in the future.';
      throw new BadRequestException({
        error: 'Bad Request',
        message,
        code: 'future_date',
        issues: [{ path: 'openingDate', message }],
      });
    }

    await this.groups.ensureDefaults(
      tx,
      workspaceId,
      locale ?? (await this.localeOf(tx, actorUserId)),
    );
    let groupId: string | null;
    if (input.groupId === undefined) {
      groupId = await this.groups.defaultFor(tx, workspaceId, input.type);
    } else {
      groupId = input.groupId;
      if (groupId) await this.groups.assertInWorkspace(tx, workspaceId, groupId);
    }

    const [row] = await tx
      .insert(ledgerAccounts)
      .values({
        workspaceId,
        class: classOf(input.type),
        subtype: input.type,
        name: input.name,
        currency: 'BDT',
        groupId,
        institutionLabel: input.institutionLabel || null,
      })
      .returning();
    if (!row) throw new Error('Account insert returned no row');

    if (input.openingBalance > 0n) {
      const equity = await this.ledger.openingEquityAccount(tx, workspaceId, 'BDT');
      await this.ledger.post(tx, {
        workspaceId,
        actorUserId,
        entryDate: openingDate,
        kind: 'opening_balance',
        currency: 'BDT',
        lines: openingLines(row.id, equity, input.type, input.openingBalance),
      });
    }

    await this.audit.record(
      {
        action: 'account.created',
        actorUserId,
        workspaceId,
        targetType: 'account',
        targetId: row.id,
        // The type, not the amount: amounts are financial data and stay out of the audit trail.
        metadata: { type: input.type, openingBalance: input.openingBalance > 0n },
        requestId,
      },
      tx,
    );
    // A new account's only posting is its opening balance (ledger sign: liabilities credited).
    return this.toDto(row, toNatural(input.openingBalance, classOf(input.type)));
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    accountId: string,
    input: UpdateAccount,
    requestId: string,
  ): Promise<Account> {
    return this.database.db.transaction(async (tx) => {
      const current = await this.findVisible(tx, workspaceId, accountId, true);
      if (input.groupId) await this.groups.assertInWorkspace(tx, workspaceId, input.groupId);
      const archiving =
        input.archived === undefined ? undefined : input.archived !== Boolean(current.archivedAt);
      await tx
        .update(ledgerAccounts)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.groupId !== undefined ? { groupId: input.groupId } : {}),
          ...(input.institutionLabel !== undefined
            ? { institutionLabel: input.institutionLabel || null }
            : {}),
          ...(archiving ? { archivedAt: input.archived ? new Date() : null } : {}),
        })
        .where(and(eq(ledgerAccounts.workspaceId, workspaceId), eq(ledgerAccounts.id, accountId)));
      const fields = Object.keys(input).filter((k) => k !== 'archived');
      if (fields.length) {
        await this.audit.record(
          {
            action: 'account.updated',
            actorUserId,
            workspaceId,
            targetType: 'account',
            targetId: accountId,
            metadata: { fields },
            requestId,
          },
          tx,
        );
      }
      if (archiving) {
        await this.audit.record(
          {
            action: input.archived ? 'account.archived' : 'account.restored',
            actorUserId,
            workspaceId,
            targetType: 'account',
            targetId: accountId,
            requestId,
          },
          tx,
        );
      }
      return this.get(workspaceId, accountId, tx);
    });
  }

  /**
   * Postings to one account, newest first, with the balance after each (FR-ACC-004).
   * Reversed entries and their reversals are left out: together they net to zero, so the
   * running balance is unchanged; corrections appear once, marked `edited`.
   */
  async entries(
    workspaceId: string,
    accountId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<AccountEntryPage> {
    const account = await this.findVisible(this.database.db, workspaceId, accountId);
    const cls = classOf(account.subtype as AccountType);
    const after = decodeCursor(cursor);
    const result = await this.database.db.execute<{
      entry_id: string;
      date: string;
      created_at: string;
      kind: JournalEntryKind;
      description: string | null;
      edited: boolean;
      line_id: string;
      amount: string;
      running: string;
    }>(sql`
      with history as (
        select e.id as entry_id, e.entry_date, e.created_at, e.kind, e.description,
               e.replaces_entry_id is not null as edited, l.id as line_id, l.amount,
               sum(l.amount) over (order by e.entry_date, e.created_at, l.id) as running
          from journal_lines l
          join journal_entries e on e.workspace_id = l.workspace_id and e.id = l.entry_id
         where l.workspace_id = ${workspaceId}
           and l.ledger_account_id = ${accountId}
           and e.status = 'posted'
           and e.kind <> 'reversal'
      )
      select entry_id, entry_date::text as date, created_at::text as created_at, kind,
             description, edited, line_id, amount::text as amount, running::text as running
        from history
       ${
         after
           ? sql`where (entry_date, created_at, line_id) < (${after.date}::date, ${after.createdAt}::timestamptz, ${after.lineId}::uuid)`
           : sql``
       }
       order by entry_date desc, created_at desc, line_id desc
       limit ${limit + 1}`);
    const rows = result.rows.slice(0, limit);
    const last = rows.at(-1);
    return {
      entries: rows.map((r): AccountEntry => ({
        entryId: r.entry_id,
        date: r.date,
        kind: r.kind,
        description: r.description,
        amount: toNatural(BigInt(r.amount), cls).toString(),
        balanceAfter: toNatural(BigInt(r.running), cls).toString(),
        edited: r.edited,
      })),
      nextCursor:
        result.rows.length > limit && last
          ? encodeCursor(last.date, last.created_at, last.line_id)
          : null,
    };
  }

  private async findVisible(
    db: Database,
    workspaceId: string,
    accountId: string,
    lock = false,
  ): Promise<LedgerAccountRow> {
    const query = db
      .select()
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, accountId),
          inArray(ledgerAccounts.subtype, [...accountTypes]),
        ),
      );
    const [row] = lock ? await query.for('update') : await query;
    if (!row) throw notFound();
    return row;
  }

  private async localeOf(tx: Database, userId: string): Promise<Locale> {
    const [row] = await tx.select({ locale: users.locale }).from(users).where(eq(users.id, userId));
    return row?.locale ?? 'bn';
  }

  private toDto(row: LedgerAccountRow, ledgerBalance: bigint): Account {
    const type = row.subtype as AccountType;
    const cls = classOf(type);
    return {
      id: row.id,
      name: row.name,
      type,
      class: cls,
      currency: 'BDT',
      groupId: row.groupId,
      institutionLabel: row.institutionLabel,
      archived: Boolean(row.archivedAt),
      balance: toNatural(ledgerBalance, cls).toString(),
      createdAt: row.createdAt.toISOString(),
    };
  }
}
