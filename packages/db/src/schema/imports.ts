import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { journalEntries, ledgerAccounts } from './ledger.js';
import { workspaces } from './workspaces.js';

/**
 * CSV imports (FR-TX-012). A file is previewed first: every row is read and checked, and the
 * batch is stored with its rows. Committing posts the ready rows (plus any duplicates the user
 * chose to keep) in one transaction and links each row to its journal entry. Raw cell values
 * are cleared at commit, because the posted entries now hold the data; unconfirmed previews
 * expire after a day.
 */

export const importBatchStatus = pgEnum('import_batch_status', ['previewed', 'committed']);
export const importRowStatus = pgEnum('import_row_status', ['ready', 'duplicate', 'error']);

export const importBatches = pgTable(
  'import_batches',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The one account every row of the file is recorded in. */
    accountId: uuid().notNull(),
    fileName: text().notNull(),
    /** Hex sha256 of the file's bytes, to notice the same file imported again. */
    fileSha256: text().notNull(),
    rowCount: integer().notNull(),
    status: importBatchStatus().notNull().default('previewed'),
    importedCount: integer(),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    committedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    unique('import_batches_workspace_id_id').on(t.workspaceId, t.id),
    foreignKey({
      name: 'import_batches_account_fk',
      columns: [t.workspaceId, t.accountId],
      foreignColumns: [ledgerAccounts.workspaceId, ledgerAccounts.id],
    }),
    index('import_batches_file_idx').on(t.workspaceId, t.fileSha256),
    check('import_batches_sha256_hex', sql`${t.fileSha256} ~ '^[0-9a-f]{64}$'`),
    check(
      'import_batches_committed',
      sql`(${t.status} = 'committed') = (${t.committedAt} IS NOT NULL AND ${t.importedCount} IS NOT NULL)`,
    ),
  ],
);

export const importRows = pgTable(
  'import_rows',
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    batchId: uuid().notNull(),
    /** The row's line in a spreadsheet: the header is row 1. */
    rowNo: integer().notNull(),
    /** The row's cells as read from the file, by column; cleared at commit. */
    raw: jsonb().$type<Record<string, string>>(),
    /** sha256 of date, kind, amount and normalized description; null when the row didn't parse. */
    fingerprint: text(),
    status: importRowStatus().notNull(),
    errorCode: text(),
    /** The entry the row became, once committed. */
    entryId: uuid(),
  },
  (t) => [
    primaryKey({ columns: [t.batchId, t.rowNo] }),
    foreignKey({
      name: 'import_rows_batch_fk',
      columns: [t.workspaceId, t.batchId],
      foreignColumns: [importBatches.workspaceId, importBatches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'import_rows_entry_fk',
      columns: [t.workspaceId, t.entryId],
      foreignColumns: [journalEntries.workspaceId, journalEntries.id],
    }),
    index('import_rows_fingerprint_idx').on(t.workspaceId, t.fingerprint),
    check('import_rows_error_code', sql`(${t.status} = 'error') = (${t.errorCode} IS NOT NULL)`),
    check('import_rows_row_no', sql`${t.rowNo} >= 2`),
  ],
);
