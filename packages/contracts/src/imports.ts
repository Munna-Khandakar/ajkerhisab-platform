import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';

/**
 * CSV import (FR-TX-012). The file goes to the API as-is (`text/csv`, UTF-8); the API reads
 * and checks every row and stores a preview. Committing posts the ready rows, plus duplicates
 * the user chose to keep, in one transaction. Income and expense only, into one account.
 */

/** Largest file accepted, in bytes (1 MiB). */
export const MAX_IMPORT_BYTES = 1_048_576;
/** Most data rows in one file. */
export const MAX_IMPORT_ROWS = 1_000;

/** Columns a file must have (any order, any case; extra columns are ignored). */
export const importRequiredColumns = [
  'date',
  'type',
  'amount_bdt',
  'category',
  'description',
] as const;
/** Columns read when present. */
export const importOptionalColumns = ['note'] as const;
export const importColumns = [...importRequiredColumns, ...importOptionalColumns] as const;
export type ImportColumn = (typeof importColumns)[number];

/** Why a row can't be imported. The API also sends an English message. */
export const importRowErrorCodes = [
  'date_required',
  'date_invalid',
  'future_date',
  'type_invalid',
  'amount_required',
  'amount_invalid',
  'amount_out_of_range',
  'category_required',
  'category_not_found',
  'category_ambiguous',
  'category_archived',
  'description_required',
  'description_too_long',
  'note_too_long',
] as const;
export type ImportRowErrorCode = (typeof importRowErrorCodes)[number];

/** `ready`: will be imported. `duplicate`: skipped unless kept. `error`: skipped. */
export const importRowStatusSchema = z.enum(['ready', 'duplicate', 'error']);
export type ImportRowStatus = z.infer<typeof importRowStatusSchema>;

export const importPreviewQuerySchema = z.object({
  /** The account every row is recorded in. */
  accountId: uuidSchema,
  /** Shown in the preview and the activity log; defaults to `import.csv`. */
  fileName: z.string().trim().min(1).max(200).optional(),
});
export type ImportPreviewQuery = z.infer<typeof importPreviewQuerySchema>;

export const importRowSchema = z.object({
  /** The row's line in a spreadsheet: the header is row 1. */
  rowNo: z.number().int().min(2),
  status: importRowStatusSchema,
  /** The cells as written in the file (empty strings for missing ones). */
  cells: z.object({
    date: z.string(),
    type: z.string(),
    amount_bdt: z.string(),
    category: z.string(),
    description: z.string(),
    note: z.string(),
  }),
  /** What the row will record; null when it has an error. */
  transaction: z
    .object({
      date: isoDateSchema,
      kind: z.enum(['income', 'expense']),
      amount: moneyMinorSchema,
      categoryId: uuidSchema,
    })
    .nullable(),
  error: z
    .object({
      code: z.enum(importRowErrorCodes),
      column: z.enum(importColumns),
      message: z.string(),
    })
    .nullable(),
  /** For a duplicate: the existing transaction, or the earlier row of this file, it matches. */
  duplicateOf: z
    .object({ transactionId: uuidSchema.nullable(), rowNo: z.number().int().nullable() })
    .nullable(),
});
export type ImportRow = z.infer<typeof importRowSchema>;

const importCountsSchema = z.object({
  total: z.number().int(),
  ready: z.number().int(),
  duplicates: z.number().int(),
  errors: z.number().int(),
});

export const importPreviewSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  fileName: z.string(),
  createdAt: z.string(),
  /** When this exact file was imported before, if it was. */
  previouslyImportedAt: z.string().nullable(),
  counts: importCountsSchema,
  rows: z.array(importRowSchema),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;

export const commitImportSchema = z.object({
  /** Duplicate rows to import anyway (e.g. two identical teas on one day), by row number. */
  includeDuplicates: z
    .array(z.number().int().min(2))
    .max(MAX_IMPORT_ROWS)
    .refine((rows) => new Set(rows).size === rows.length, 'Each row only once')
    .default([]),
});
export type CommitImport = z.infer<typeof commitImportSchema>;

export const importCommitResultSchema = z.object({
  id: uuidSchema,
  committedAt: z.string(),
  imported: z.number().int(),
  /** Rows are checked again at commit, so these can differ from the preview's. */
  counts: importCountsSchema,
});
export type ImportCommitResult = z.infer<typeof importCommitResultSchema>;
