import { strToU8, zipSync } from 'fflate';
import { CSV_BOM, csvRow, decimal } from '../transactions/csv.js';
import type { UsersService } from './users.service.js';

/** What {@link UsersService.collectExport} returns: the JSON export, before serialization. */
export type ExportData = Awaited<ReturnType<UsersService['collectExport']>>;
type Workspace = ExportData['workspaces'][number];
/** A workspace whose data is in the export: one the user owns. */
type OwnedWorkspace = Workspace & {
  ledger: NonNullable<Workspace['ledger']>;
  planning: NonNullable<Workspace['planning']>;
};
const withData = (w: Workspace): w is OwnedWorkspace => w.ledger !== null && w.planning !== null;

/**
 * Fields that hold a minor-unit amount string (poisha). Each becomes two columns: the amount in
 * taka as a plain decimal (`amount`) and the exact integer (`amount_minor`).
 */
const AMOUNT_FIELDS = new Set(['amount', 'limit', 'target', 'principal', 'statementBalance']);

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(String).join(';');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Exact integer string → taka decimal, or empty when there is no amount. */
const taka = (value: unknown) =>
  typeof value === 'string' && /^-?\d+$/.test(value) ? decimal(BigInt(value)) : '';

interface Table {
  header: string[];
  rows: string[][];
}

/**
 * Picks the given fields from each row, in order. Field names are checked against the row type,
 * so a renamed field in the export breaks the build instead of silently emptying a column.
 */
function table<T extends object>(
  rows: readonly T[],
  fields: readonly (keyof T & string)[],
  prefix: Record<string, string> = {},
): Table {
  const header = [...Object.keys(prefix)];
  for (const f of fields) {
    header.push(snake(f));
    if (AMOUNT_FIELDS.has(f)) header.push(`${snake(f)}_minor`);
  }
  const prefixValues = Object.values(prefix);
  return {
    header,
    rows: rows.map((row) => {
      const out = [...prefixValues];
      for (const f of fields) {
        const v = (row as Record<string, unknown>)[f];
        if (AMOUNT_FIELDS.has(f)) out.push(taka(v), cell(v));
        else out.push(cell(v));
      }
      return out;
    }),
  };
}

/** Rows from every workspace go into one file, with a leading workspace_id column. */
function perWorkspace<T extends object>(
  data: ExportData,
  select: (w: OwnedWorkspace) => readonly T[],
  fields: readonly (keyof T & string)[],
): Table {
  return {
    header: table<T>([], fields, { workspace_id: '' }).header,
    rows: data.workspaces
      .filter(withData)
      .flatMap((w) => table(select(w), fields, { workspace_id: w.id }).rows),
  };
}

const README = `AjkerHisab data export (CSV)
================================

These files hold the same data as the JSON export, one file per kind of record. They are UTF-8
with a byte order mark, so Excel shows Bangla text correctly.

- Amounts appear twice: in taka as a plain decimal (for example "amount") and as an exact
  integer in poisha (for example "amount_minor"; 100 poisha = 1 taka).
  One exception: tax_scenarios.csv keeps each scenario's inputs as one JSON cell, whose
  amounts are in poisha only (for example "typedIncome": "100000000" is 10,00,000 taka).
- transaction_lines.csv is the double-entry journal: amounts are signed, positive for a debit
  and negative for a credit, and the lines of each transaction add up to zero.
- Ids link files together: transactions.payee_id → payees.id, transaction_lines.account_id →
  accounts.id, and so on. Several ids in one cell are separated by ";".
- Times are ISO 8601 in UTC. Dates (YYYY-MM-DD) are days in Asia/Dhaka.
- Text that a spreadsheet would read as a formula starts with an apostrophe.
- Tokens, passwords and IP addresses are never exported.
- Financial records are included for workspaces you own. A workspace you only belong to is
  listed in workspaces.csv, but its records belong to its owners.
- For a readable list of transactions with account and category names, use Export CSV on
  the Transactions page.
`;

