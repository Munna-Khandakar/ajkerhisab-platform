import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  eq,
  inArray,
  journalEntries,
  journalLines,
  ledgerAccounts,
  sql,
  type Database,
  type DatabaseHandle,
  type JournalEntryKind,
  type JournalEntryRow,
  type JournalEntrySource,
} from '@ajkerhisab/db';
import { DATABASE } from '../database/database.module.js';
import { assertBalanced, LedgerRuleError, mirrorLines, type LineInput } from './ledger.rules.js';

export interface PostEntryInput {
  workspaceId: string;
  actorUserId: string | null;
  /** YYYY-MM-DD in the workspace time zone. */
  entryDate: string;
  kind: Exclude<JournalEntryKind, 'reversal'>;
  currency: string;
  lines: readonly LineInput[];
  description?: string | null;
  note?: string | null;
  payeeId?: string | null;
  source?: JournalEntrySource;
  refundOfEntryId?: string | null;
  replacesEntryId?: string | null;
  /**
   * Archived accounts this entry may still post to. Only for corrections that keep an account
   * the original already used; new entries never post to archived accounts.
   */
  allowArchivedAccountIds?: readonly string[];
}

export interface ReverseInput {
  workspaceId: string;
  entryId: string;
  actorUserId: string | null;
  /** Defaults to the original's date, so period totals net to zero. */
  entryDate?: string;
  source?: JournalEntrySource;
}

export interface PostedEntry {
  entry: JournalEntryRow;
  lines: LineInput[];
}

/**
 * The only writer of journal entries. Every method takes the caller's transaction (`tx`) so a
 * financial write, its audit event and its idempotency record commit or fail together.
 *
 * Rules: entries balance, use one currency, touch only the workspace's own accounts, and never
 * post to archived accounts (except reversals). Posted history is never edited: corrections
 * reverse the original and post a linked replacement. The database enforces the same
 * guarantees (migration 0004) as a last line of defence.
 */
@Injectable()
export class LedgerService {
  constructor(@Inject(DATABASE) private readonly database: DatabaseHandle) {}

  async post(tx: Database, input: PostEntryInput): Promise<PostedEntry> {
    assertBalanced(input.lines);
    await this.checkAccounts(
      tx,
      input.workspaceId,
      input.currency,
      input.lines,
      input.allowArchivedAccountIds ?? [],
    );
    return this.insert(tx, {
      workspaceId: input.workspaceId,
      entryDate: input.entryDate,
      kind: input.kind,
      currency: input.currency,
      description: input.description ?? null,
      note: input.note ?? null,
      payeeId: input.payeeId ?? null,
      source: input.source ?? 'manual',
      refundOfEntryId: input.refundOfEntryId ?? null,
      replacesEntryId: input.replacesEntryId ?? null,
      createdByUserId: input.actorUserId,
      lines: input.lines,
    });
  }

  /** Cancel a posted entry with a mirror entry and mark the original `reversed`. */
  async reverse(tx: Database, input: ReverseInput): Promise<PostedEntry> {
    const original = await this.lockEntry(tx, input.workspaceId, input.entryId);
    if (original.kind === 'reversal') throw new LedgerRuleError('cannot_reverse_reversal');
    if (original.status !== 'posted') throw new LedgerRuleError('already_reversed');

    const lines = await this.linesOf(tx, original.id);
    const reversal = await this.insert(tx, {
      workspaceId: input.workspaceId,
      entryDate: input.entryDate ?? original.entryDate,
      kind: 'reversal',
      currency: original.currency,
      description: original.description,
      note: null,
      source: input.source ?? 'manual',
      reversesEntryId: original.id,
      createdByUserId: input.actorUserId,
      lines: mirrorLines(lines),
    });
    await tx
      .update(journalEntries)
      .set({ status: 'reversed' })
      .where(
        and(eq(journalEntries.workspaceId, input.workspaceId), eq(journalEntries.id, original.id)),
      );
    return reversal;
  }

  /**
   * "Edit" of a posted transaction: reverse the original and post the replacement, linked by
   * `replacesEntryId`, in the caller's transaction.
   */
  async correct(
    tx: Database,
    entryId: string,
    replacement: Omit<PostEntryInput, 'replacesEntryId'>,
  ): Promise<{ reversal: PostedEntry; replacement: PostedEntry }> {
    // Validate the replacement before touching the original, so a bad edit changes nothing.
    assertBalanced(replacement.lines);
    const original = await this.lockEntry(tx, replacement.workspaceId, entryId);
    const reversal = await this.reverse(tx, {
      workspaceId: replacement.workspaceId,
      entryId,
      actorUserId: replacement.actorUserId,
      entryDate: original.entryDate,
      source: replacement.source,
    });
    const posted = await this.post(tx, { ...replacement, replacesEntryId: entryId });
    return { reversal, replacement: posted };
  }

