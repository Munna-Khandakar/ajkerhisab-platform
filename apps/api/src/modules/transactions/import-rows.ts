import { createHash } from 'node:crypto';
import {
  importColumns,
  importRequiredColumns,
  MAX_TRANSACTION_MINOR,
  transactionDescriptionSchema,
  type ImportColumn,
  type ImportRow,
  type ImportRowErrorCode,
} from '@ajkerhisab/contracts';
import { toLatinDigits } from '@ajkerhisab/i18n';
import { safeParseMoney } from '@ajkerhisab/money';
import { unguardFormula } from './csv.js';

/**
 * Checking CSV import rows (FR-TX-012). Pure functions: the service loads categories and
 * existing entries, and these decide each row's fate the same way at preview and at commit.
 */

export type Cells = Record<ImportColumn, string>;

/** Header text to a column name: "Amount BDT" and "amount-bdt" both mean `amount_bdt`. */
const columnKey = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** Where each known column is in the file (first match wins), and which required ones are missing. */
export function columnsOf(header: readonly string[]) {
  const positions: Partial<Record<ImportColumn, number>> = {};
  header.forEach((text, i) => {
    const key = columnKey(text) as ImportColumn;
    if ((importColumns as readonly string[]).includes(key) && positions[key] === undefined) {
      positions[key] = i;
    }
  });
  const missing = importRequiredColumns.filter((c) => positions[c] === undefined);
  return { positions, missing };
}

export function cellsOf(
  record: readonly string[],
  positions: Partial<Record<ImportColumn, number>>,
): Cells {
  const cell = (c: ImportColumn) => {
    const i = positions[c];
    return i === undefined ? '' : (record[i] ?? '');
  };
  return Object.fromEntries(importColumns.map((c) => [c, cell(c)])) as Cells;
}

/** For matching: Unicode NFC, trimmed, inner spaces collapsed, lower case. */
export const normalizeText = (text: string) =>
  text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** What makes two transactions "the same" for duplicate detection (FR-TX-012). */
export const fingerprint = (date: string, kind: string, amount: bigint, description: string) =>
  createHash('sha256')
    .update([date, kind, amount.toString(), normalizeText(description)].join('\u0000'))
    .digest('hex');

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A date as `YYYY-MM-DD`: ISO (2026-12-21) or day first, as written in Bangladesh (21/12/2026,
 * 21-12-2026, 21.12.2026). Bangla digits are fine. Impossible dates (31/02) are null.
 */
export function parseImportDate(text: string): string | null {
  const s = toLatinDigits(text).trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const dayFirst = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/.exec(s);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dayFirst) [d, m, y] = [Number(dayFirst[1]), Number(dayFirst[3]), Number(dayFirst[4])];
  else return null;
  if (y < 1900 || m < 1 || m > 12 || d < 1) return null;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d > daysInMonth ? null : `${y}-${pad(m)}-${pad(d)}`;
}

const TYPES = new Map<string, 'income' | 'expense'>(
  (
    [
      ['income', 'income'],
      ['expense', 'expense'],
      ['আয়', 'income'],
      ['ব্যয়', 'expense'],
      ['খরচ', 'expense'],
    ] as const
  ).map(([text, kind]) => [normalizeText(text), kind]),
);

/** `income` or `expense` in any case, or the Bangla আয় / ব্যয় / খরচ. */
export const parseImportType = (text: string) => TYPES.get(normalizeText(text)) ?? null;

export interface CategoryRef {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  parentId: string | null;
  ledgerAccountId: string;
  archived: boolean;
}

type CategoryMatch =
  | { category: CategoryRef }
  | { error: 'category_not_found' | 'category_ambiguous' | 'category_archived' };

/**
 * A category by name, of the row's kind, ignoring case: "Groceries", or a subcategory as
 * "Food › Fish" (also "Food > Fish", the export's form) or just "Fish" when only one main
 * category has a subcategory with that name. A main category wins over a subcategory.
 */
export function matchCategory(
  categories: readonly CategoryRef[],
  kind: 'income' | 'expense',
  text: string,
): CategoryMatch {
  const ofKind = categories.filter((c) => c.kind === kind);
  const byId = new Map(ofKind.map((c) => [c.id, c]));
  const [first, second, ...rest] = text.split(/[›>]/).map(normalizeText);
  let candidates: CategoryRef[];
  if (second !== undefined && !rest.length) {
    candidates = ofKind.filter(
      (c) =>
        c.parentId &&
        normalizeText(c.name) === second &&
        normalizeText(byId.get(c.parentId)?.name ?? '') === first,
    );
  } else {
    const name = normalizeText(text);
    const named = ofKind.filter((c) => normalizeText(c.name) === name);
    const main = named.filter((c) => !c.parentId);
    candidates = main.length ? main : named;
  }
  if (!candidates.length) return { error: 'category_not_found' };
  const active = candidates.filter((c) => !c.archived);
  if (!active.length) return { error: 'category_archived' };
  if (active.length > 1) return { error: 'category_ambiguous' };
  return { category: active[0]! };
}

