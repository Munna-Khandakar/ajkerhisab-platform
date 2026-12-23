import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  accountTypes,
  MAX_IMPORT_ROWS,
  type CommitImport,
  type ImportCommitResult,
  type ImportPreview,
  type ImportPreviewQuery,
} from '@ajkerhisab/contracts';
import {
  and,
  asc,
  categories,
  desc,
  eq,
  importBatches,
  importRows,
  inArray,
  journalEntries,
  journalLines,
  ledgerAccounts,
  lt,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { todayInDhaka } from '../../common/dates.js';
import { safeError } from '../../common/safe-error.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { CsvSyntaxError, parseCsv } from './csv.js';
import {
  cellsOf,
  classifyRows,
  columnsOf,
  fingerprint,
  parseImportDate,
  toImportRow,
  type Cells,
  type ClassifiedRow,
  type ClassifyContext,
} from './import-rows.js';
import { linesFor } from './transactions.service.js';

/** Unconfirmed previews are deleted after a day: they hold the file's text. */
const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;
/** Uncommitted previews a workspace keeps; a new one replaces the oldest beyond this. */
export const MAX_OPEN_PREVIEWS = 5;
/** Expired previews (and the file cells they hold) are swept this often, across workspaces. */
const SWEEP_EVERY_MS = 60 * 60 * 1000;
const FIRST_SWEEP_AFTER_MS = 60 * 1000;

const bad = (code: string, message: string, issues?: { path: string; message: string }[]) =>
  new BadRequestException({ error: 'Bad Request', message, code, ...(issues ? { issues } : {}) });
const conflict = (code: string, message: string) =>
  new ConflictException({ error: 'Conflict', message, code });

const countsOf = (rows: readonly ClassifiedRow[]) => ({
  total: rows.length,
  ready: rows.filter((r) => r.status === 'ready').length,
  duplicates: rows.filter((r) => r.status === 'duplicate').length,
  errors: rows.filter((r) => r.status === 'error').length,
});

/** The file's rows with their spreadsheet row numbers, or a 400 saying why it can't be read. */
function readRows(file: Buffer): { rowNo: number; cells: Cells }[] {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    throw bad('file_not_utf8', 'Save the file as “CSV UTF-8” and try again.');
  }
  let records;
  try {
    records = parseCsv(text);
  } catch (e) {
    // The row number goes in `issues` (path "row") so the app can show it in any language.
    if (e instanceof CsvSyntaxError) {
      throw bad('csv_malformed', e.message, [{ path: 'row', message: String(e.row) }]);
    }
    throw e;
  }
  const [header, ...data] = records;
  if (!header) throw bad('file_empty', 'The file is empty.');
  const { positions, missing } = columnsOf(header.cells);
  if (missing.length) {
    throw bad(
      'missing_columns',
      `The file needs these columns: ${missing.join(', ')}.`,
      missing.map((column) => ({ path: column, message: 'This column is missing.' })),
    );
  }
  if (!data.length) throw bad('no_rows', 'The file has a header but no rows.');
  if (data.length > MAX_IMPORT_ROWS) {
    throw bad(
      'too_many_rows',
      `A file can hold up to ${MAX_IMPORT_ROWS} rows. Split it into smaller files.`,
    );
  }
  return data.map((r) => ({ rowNo: r.row, cells: cellsOf(r.cells, positions) }));
}

/**
 * CSV import (FR-TX-012): preview a file, then commit it. Preview reads and checks every row
 * and stores the batch; commit checks the rows again against the current data and posts the
 * ready ones (and duplicates the user kept) as `source: import` entries in one transaction.
 * The batch's audit event carries counts only, never row contents.
 *
 * Previews hold the file's cells, so they are kept at most 24 hours (SECURITY.md §6): an hourly
 * sweep deletes expired ones in every workspace, and a workspace keeps at most
 * MAX_OPEN_PREVIEWS uncommitted previews.
 */