  /** Current balance (signed minor units) of each requested account in the workspace. */
  async balances(
    workspaceId: string,
    accountIds: readonly string[],
    db: Database = this.database.db,
  ): Promise<Map<string, bigint>> {
    const result = new Map<string, bigint>(accountIds.map((id) => [id, 0n]));
    if (!accountIds.length) return result;
    const rows = await db
      .select({
        accountId: journalLines.ledgerAccountId,
        total: sql<string>`sum(${journalLines.amount})::text`,
      })
      .from(journalLines)
      .where(
        and(
          eq(journalLines.workspaceId, workspaceId),
          inArray(journalLines.ledgerAccountId, [...accountIds]),
        ),
      )
      .groupBy(journalLines.ledgerAccountId);
    for (const row of rows) result.set(row.accountId, BigInt(row.total));
    return result;
  }

  /** The workspace's hidden Opening Balance Equity account for a currency (created on demand). */
  async openingEquityAccount(tx: Database, workspaceId: string, currency: string): Promise<string> {
    await tx
      .insert(ledgerAccounts)
      .values({
        workspaceId,
        class: 'equity',
        subtype: 'opening_equity',
        name: 'Opening Balance Equity',
        currency,
      })
      .onConflictDoNothing();
    const [row] = await tx
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.subtype, 'opening_equity'),
          eq(ledgerAccounts.currency, currency),
        ),
      );
    if (!row) throw new Error('Opening Balance Equity account could not be created');
    return row.id;
  }

  private async checkAccounts(
    tx: Database,
    workspaceId: string,
    currency: string,
    lines: readonly LineInput[],
    /** true: any archived account (reversals); a list: only those (corrections). */
    allowArchived: boolean | readonly string[],
  ): Promise<void> {
    const ids = [...new Set(lines.map((l) => l.accountId))];
    const accounts = await tx
      .select({
        id: ledgerAccounts.id,
        currency: ledgerAccounts.currency,
        archivedAt: ledgerAccounts.archivedAt,
      })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.workspaceId, workspaceId), inArray(ledgerAccounts.id, ids)));
    // Another workspace's account looks exactly like a missing one: no cross-tenant signal.
    if (accounts.length !== ids.length) throw new LedgerRuleError('account_not_found');
    for (const account of accounts) {
      if (account.currency !== currency) throw new LedgerRuleError('currency_mismatch');
      const allowed =
        allowArchived === true ||
        (Array.isArray(allowArchived) && allowArchived.includes(account.id));
      if (account.archivedAt && !allowed) throw new LedgerRuleError('account_archived');
    }
  }

  private async lockEntry(tx: Database, workspaceId: string, entryId: string) {
    const [entry] = await tx
      .select()
      .from(journalEntries)
      .where(and(eq(journalEntries.workspaceId, workspaceId), eq(journalEntries.id, entryId)))
      .for('update');
    if (!entry) throw new LedgerRuleError('entry_not_found');
    return entry;
  }

  private async linesOf(tx: Database, entryId: string): Promise<LineInput[]> {
    const rows = await tx
      .select({
        accountId: journalLines.ledgerAccountId,
        amount: journalLines.amount,
        memo: journalLines.memo,
      })
      .from(journalLines)
      .where(eq(journalLines.entryId, entryId))
      .orderBy(asc(journalLines.lineNo));
    return rows;
  }

  private async insert(
    tx: Database,
    values: Omit<typeof journalEntries.$inferInsert, 'status'> & { lines: readonly LineInput[] },
  ): Promise<PostedEntry> {
    const { lines, ...entryValues } = values;
    const [entry] = await tx.insert(journalEntries).values(entryValues).returning();
    if (!entry) throw new Error('Journal entry insert returned no row');
    await tx.insert(journalLines).values(
      lines.map((line, index) => ({
        workspaceId: entry.workspaceId,
        entryId: entry.id,
        lineNo: index + 1,
        ledgerAccountId: line.accountId,
        amount: line.amount,
        currency: entry.currency,
        memo: line.memo ?? null,
      })),
    );
    return { entry, lines: lines.map((l) => ({ ...l, memo: l.memo ?? null })) };
  }
}