/** Every CSV file of the export, by file name. Pure, so it can be tested without a database. */
export function exportCsvFiles(data: ExportData): Record<string, string> {
  const tables: Record<string, Table> = {
    'profile.csv': table(
      [data.profile],
      ['id', 'name', 'email', 'emailVerified', 'locale', 'theme', 'onboarded', 'createdAt'],
    ),
    'sign_in_methods.csv': table(data.signInMethods, ['provider', 'linkedAt']),
    'sessions.csv': table(data.sessions, ['createdAt', 'expiresAt', 'userAgent']),
    'feature_interests.csv': table(data.featureInterests, ['feature', 'since']),
    'activity.csv': table(data.activity, ['at', 'action', 'workspaceId', 'metadata']),
    'workspaces.csv': table(data.workspaces, [
      'id',
      'type',
      'name',
      'role',
      'baseCurrency',
      'timeZone',
      'createdAt',
      'settings',
      'dashboardLayout',
    ]),
    'accounts.csv': perWorkspace(data, (w) => w.ledger.accounts, [
      'id',
      'class',
      'subtype',
      'name',
      'currency',
      'groupId',
      'institutionLabel',
      'archivedAt',
      'createdAt',
    ]),
    'account_groups.csv': perWorkspace(data, (w) => w.ledger.groups, ['id', 'name', 'sortOrder']),
    'transactions.csv': perWorkspace(data, (w) => w.ledger.entries, [
      'id',
      'date',
      'kind',
      'status',
      'currency',
      'description',
      'note',
      'payeeId',
      'tagIds',
      'source',
      'reversesEntryId',
      'refundOfEntryId',
      'replacesEntryId',
      'createdAt',
    ]),
    'transaction_lines.csv': perWorkspace(
      data,
      (w) => w.ledger.entries.flatMap((e) => e.lines.map((l) => ({ entryId: e.id, ...l }))),
      ['entryId', 'lineNo', 'accountId', 'amount', 'memo'],
    ),
    'categories.csv': perWorkspace(data, (w) => w.ledger.categories, [
      'id',
      'parentId',
      'kind',
      'name',
      'icon',
      'color',
      'ledgerAccountId',
      'archivedAt',
      'createdAt',
    ]),
    'payees.csv': perWorkspace(data, (w) => w.ledger.payees, [
      'id',
      'name',
      'kind',
      'archivedAt',
      'createdAt',
    ]),
    'tags.csv': perWorkspace(data, (w) => w.ledger.tags, [
      'id',
      'name',
      'color',
      'archivedAt',
      'createdAt',
    ]),
    'budgets.csv': perWorkspace(data, (w) => w.planning.budgets, [
      'id',
      'month',
      'categoryId',
      'limit',
      'currency',
    ]),
    'goals.csv': perWorkspace(data, (w) => w.planning.goals, [
      'id',
      'name',
      'target',
      'currency',
      'targetDate',
      'linkedAccountId',
      'status',
      'completedAt',
      'createdAt',
    ]),
    'goal_allocations.csv': perWorkspace(
      data,
      (w) => w.planning.goals.flatMap((g) => g.allocations.map((a) => ({ goalId: g.id, ...a }))),
      ['goalId', 'date', 'amount', 'note', 'createdAt'],
    ),
    'reconciliations.csv': perWorkspace(data, (w) => w.planning.reconciliations, [
      'accountId',
      'statementDate',
      'statementBalance',
      'createdAt',
    ]),
    'recurring.csv': perWorkspace(data, (w) => w.planning.recurring, [
      'id',
      'name',
      'kind',
      'amount',
      'currency',
      'accountId',
      'categoryId',
      'payeeId',
      'frequency',
      'interval',
      'anchorDay',
      'nextDate',
      'status',
      'archivedAt',
      'createdAt',
    ]),
    'recurring_occurrences.csv': perWorkspace(
      data,
      (w) =>
        w.planning.recurring.flatMap((t) => t.occurrences.map((o) => ({ templateId: t.id, ...o }))),
      ['templateId', 'occurrenceDate', 'status', 'entryId', 'createdAt'],
    ),
    'bills.csv': perWorkspace(data, (w) => w.planning.bills, [
      'id',
      'name',
      'amount',
      'currency',
      'dueDate',
      'categoryId',
      'payeeId',
      'frequency',
      'previousBillId',
      'closedAt',
      'createdAt',
    ]),
    'bill_payments.csv': perWorkspace(
      data,
      (w) => w.planning.bills.flatMap((b) => b.payments.map((pay) => ({ billId: b.id, ...pay }))),
      ['billId', 'entryId', 'createdAt'],
    ),
    'debts.csv': perWorkspace(data, (w) => w.planning.debts, [
      'id',
      'direction',
      'name',
      'counterparty',
      'ledgerAccountId',
      'principal',
      'currency',
      'startDate',
      'dueDate',
      'cancelledAt',
      'createdAt',
    ]),
    'debt_entries.csv': perWorkspace(
      data,
      (w) =>
        w.planning.debts.flatMap((d) => d.entryIds.map((entryId) => ({ debtId: d.id, entryId }))),
      ['debtId', 'entryId'],
    ),
    'notification_reads.csv': perWorkspace(data, (w) => w.notificationReads, ['key', 'readAt']),
    // A scenario's inputs (categories, amounts, taxpayer details) as one JSON cell.
    'tax_scenarios.csv': perWorkspace(
      data,
      (w) => w.planning.taxScenarios.map((t) => ({ ...t, inputs: JSON.stringify(t.inputs) })),
      ['id', 'name', 'incomeYear', 'ruleVersion', 'inputs', 'createdAt', 'updatedAt'],
    ),
  };
  const files: Record<string, string> = {};
  for (const [name, t] of Object.entries(tables)) {
    files[name] =
      CSV_BOM + [csvRow(t.header), ...t.rows.map((r) => csvRow(r))].join('\r\n') + '\r\n';
  }
  return files;
}

/** The CSV export as one ZIP (deflate), with a README that explains the files. */
export function buildCsvZip(data: ExportData): Uint8Array {
  const entries: Record<string, Uint8Array> = { 'README.txt': strToU8(README) };
  for (const [name, text] of Object.entries(exportCsvFiles(data))) entries[name] = strToU8(text);
  return zipSync(entries, { mtime: new Date(data.exportedAt) });
}