@Injectable()
export class ImportsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImportsService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    const sweep = () => {
      this.sweepExpiredPreviews().catch((error: unknown) => {
        this.logger.error(`Import preview sweep failed: ${safeError(error).summary}`);
      });
    };
    this.timers = [
      setTimeout(sweep, FIRST_SWEEP_AFTER_MS).unref(),
      setInterval(sweep, SWEEP_EVERY_MS).unref(),
    ];
  }

  onModuleDestroy() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  /** Delete every workspace's uncommitted previews older than 24 hours (rows cascade). */
  async sweepExpiredPreviews(now = new Date()): Promise<number> {
    const deleted = await this.database.db
      .delete(importBatches)
      .where(
        and(
          eq(importBatches.status, 'previewed'),
          lt(importBatches.createdAt, new Date(now.getTime() - PREVIEW_TTL_MS)),
        ),
      )
      .returning({ id: importBatches.id });
    return deleted.length;
  }

  async preview(
    workspaceId: string,
    actorUserId: string,
    query: ImportPreviewQuery,
    file: Buffer,
  ): Promise<ImportPreview> {
    const rows = readRows(file);
    const db = this.database.db;
    await this.account(db, workspaceId, query.accountId);
    const classified = classifyRows(rows, await this.context(db, workspaceId, rows));
    const fileSha256 = createHash('sha256').update(file).digest('hex');
    const fileName = query.fileName ?? 'import.csv';

    const { batch, previous } = await db.transaction(async (tx) => {
      await tx
        .delete(importBatches)
        .where(
          and(
            eq(importBatches.workspaceId, workspaceId),
            eq(importBatches.status, 'previewed'),
            lt(importBatches.createdAt, new Date(Date.now() - PREVIEW_TTL_MS)),
          ),
        );
      // Room for this one: keep only the newest MAX_OPEN_PREVIEWS - 1 open previews.
      await tx.delete(importBatches).where(
        inArray(
          importBatches.id,
          tx
            .select({ id: importBatches.id })
            .from(importBatches)
            .where(
              and(
                eq(importBatches.workspaceId, workspaceId),
                eq(importBatches.status, 'previewed'),
              ),
            )
            .orderBy(desc(importBatches.createdAt), desc(importBatches.id))
            .offset(MAX_OPEN_PREVIEWS - 1),
        ),
      );
      const [batch] = await tx
        .insert(importBatches)
        .values({
          workspaceId,
          accountId: query.accountId,
          fileName,
          fileSha256,
          rowCount: rows.length,
          createdByUserId: actorUserId,
        })
        .returning();
      await tx.insert(importRows).values(
        classified.map((r) => ({
          workspaceId,
          batchId: batch!.id,
          rowNo: r.rowNo,
          raw: r.cells,
          fingerprint: r.fingerprint,
          status: r.status,
          errorCode: r.error?.code ?? null,
        })),
      );
      const [previous] = await tx
        .select({ committedAt: importBatches.committedAt })
        .from(importBatches)
        .where(
          and(
            eq(importBatches.workspaceId, workspaceId),
            eq(importBatches.fileSha256, fileSha256),
            eq(importBatches.status, 'committed'),
          ),
        )
        .orderBy(desc(importBatches.committedAt))
        .limit(1);
      return { batch: batch!, previous };
    });

    return {
      id: batch.id,
      accountId: batch.accountId,
      fileName: batch.fileName,
      createdAt: batch.createdAt.toISOString(),
      previouslyImportedAt: previous?.committedAt?.toISOString() ?? null,
      counts: countsOf(classified),
      rows: classified.map(toImportRow),
    };
  }

  async commit(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    batchId: string,
    body: CommitImport,
    requestId: string,
  ): Promise<ImportCommitResult> {
    // One commit at a time per workspace, so two files can't both pass the duplicate check.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`import:${workspaceId}`}, 0))`,
    );
    const [batch] = await tx
      .select()
      .from(importBatches)
      .where(and(eq(importBatches.workspaceId, workspaceId), eq(importBatches.id, batchId)))
      .for('update');
    if (!batch) {
      throw new NotFoundException({ message: 'Import not found.', code: 'import_not_found' });
    }
    if (batch.status === 'committed') {
      throw conflict('import_already_committed', 'This file was already imported.');
    }
    if (batch.createdAt.getTime() < Date.now() - PREVIEW_TTL_MS) {
      throw conflict('import_expired', 'This preview has expired. Upload the file again.');
    }
    await this.account(tx, workspaceId, batch.accountId);

    const stored = await tx
      .select({ rowNo: importRows.rowNo, raw: importRows.raw })
      .from(importRows)
      .where(and(eq(importRows.workspaceId, workspaceId), eq(importRows.batchId, batch.id)))
      .orderBy(asc(importRows.rowNo));
    const rows = stored.map((r) => ({ rowNo: r.rowNo, cells: r.raw as Cells }));
    // Checked again: categories, dates and existing transactions may have changed since.
    const classified = classifyRows(rows, await this.context(tx, workspaceId, rows));
    const keep = new Set(body.includeDuplicates);

    const entryIds = new Map<number, string>();
    for (const r of classified) {
      const t = r.transaction;
      if (!t || (r.status === 'duplicate' && !keep.has(r.rowNo))) continue;
      const { entry } = await this.ledger.post(tx, {
        workspaceId,
        actorUserId,
        entryDate: t.date,
        kind: t.kind,
        currency: 'BDT',
        lines: linesFor(t.kind, t.amount, batch.accountId, [
          { ledgerId: t.category.ledgerAccountId, amount: t.amount },
        ]),
        description: t.description,
        note: t.note,
        source: 'import',
      });
      entryIds.set(r.rowNo, entry.id);
    }

    // Raw cells are cleared: the posted entries hold the data now.
    const updates = classified.map((r) => ({
      row_no: r.rowNo,
      status: r.status,
      error_code: r.error?.code ?? null,
      fingerprint: r.fingerprint,
      entry_id: entryIds.get(r.rowNo) ?? null,
    }));
    await tx.execute(sql`
      update import_rows r
         set status = v.status::import_row_status, error_code = v.error_code,
             fingerprint = v.fingerprint, entry_id = v.entry_id, raw = null
        from jsonb_to_recordset(${JSON.stringify(updates)}::jsonb)
             as v(row_no int, status text, error_code text, fingerprint text, entry_id uuid)
       where r.workspace_id = ${workspaceId} and r.batch_id = ${batch.id}
         and r.row_no = v.row_no`);
    const committedAt = new Date();
    await tx
      .update(importBatches)
      .set({ status: 'committed', committedAt, importedCount: entryIds.size })
      .where(and(eq(importBatches.workspaceId, workspaceId), eq(importBatches.id, batch.id)));

    const counts = countsOf(classified);
    await this.audit.record(
      {
        action: 'transactions.imported',
        actorUserId,
        workspaceId,
        targetType: 'import_batch',
        targetId: batch.id,
        metadata: {
          format: 'csv',
          rows: counts.total,
          imported: entryIds.size,
          duplicatesKept: classified.filter(
            (r) => r.status === 'duplicate' && entryIds.has(r.rowNo),
          ).length,
          // Not "skipped": audit redaction hides keys containing "ip".
          notImported: counts.total - entryIds.size,
        },
        requestId,
      },
      tx,
    );
    return {
      id: batch.id,
      committedAt: committedAt.toISOString(),
      imported: entryIds.size,
      counts,
    };
  }

  /** The workspace's own account, active: rows can't go into an archived one. */
  private async account(db: Database, workspaceId: string, accountId: string) {
    const [row] = await db
      .select({ archivedAt: ledgerAccounts.archivedAt })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, accountId),
          inArray(ledgerAccounts.subtype, [...accountTypes]),
        ),
      );
    if (!row) {
      throw new NotFoundException({
        message: 'Account not found.',
        code: 'account_not_found',
        issues: [{ path: 'accountId', message: 'Account not found.' }],
      });
    }
    if (row.archivedAt) {
      throw new UnprocessableEntityException({
        error: 'Unprocessable Entity',
        message: 'This account is archived.',
        code: 'account_archived',
        issues: [{ path: 'accountId', message: 'This account is archived.' }],
      });
    }
  }

  /** Categories, today, and posted income and expense on the file's dates, by fingerprint. */
  private async context(
    db: Database,
    workspaceId: string,
    rows: readonly { cells: Cells }[],
  ): Promise<ClassifyContext> {
    const dates = [
      ...new Set(rows.map((r) => parseImportDate(r.cells.date)).filter((d) => d !== null)),
    ];
    const [cats, existing] = await Promise.all([
      db
        .select({
          id: categories.id,
          name: categories.name,
          kind: categories.kind,
          parentId: categories.parentId,
          ledgerAccountId: categories.ledgerAccountId,
          archivedAt: categories.archivedAt,
        })
        .from(categories)
        .where(eq(categories.workspaceId, workspaceId)),
      dates.length
        ? db
            .select({
              id: journalEntries.id,
              date: journalEntries.entryDate,
              kind: journalEntries.kind,
              description: journalEntries.description,
              amount: sql<string>`sum(${journalLines.amount}) filter (where ${journalLines.amount} > 0)`,
            })
            .from(journalEntries)
            .innerJoin(
              journalLines,
              and(
                eq(journalLines.workspaceId, journalEntries.workspaceId),
                eq(journalLines.entryId, journalEntries.id),
              ),
            )
            .where(
              and(
                eq(journalEntries.workspaceId, workspaceId),
                eq(journalEntries.status, 'posted'),
                inArray(journalEntries.kind, ['income', 'expense']),
                inArray(journalEntries.entryDate, dates),
              ),
            )
            .groupBy(journalEntries.id)
            .orderBy(asc(journalEntries.createdAt), asc(journalEntries.id))
        : Promise.resolve([]),
    ]);
    const byFingerprint = new Map<string, string>();
    for (const e of existing) {
      const fp = fingerprint(e.date, e.kind, BigInt(e.amount), e.description ?? '');
      if (!byFingerprint.has(fp)) byFingerprint.set(fp, e.id);
    }
    return {
      today: todayInDhaka(),
      categories: cats.map(({ archivedAt, ...c }) => ({ ...c, archived: archivedAt !== null })),
      existing: byFingerprint,
    };
  }
}