const MESSAGES: Record<ImportRowErrorCode, string> = {
  date_required: 'Enter a date.',
  date_invalid: 'Use a date like 2026-12-21 or 21/12/2026.',
  future_date: 'The date can’t be in the future.',
  type_invalid: 'Use income or expense.',
  amount_required: 'Enter an amount.',
  amount_invalid: 'Enter an amount above zero, like 1250.50, with at most two decimals.',
  amount_out_of_range: 'Enter an amount between 0.01 and 1,000,000,000.',
  category_required: 'Enter a category.',
  category_not_found: 'No category of this type has this name.',
  category_ambiguous:
    'More than one category has this name. Write it as “Main category › Subcategory”.',
  category_archived: 'This category is archived.',
  description_required: 'Enter a description.',
  description_too_long: 'Use at most 200 characters.',
  note_too_long: 'Use at most 1,000 characters.',
};

export interface CheckedTransaction {
  date: string;
  kind: 'income' | 'expense';
  amount: bigint;
  category: CategoryRef;
  description: string;
  note: string | null;
}

export interface ClassifiedRow {
  rowNo: number;
  status: ImportRow['status'];
  cells: Cells;
  transaction: CheckedTransaction | null;
  error: { code: ImportRowErrorCode; column: ImportColumn } | null;
  duplicateOf: { transactionId: string | null; rowNo: number | null } | null;
  fingerprint: string | null;
}

export interface ClassifyContext {
  /** Today in Asia/Dhaka, YYYY-MM-DD. */
  today: string;
  categories: readonly CategoryRef[];
  /** Posted income and expense entries by fingerprint (the earliest one). */
  existing: ReadonlyMap<string, string>;
}

type Checked =
  | { transaction: CheckedTransaction }
  | { error: { code: ImportRowErrorCode; column: ImportColumn } };

/** One row's cells to a transaction, or its first problem, checking columns left to right. */
function check(cells: Cells, ctx: ClassifyContext): Checked {
  const fail = (code: ImportRowErrorCode, column: ImportColumn): Checked => ({
    error: { code, column },
  });

  if (!cells.date.trim()) return fail('date_required', 'date');
  const date = parseImportDate(cells.date);
  if (!date) return fail('date_invalid', 'date');
  if (date > ctx.today) return fail('future_date', 'date');

  const kind = parseImportType(cells.type);
  if (!kind) return fail('type_invalid', 'type');

  if (!cells.amount_bdt.trim()) return fail('amount_required', 'amount_bdt');
  const parsed = safeParseMoney(cells.amount_bdt, 'BDT');
  if (!parsed.success || parsed.data.minor <= 0n) return fail('amount_invalid', 'amount_bdt');
  if (parsed.data.minor > MAX_TRANSACTION_MINOR) return fail('amount_out_of_range', 'amount_bdt');

  if (!cells.category.trim()) return fail('category_required', 'category');
  const match = matchCategory(ctx.categories, kind, cells.category);
  if ('error' in match) return fail(match.error, 'category');

  const description = unguardFormula(cells.description.trim()).trim();
  if (!description) return fail('description_required', 'description');
  if (!transactionDescriptionSchema.safeParse(description).success) {
    return fail('description_too_long', 'description');
  }
  const note = unguardFormula(cells.note.trim()).trim();
  if (note.length > 1000) return fail('note_too_long', 'note');

  return {
    transaction: {
      date,
      kind,
      amount: parsed.data.minor,
      category: match.category,
      description,
      note: note || null,
    },
  };
}

/**
 * Every row's status: `error` (first problem), `duplicate` (same date, type, amount and
 * description as a posted transaction or an earlier row of the file) or `ready`.
 */
export function classifyRows(
  rows: readonly { rowNo: number; cells: Cells }[],
  ctx: ClassifyContext,
): ClassifiedRow[] {
  const firstRow = new Map<string, number>();
  return rows.map(({ rowNo, cells }) => {
    const result = check(cells, ctx);
    if ('error' in result) {
      return {
        rowNo,
        status: 'error',
        cells,
        transaction: null,
        error: result.error,
        duplicateOf: null,
        fingerprint: null,
      };
    }
    const t = result.transaction;
    const fp = fingerprint(t.date, t.kind, t.amount, t.description);
    const transactionId = ctx.existing.get(fp) ?? null;
    const earlier = firstRow.get(fp) ?? null;
    if (earlier === null) firstRow.set(fp, rowNo);
    const duplicate = transactionId !== null || earlier !== null;
    return {
      rowNo,
      status: duplicate ? 'duplicate' : 'ready',
      cells,
      transaction: t,
      error: null,
      duplicateOf: duplicate ? { transactionId, rowNo: transactionId ? null : earlier } : null,
      fingerprint: fp,
    };
  });
}

/** A classified row as the API returns it. */
export const toImportRow = (r: ClassifiedRow): ImportRow => ({
  rowNo: r.rowNo,
  status: r.status,
  cells: r.cells,
  transaction: r.transaction && {
    date: r.transaction.date,
    kind: r.transaction.kind,
    amount: r.transaction.amount.toString(),
    categoryId: r.transaction.category.id,
  },
  error: r.error && { ...r.error, message: MESSAGES[r.error.code] },
  duplicateOf: r.duplicateOf,
});
