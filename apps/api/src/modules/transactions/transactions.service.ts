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
  isMovementKind,
  MAX_SPLIT_LINES,
  MIN_SPLIT_LINES,
  transactionKinds,
  type AccountType,
  type CreateRefund,
  type SplitLine,
  type RefundSummary,
  type TransactionDetail,
  type TransactionKind,
  type TransactionExportQuery,
  type TransactionListQuery,
  type TransactionPage,
  type Transaction,
  type TransactionVersion,
  type UpdateTransaction,
  MAX_EXPORT_ROWS,
  transactionCsvColumns,
} from '@ajkerhisab/contracts';
import {
  and,
  categories,
  entryTags,
  eq,
  inArray,
  journalEntries,
  ledgerAccounts,
  payees,
  sql,
  tags,
  type Database,
  type DatabaseHandle,
  type SQL,
} from '@ajkerhisab/db';
import { monthRange, todayInDhaka } from '../../common/dates.js';
import { decodeEntryCursor, encodeEntryCursor } from '../../common/entry-cursor.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { CSV_BOM, csvRow, decimal } from './csv.js';
import type { LineInput } from '../ledger/ledger.rules.js';
import { LedgerService } from '../ledger/ledger.service.js';

export interface NewTransaction {
  kind: TransactionKind;
  amount: bigint;
  date: string;
  accountId: string;
  /** Income/expense only, unless `splits` is given. */
  categoryId?: string | null;
  /** Expense only: 2–10 lines that add up to `amount`, instead of `categoryId`. */
  splits?: SplitLine[];
  /** Transfers and card payments only. */
  toAccountId?: string | null;
  description: string;
  payeeId?: string | null;
  tagIds?: string[];
  note?: string;
  /**
   * Where it came from: `recurring` from a template, `bill` for a bill payment, `ai` from a
   * connected AI application (P6-04).
   */
  source?: 'manual' | 'recurring' | 'bill' | 'ai';
}

/** Who recorded it, when not the user in person: an AI application acting for them. */
export interface RecordedBy {
  clientId: string;
}

/** What a transaction consists of, in domain terms. */
interface Shape {
  kind: TransactionKind;
  amount: bigint;
  date: string;
  accountId: string;
  categoryId: string | null;
  /** A split expense's lines; empty otherwise. */
  splits: { categoryId: string; amount: bigint }[];
  toAccountId: string | null;
  description: string;
  note: string | null;
  payeeId: string | null;
  tagIds: string[];
}

/** References the user's current version already uses; they stay usable after archiving. */
interface Kept {
  accountId?: string;
  toAccountId?: string | null;
  /** Every category the version uses: its category, or each split line's. */
  categoryIds?: string[];
  payeeId?: string | null;
  tagIds?: string[];
}

type Row = {
  id: string;
  date: string;
  kind: TransactionKind;
  status: 'posted' | 'reversed';
  description: string | null;
  note: string | null;
  payee_id: string | null;
  source: Transaction['source'];
  edited: boolean;
  refund_of_entry_id: string | null;
  refunded_amount: string;
  created_at: Date | string;
  created_at_text: string;
  account_id: string;
  to_account_id: string | null;
  amount: string;
  /** Category lines in line order: one for income/expense, 2–10 for a split, none otherwise. */
  category_ids: string[] | null;
  category_amounts: string[] | null;
  tag_ids: string[];
};

const FINANCIAL_FIELDS = [
  'kind',
  'amount',
  'date',
  'accountId',
  'toAccountId',
  'categoryId',
  'splits',
] as const;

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

const notFound = () =>
  new NotFoundException({ message: 'Transaction not found.', code: 'transaction_not_found' });

const conflict = (code: string, message: string) =>
  new ConflictException({ error: 'Conflict', message, code });

/**
 * The versions a user sees: everything except versions an edit replaced. A posted entry is
 * current; a reversed one is either replaced (history only) or cancelled (shown as reversed).
 */
const NOT_REPLACED = sql`not exists (
  select 1 from journal_entries r
   where r.workspace_id = e.workspace_id and r.replaces_entry_id = e.id)`;

/**
 * Text search (FR-TX-008): a case-insensitive substring of the description, the note, the payee,
 * a category or its main category, or an account on the entry. The text is a bound parameter and
 * LIKE wildcards in it are escaped, so `50%` finds "50%" literally.
 */
function matchesText(text: string): SQL {
  const pattern = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return sql`(
    e.description ilike ${pattern} or e.note ilike ${pattern}
    or exists (
      select 1 from payees p
       where p.workspace_id = e.workspace_id and p.id = e.payee_id and p.name ilike ${pattern})
    or exists (
      select 1 from journal_lines l
        join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
        left join categories c on c.workspace_id = l.workspace_id and c.ledger_account_id = l.ledger_account_id
        left join categories pc on pc.workspace_id = c.workspace_id and pc.id = c.parent_id
       where l.workspace_id = e.workspace_id and l.entry_id = e.id
         and ((a.class in ('asset', 'liability') and a.name ilike ${pattern})
              or c.name ilike ${pattern} or pc.name ilike ${pattern})))`;
}

/** Rows read per query while exporting. */
const EXPORT_BATCH = 1000;

/** Fields a refund may change in place; anything financial means reverse and record again. */
const REFUND_EDITABLE = ['description', 'note', 'tagIds'] as const;

/** A ledger account on the other side of the account line, with its share of the amount. */
export interface Counterpart {
  ledgerId: string;
  amount: bigint;
}

/**
 * Income: Dr account · Cr category. Expense: Dr category (one line per split) · Cr account.
 * Transfer and card payment: Dr destination · Cr source (for a card, the debit reduces what is
 * owed). Counterpart amounts add up to the total, so the entry balances.
 */
export function linesFor(
  kind: TransactionKind,
  amount: bigint,
  account: string,
  counterparts: Counterpart[],
): LineInput[] {
  if (kind === 'income') {
    return [
      { accountId: account, amount },
      ...counterparts.map((c) => ({ accountId: c.ledgerId, amount: -c.amount })),
    ];
  }
  return [
    ...counterparts.map((c) => ({ accountId: c.ledgerId, amount: c.amount })),
    { accountId: account, amount: -amount },
  ];
}

/** Category and splits of a stored row: one category line, or a split of several. */
function categoryOf(r: Pick<Row, 'category_ids' | 'category_amounts'>) {
  const ids = r.category_ids ?? [];
  const amounts = r.category_amounts ?? [];
  return ids.length > 1
    ? {
        categoryId: null,
        splits: ids.map((categoryId, i) => ({ categoryId, amount: amounts[i]! })),
      }
    : { categoryId: ids[0] ?? null, splits: [] };
}

const sameSplits = (a: Shape['splits'], b: TransactionDetail['splits']) =>
  a.length === b.length &&
  a.every((l, i) => l.categoryId === b[i]!.categoryId && l.amount === BigInt(b[i]!.amount));

const isTransactionKind = (kind: string): kind is TransactionKind =>
  (transactionKinds as readonly string[]).includes(kind);

const toIso = (v: Date | string) => (v instanceof Date ? v : new Date(v)).toISOString();

const toDto = (r: Row): Transaction => ({
  id: r.id,
  kind: r.kind,
  date: r.date,
  amount: r.amount,
  accountId: r.account_id,
  toAccountId: r.to_account_id,
  ...categoryOf(r),
  description: r.description ?? '',
  note: r.note,
  payeeId: r.payee_id,
  tagIds: r.tag_ids,
  source: r.source,
  edited: r.edited,
  status: r.status,
  refundOfId: r.refund_of_entry_id,
  refundedAmount: r.refunded_amount,
  createdAt: toIso(r.created_at),
});

/** The list's filters (FR-TX-008), shared by the paged list and the CSV export. */
function filtersFor(query: TransactionExportQuery): SQL[] {
  const filters: SQL[] = [NOT_REPLACED];
  if (query.kind) {
    filters.push(
      sql`e.kind in (${sql.join(
        query.kind.map((k) => sql`${k}`),
        sql`, `,
      )})`,
    );
  }
  if (query.month) {
    const { start, next } = monthRange(query.month);
    filters.push(sql`e.entry_date >= ${start}::date and e.entry_date < ${next}::date`);
  }
  if (query.from) filters.push(sql`e.entry_date >= ${query.from}::date`);
  if (query.to) filters.push(sql`e.entry_date <= ${query.to}::date`);
  if (query.accountId) {
    filters.push(sql`exists (
        select 1 from journal_lines l
         where l.workspace_id = e.workspace_id and l.entry_id = e.id
           and l.ledger_account_id = ${query.accountId}::uuid)`);
  }
  if (query.categoryId) {
    filters.push(sql`exists (
        select 1 from journal_lines l
          join categories c on c.workspace_id = l.workspace_id and c.ledger_account_id = l.ledger_account_id
         where l.workspace_id = e.workspace_id and l.entry_id = e.id
           and (c.id = ${query.categoryId}::uuid or c.parent_id = ${query.categoryId}::uuid))`);
  }
  if (query.payeeId) filters.push(sql`e.payee_id = ${query.payeeId}::uuid`);
  if (query.tagId) {
    filters.push(sql`exists (
        select 1 from entry_tags et
         where et.workspace_id = e.workspace_id and et.entry_id = e.id
           and et.tag_id = ${query.tagId}::uuid)`);
  }
  if (query.q) filters.push(matchesText(query.q));
  return filters;
}

/** Keyset paging: entries after this one in newest-first order. */
const olderThan = (c: { date: string; createdAt: string; id: string }) =>
  sql`(e.entry_date, e.created_at, e.id) < (${c.date}::date, ${c.createdAt}::timestamptz, ${c.id}::uuid)`;

/**
 * Income, expense, transfers and card payments (FR-TX-001..003, FR-TX-006 edit, FR-TX-007).
 * Transfers and card payments never touch an income or expense account. Every write is one balanced
 * journal entry posted through LedgerService inside the caller's transaction, which also holds
 * the idempotency record and the audit event. Amounts never leave bigint.
 */
@Injectable()
export class TransactionsService {
  /**
   * The export row limit (MAX_EXPORT_ROWS, 20,000). An integration test lowers it on its own app
   * instance, so it can cross the limit with 51 rows instead of inserting 20,001; nothing else
   * changes it.
   */
  maxExportRows = MAX_EXPORT_ROWS;

  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, query: TransactionListQuery): Promise<TransactionPage> {
    const after = decodeEntryCursor(query.cursor);
    const filters = filtersFor(query);
    if (after) filters.push(olderThan(after));
    const rows = await this.rows(
      this.database.db,
      workspaceId,
      sql.join(filters, sql` and `),
      query.limit + 1,
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      transactions: page.map(toDto),
      nextCursor:
        rows.length > query.limit && last
          ? encodeEntryCursor(last.date, last.created_at_text, last.id)
          : null,
    };
  }

  /**
   * CSV export (FR-TX-011): every transaction matching the list's filters, newest first, with
   * names instead of ids, the split breakdown, payee, tags and source. Read in keyset batches;
   * more than `maxExportRows` is refused so one request stays quick. The export is audited
   * (row count only, never contents).
   */
  async exportCsv(
    workspaceId: string,
    actorUserId: string,
    query: TransactionExportQuery,
    requestId: string,
  ): Promise<{ csv: string; rows: number }> {
    const db = this.database.db;
    const filters = filtersFor(query);
    const found: Row[] = [];
    for (;;) {
      const last = found.at(-1);
      const where = last
        ? [...filters, olderThan({ date: last.date, createdAt: last.created_at_text, id: last.id })]
        : filters;
      const batch = await this.rows(db, workspaceId, sql.join(where, sql` and `), EXPORT_BATCH);
      found.push(...batch);
      if (found.length > this.maxExportRows) {
        throw new BadRequestException({
          message: `An export can hold up to ${this.maxExportRows} transactions. Choose a shorter period.`,
          code: 'export_too_large',
        });
      }
      if (batch.length < EXPORT_BATCH) break;
    }

    const [accountRows, categoryRows, payeeRows, tagRows] = await Promise.all([
      db
        .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
        .from(ledgerAccounts)
        .where(eq(ledgerAccounts.workspaceId, workspaceId)),
      db
        .select({ id: categories.id, name: categories.name, parentId: categories.parentId })
        .from(categories)
        .where(eq(categories.workspaceId, workspaceId)),
      db
        .select({ id: payees.id, name: payees.name })
        .from(payees)
        .where(eq(payees.workspaceId, workspaceId)),
      db
        .select({ id: tags.id, name: tags.name })
        .from(tags)
        .where(eq(tags.workspaceId, workspaceId)),
    ]);
    const names = (list: { id: string; name: string }[]) =>
      new Map(list.map((x) => [x.id, x.name]));
    const accountName = names(accountRows);
    const payeeName = names(payeeRows);
    const tagName = names(tagRows);
    const categoryById = new Map(categoryRows.map((c) => [c.id, c]));
    /** "Groceries", or "Groceries › Fish" for a subcategory, as in the app. */
    const categoryLabel = (id: string | null) => {
      const c = id ? categoryById.get(id) : undefined;
      if (!c) return '';
      const parent = c.parentId ? categoryById.get(c.parentId) : undefined;
      return parent ? `${parent.name} › ${c.name}` : c.name;
    };

    const lines = found.map((r) => {
      const { categoryId, splits } = categoryOf(r);
      return csvRow([
        r.date,
        r.kind,
        decimal(BigInt(r.amount)),
        accountName.get(r.account_id) ?? '',
        r.to_account_id ? (accountName.get(r.to_account_id) ?? '') : '',
        categoryLabel(categoryId),
        splits
          .map((l) => `${categoryLabel(l.categoryId)}: ${decimal(BigInt(l.amount))}`)
          .join('; '),
        r.description ?? '',
        r.note ?? '',
        r.payee_id ? (payeeName.get(r.payee_id) ?? '') : '',
        r.tag_ids
          .map((id) => tagName.get(id) ?? '')
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b))
          .join('; '),
        r.source,
        r.status,
        r.id,
        r.refund_of_entry_id ?? '',
      ]);
    });

    await this.audit.record({
      action: 'transactions.exported',
      actorUserId,
      workspaceId,
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { rows: found.length, format: 'csv' },
      requestId,
    });
    const header = transactionCsvColumns.join(',');
    return { csv: `${CSV_BOM}${[header, ...lines].join('\r\n')}\r\n`, rows: found.length };
  }

  /** The current version of a transaction, with its earlier versions if it was edited. */
  async get(
    workspaceId: string,
    entryId: string,
    db: Database = this.database.db,
  ): Promise<TransactionDetail> {
    const [row] = await this.rows(
      db,
      workspaceId,
      sql`e.id = ${entryId}::uuid and ${NOT_REPLACED}`,
      1,
    );
    if (!row) throw notFound();
    const chain = await db.execute<{ id: string; depth: number }>(sql`
      with recursive chain as (
        select replaces_entry_id as id, 1 as depth from journal_entries
         where workspace_id = ${workspaceId} and id = ${entryId}::uuid and replaces_entry_id is not null
        union all
        select e.replaces_entry_id, c.depth + 1 from journal_entries e
          join chain c on e.id = c.id
         where e.workspace_id = ${workspaceId} and e.replaces_entry_id is not null
      )
      select id, depth from chain order by depth`);
    const ids = chain.rows.map((r) => r.id);
    const versions = ids.length
      ? await this.rows(
          db,
          workspaceId,
          sql`e.id in (${sql.join(
            ids.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`,
          ids.length,
        )
      : [];
    const byId = new Map(versions.map((v) => [v.id, v]));
    const refunds =
      row.kind === 'expense'
        ? (
            await this.rows(
              db,
              workspaceId,
              sql`e.refund_of_entry_id = ${entryId}::uuid and e.status = 'posted'`,
              1000,
            )
          )
            .reverse()
            .map((r): RefundSummary => ({
              id: r.id,
              date: r.date,
              amount: r.amount,
              description: r.description ?? '',
            }))
        : [];
    return {
      ...toDto(row),
      refunds,
      history: ids.flatMap((id): TransactionVersion[] => {
        const v = byId.get(id);
        return v
          ? [
              {
                id: v.id,
                kind: v.kind,
                date: v.date,
                amount: v.amount,
                accountId: v.account_id,
                toAccountId: v.to_account_id,
                ...categoryOf(v),
                createdAt: toIso(v.created_at),
              },
            ]
          : [];
      }),
    };
  }

  async create(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    input: NewTransaction,
    requestId: string,
    recordedBy?: RecordedBy,
  ): Promise<TransactionDetail> {
    const shape: Shape = {
      ...input,
      categoryId: input.splits?.length ? null : (input.categoryId ?? null),
      splits: (input.splits ?? []).map((l) => ({
        categoryId: l.categoryId,
        amount: BigInt(l.amount),
      })),
      toAccountId: input.toAccountId ?? null,
      note: input.note || null,
      payeeId: input.payeeId ?? null,
      tagIds: input.tagIds ?? [],
    };
    this.assertDate(shape.date);
    const refs = await this.resolve(tx, workspaceId, shape, {});
    const { entry } = await this.ledger.post(tx, {
      workspaceId,
      actorUserId,
      entryDate: shape.date,
      kind: shape.kind,
      currency: 'BDT',
      lines: linesFor(shape.kind, shape.amount, refs.accountLedgerId, refs.counterparts),
      description: shape.description,
      note: shape.note,
      payeeId: shape.payeeId,
      source: input.source ?? 'manual',
    });
    await this.setTags(tx, workspaceId, entry.id, shape.tagIds);
    await this.audit.record(
      {
        action: 'transaction.created',
        actorUserId,
        workspaceId,
        targetType: 'transaction',
        targetId: entry.id,
        ...(recordedBy && { actorType: 'client' as const }),
        // Kind and source only: amounts and descriptions stay out of the audit trail.
        metadata: {
          kind: shape.kind,
          source: input.source ?? 'manual',
          ...(shape.splits.length ? { splitLines: shape.splits.length } : {}),
          ...(recordedBy && { clientId: recordedBy.clientId }),
        },
        requestId,
      },
      tx,
    );
    return this.get(workspaceId, entry.id, tx);
  }

  /**
   * Edit the current version. A financial change (kind, amount, date, accounts, category, splits)
   * reverses it and posts a linked replacement with a new id; anything else changes in place.
   */
  async update(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    entryId: string,
    input: UpdateTransaction,
    requestId: string,
  ): Promise<TransactionDetail> {
    const [locked] = await tx
      .select({
        status: journalEntries.status,
        kind: journalEntries.kind,
        source: journalEntries.source,
      })
      .from(journalEntries)
      .where(and(eq(journalEntries.workspaceId, workspaceId), eq(journalEntries.id, entryId)))
      .for('update');
    if (!locked || !isTransactionKind(locked.kind)) throw notFound();
    if (locked.status !== 'posted') throw await this.notCurrent(tx, workspaceId, entryId);
    const current = await this.get(workspaceId, entryId, tx);
    if (current.kind === 'refund') {
      return this.updateRefund(tx, workspaceId, actorUserId, current, input, requestId);
    }
    const kind = input.kind ?? current.kind;
    if (kind === 'refund') {
      throw fail(
        'invalid',
        'kind_change_not_allowed',
        'A refund is recorded from its expense.',
        'kind',
      );
    }
    const movement = isMovementKind(kind);
    if (movement !== isMovementKind(current.kind)) {
      throw fail(
        'invalid',
        'kind_change_not_allowed',
        'Income and expenses can’t become transfers or card payments, or the other way round. Record a new transaction instead.',
        'kind',
      );
    }
    const misplaced = movement
      ? input.categoryId !== undefined
        ? 'categoryId'
        : input.splits !== undefined
          ? 'splits'
          : input.payeeId
            ? 'payeeId'
            : null
      : input.toAccountId !== undefined
        ? 'toAccountId'
        : null;
    if (misplaced) {
      throw fail(
        'invalid',
        'field_not_allowed',
        movement
          ? 'Transfers and card payments have no category, splits or payee.'
          : 'Only transfers and card payments have a destination account.',
        misplaced,
      );
    }
    // A new category ends a split; new splits replace the category or the old breakdown.
    // Income has no splits: switching a split expense to income needs a category.
    const splits =
      movement || input.categoryId !== undefined || (kind === 'income' && !input.splits)
        ? []
        : input.splits
          ? input.splits.map((l) => ({ categoryId: l.categoryId, amount: BigInt(l.amount) }))
          : current.splits.map((l) => ({ categoryId: l.categoryId, amount: BigInt(l.amount) }));
    const next: Shape = {
      kind,
      amount: input.amount !== undefined ? BigInt(input.amount) : BigInt(current.amount),
      date: input.date ?? current.date,
      accountId: input.accountId ?? current.accountId,
      toAccountId: movement ? (input.toAccountId ?? current.toAccountId) : null,
      categoryId: movement || splits.length ? null : (input.categoryId ?? current.categoryId),
      splits,
      description: input.description ?? current.description,
      note: input.note !== undefined ? input.note || null : current.note,
      payeeId: input.payeeId !== undefined ? input.payeeId : current.payeeId,
      tagIds: input.tagIds ?? current.tagIds,
    };
    const financial = FINANCIAL_FIELDS.filter((f) =>
      f === 'amount'
        ? next.amount !== BigInt(current.amount)
        : f === 'splits'
          ? !sameSplits(next.splits, current.splits)
          : next[f] !== current[f],
    );
    const fields = (Object.keys(input) as (keyof UpdateTransaction)[]).filter((f) =>
      f === 'amount' || f === 'splits' ? financial.includes(f) : true,
    );
    const kept: Kept = {
      accountId: current.accountId,
      toAccountId: current.toAccountId,
      categoryIds: current.categoryId
        ? [current.categoryId]
        : current.splits.map((l) => l.categoryId),
      payeeId: current.payeeId,
      tagIds: current.tagIds,
    };

    if (financial.length) {
      // A bill counts its payments; changing one would silently change what the bill shows.
      if (locked.source === 'bill') {
        throw conflict(
          'bill_payment_locked',
          'This is a bill payment. Reverse it and record the payment again to change its amount, date, account or category.',
        );
      }
      if (current.refunds.length) {
        throw conflict(
          'has_refunds',
          'This expense has refunds. Reverse them before changing its amount, date, account or category.',
        );
      }
      if (input.date !== undefined && input.date !== current.date) this.assertDate(next.date);
      const refs = await this.resolve(tx, workspaceId, next, kept, current);
      const { replacement } = await this.ledger.correct(tx, entryId, {
        workspaceId,
        actorUserId,
        entryDate: next.date,
        kind: next.kind,
        currency: 'BDT',
        lines: linesFor(next.kind, next.amount, refs.accountLedgerId, refs.counterparts),
        description: next.description,
        note: next.note,
        payeeId: next.payeeId,
        source: locked.source,
        allowArchivedAccountIds: refs.keptLedgerIds,
      });
      await this.setTags(tx, workspaceId, replacement.entry.id, next.tagIds);
      await this.audit.record(
        {
          action: 'transaction.edited',
          actorUserId,
          workspaceId,
          targetType: 'transaction',
          targetId: replacement.entry.id,
          metadata: { replaces: entryId, fields },
          requestId,
        },
        tx,
      );
      return this.get(workspaceId, replacement.entry.id, tx);
    }

    // Nothing financial changes, so a card payment is not checked against what the card owes
    // now: the payment itself is already in that balance (it would refuse almost every edit).
    await this.resolve(tx, workspaceId, next, kept, current, false);
    await tx
      .update(journalEntries)
      .set({ description: next.description, note: next.note, payeeId: next.payeeId })
      .where(and(eq(journalEntries.workspaceId, workspaceId), eq(journalEntries.id, entryId)));
    if (input.tagIds !== undefined) {
      await tx
        .delete(entryTags)
        .where(and(eq(entryTags.workspaceId, workspaceId), eq(entryTags.entryId, entryId)));
      await this.setTags(tx, workspaceId, entryId, next.tagIds);
    }
    await this.audit.record(
      {
        action: 'transaction.updated',
        actorUserId,
        workspaceId,
        targetType: 'transaction',
        targetId: entryId,
        metadata: { fields },
        requestId,
      },
      tx,
    );
    return this.get(workspaceId, entryId, tx);
  }

  /**
   * Refund an unsplit expense (FR-TX-005): Dr the expense's account · Cr its category, linked
   * to it. The expense is locked so concurrent refunds can't together exceed it.
   */
  async refund(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    entryId: string,
    input: CreateRefund,
    requestId: string,
  ): Promise<TransactionDetail> {
    const [locked] = await tx
      .select({ status: journalEntries.status, kind: journalEntries.kind })
      .from(journalEntries)
      .where(and(eq(journalEntries.workspaceId, workspaceId), eq(journalEntries.id, entryId)))
      .for('update');
    if (!locked || !isTransactionKind(locked.kind)) throw notFound();
    if (locked.status !== 'posted') throw await this.notCurrent(tx, workspaceId, entryId);
    const original = await this.get(workspaceId, entryId, tx);
    if (original.kind !== 'expense') {
      throw fail('invalid', 'not_refundable', 'Only expenses can be refunded.');
    }
    if (original.source === 'bill') {
      throw fail(
        'invalid',
        'bill_payment_not_refundable',
        'A bill payment can’t be refunded. Reverse it instead; the bill reopens.',
      );
    }
    if (original.splits.length) {
      throw fail(
        'invalid',
        'split_not_refundable',
        'A split expense can’t be refunded. Record the refund as income instead.',
      );
    }
    const amount = BigInt(input.amount);
    this.assertDate(input.date);
    if (input.date < original.date) {
      throw fail(
        'invalid',
        'before_original',
        'A refund can’t be dated before its expense.',
        'date',
      );
    }
    const remaining = BigInt(original.amount) - BigInt(original.refundedAmount);
    if (amount > remaining) {
      throw fail(
        'invalid',
        'exceeds_refundable',
        remaining > 0n
          ? 'Refunds can’t add up to more than the expense.'
          : 'This expense is already fully refunded.',
        'amount',
      );
    }
    const tagIds = input.tagIds ?? [];
    await this.assertTags(tx, workspaceId, tagIds, []);
    const [category] = await tx
      .select({ ledgerAccountId: categories.ledgerAccountId })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, original.categoryId!)));
    if (!category) throw notFound();
    const { entry } = await this.ledger.post(tx, {
      workspaceId,
      actorUserId,
      entryDate: input.date,
      kind: 'refund',
      currency: 'BDT',
      lines: linesFor('income', amount, original.accountId, [
        { ledgerId: category.ledgerAccountId, amount },
      ]),
      description: input.description,
      note: input.note || null,
      payeeId: original.payeeId,
      refundOfEntryId: entryId,
      // The refund mirrors the expense: its account and category stay usable if archived.
      allowArchivedAccountIds: [original.accountId, category.ledgerAccountId],
    });
    await this.setTags(tx, workspaceId, entry.id, tagIds);
    await this.audit.record(
      {
        action: 'transaction.refunded',
        actorUserId,
        workspaceId,
        targetType: 'transaction',
        targetId: entry.id,
        metadata: { refundOf: entryId, source: 'manual' },
        requestId,
      },
      tx,
    );
    return this.get(workspaceId, entry.id, tx);
  }

  /**
   * Reverse (cancel) the current version (FR-TX-006): a mirror entry on the same date removes
   * its effect, and it stays visible as reversed. An expense with active refunds can't be
   * reversed until they are.
   */
  async reverse(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    entryId: string,
    requestId: string,
  ): Promise<TransactionDetail> {
    const [locked] = await tx
      .select({ status: journalEntries.status, kind: journalEntries.kind })
      .from(journalEntries)
      .where(and(eq(journalEntries.workspaceId, workspaceId), eq(journalEntries.id, entryId)))
      .for('update');
    if (!locked || !isTransactionKind(locked.kind)) throw notFound();
    if (locked.status !== 'posted') throw await this.notCurrent(tx, workspaceId, entryId);
    const current = await this.get(workspaceId, entryId, tx);
    if (current.refunds.length) {
      throw conflict('has_refunds', 'This expense has refunds. Reverse them first.');
    }
    await this.ledger.reverse(tx, { workspaceId, entryId, actorUserId });
    await this.audit.record(
      {
        action: 'transaction.reversed',
        actorUserId,
        workspaceId,
        targetType: 'transaction',
        targetId: entryId,
        metadata: { kind: current.kind },
        requestId,
      },
      tx,
    );
    return this.get(workspaceId, entryId, tx);
  }

  /** A refund changes only its description, note and tags, in place. */
  private async updateRefund(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    current: TransactionDetail,
    input: UpdateTransaction,
    requestId: string,
  ): Promise<TransactionDetail> {
    const fields = Object.keys(input) as (keyof UpdateTransaction)[];
    const other = fields.find((f) => !(REFUND_EDITABLE as readonly string[]).includes(f));
    if (other) {
      throw fail(
        'invalid',
        'refund_not_editable',
        'Only a refund’s description, notes and tags can change. To fix anything else, reverse it and record a new refund.',
        other,
      );
    }
    if (input.tagIds !== undefined) {
      await this.assertTags(tx, workspaceId, input.tagIds, current.tagIds);
    }
    await tx
      .update(journalEntries)
      .set({
        description: input.description ?? current.description,
        note: input.note !== undefined ? input.note || null : current.note,
      })
      .where(and(eq(journalEntries.workspaceId, workspaceId), eq(journalEntries.id, current.id)));
    if (input.tagIds !== undefined) {
      await tx
        .delete(entryTags)
        .where(and(eq(entryTags.workspaceId, workspaceId), eq(entryTags.entryId, current.id)));
      await this.setTags(tx, workspaceId, current.id, input.tagIds);
    }
    await this.audit.record(
      {
        action: 'transaction.updated',
        actorUserId,
        workspaceId,
        targetType: 'transaction',
        targetId: current.id,
        metadata: { fields },
        requestId,
      },
      tx,
    );
    return this.get(workspaceId, current.id, tx);
  }

  /** Why a non-posted entry can't change: an edit replaced it, or it was reversed. */
  private async notCurrent(tx: Database, workspaceId: string, entryId: string) {
    const [replacement] = await tx
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.workspaceId, workspaceId),
          eq(journalEntries.replacesEntryId, entryId),
        ),
      );
    return replacement
      ? conflict(
          'transaction_replaced',
          'This transaction was edited since you opened it. Open the latest version.',
        )
      : conflict('transaction_reversed', 'This transaction was reversed.');
  }

  private assertDate(date: string) {
    if (date > todayInDhaka()) {
      throw fail('invalid', 'future_date', 'The date can’t be in the future.', 'date');
    }
  }

  /**
   * Check every reference belongs to the workspace and fits the kind: user accounts, a category
   * of the same kind, a payee, tags. Archived ones are refused unless the current version
   * already uses them. Another workspace's id looks exactly like a missing one.
   * `replacing` is the version an edit reverses: its card payment no longer counts.
   */
  private async resolve(
    tx: Database,
    workspaceId: string,
    shape: Shape,
    kept: Kept,
    replacing?: TransactionDetail,
    /** False when only descriptive fields change: the posted amount stays as it is. */
    checkOwed = true,
  ) {
    const account = await this.account(tx, workspaceId, shape.accountId, 'accountId', kept);
    let counterparts: Counterpart[];
    const keptLedgerIds = kept.accountId === account.id ? [account.id] : [];

    if (isMovementKind(shape.kind)) {
      const to = await this.account(tx, workspaceId, shape.toAccountId!, 'toAccountId', kept);
      if (to.id === account.id) {
        throw fail('invalid', 'same_account', 'Choose two different accounts.', 'toAccountId');
      }
      if (isLiabilityType(account.type)) {
        throw fail(
          'invalid',
          'source_not_asset',
          'Money can only come from a cash, bank, wallet, savings or other asset account.',
          'accountId',
        );
      }
      if (shape.kind === 'transfer' && isLiabilityType(to.type)) {
        throw fail(
          'invalid',
          'destination_not_asset',
          to.type === 'credit_card'
            ? 'To pay a credit card, record a card payment.'
            : 'Transfers move money between cash, bank, wallet, savings and other asset accounts.',
          'toAccountId',
        );
      }
      if (shape.kind === 'card_payment') {
        if (to.type !== 'credit_card') {
          throw fail('invalid', 'not_a_card', 'Choose a credit card account.', 'toAccountId');
        }
        if (checkOwed) await this.assertWithinOwed(tx, workspaceId, to.id, shape.amount, replacing);
      }
      if (kept.toAccountId === to.id) keptLedgerIds.push(to.id);
      counterparts = [{ ledgerId: to.id, amount: shape.amount }];
    } else if (shape.splits.length) {
      this.assertSplits(shape);
      counterparts = [];
      for (const [i, line] of shape.splits.entries()) {
        const ledgerId = await this.category(
          tx,
          workspaceId,
          line.categoryId,
          shape.kind,
          `splits.${i}.categoryId`,
          kept,
          keptLedgerIds,
        );
        counterparts.push({ ledgerId, amount: line.amount });
      }
    } else {
      if (!shape.categoryId) {
        throw fail('invalid', 'category_required', 'Choose a category.', 'categoryId');
      }
      const ledgerId = await this.category(
        tx,
        workspaceId,
        shape.categoryId,
        shape.kind,
        'categoryId',
        kept,
        keptLedgerIds,
      );
      counterparts = [{ ledgerId, amount: shape.amount }];
    }

    if (shape.payeeId) {
      const [payee] = await tx
        .select({ archivedAt: payees.archivedAt })
        .from(payees)
        .where(and(eq(payees.workspaceId, workspaceId), eq(payees.id, shape.payeeId)));
      if (!payee) throw fail('not_found', 'payee_not_found', 'Payee not found.', 'payeeId');
      if (payee.archivedAt && kept.payeeId !== shape.payeeId) {
        throw fail('archived', 'payee_archived', 'This payee is archived.', 'payeeId');
      }
    }

    await this.assertTags(tx, workspaceId, shape.tagIds, kept.tagIds ?? []);

    return { accountLedgerId: account.id, counterparts, keptLedgerIds };
  }

  /** Tags of the workspace: active, or already on the current version. */
  private async assertTags(tx: Database, workspaceId: string, tagIds: string[], kept: string[]) {
    if (!tagIds.length) return;
    const found = await tx
      .select({ id: tags.id, archivedAt: tags.archivedAt })
      .from(tags)
      .where(and(eq(tags.workspaceId, workspaceId), inArray(tags.id, tagIds)));
    if (found.length !== tagIds.length) {
      throw fail('not_found', 'tag_not_found', 'Tag not found.', 'tagIds');
    }
    if (found.some((t) => t.archivedAt && !kept.includes(t.id))) {
      throw fail('archived', 'tag_archived', 'A chosen tag is archived.', 'tagIds');
    }
  }

  /**
   * A split is an expense with 2–10 lines, each a different category, adding up exactly to the
   * total (FR-TX-004). The contract checks a request on its own; this checks the version an
   * edit would produce, e.g. a new amount with the old breakdown.
   */
  private assertSplits(shape: Shape) {
    if (shape.kind !== 'expense') {
      throw fail('invalid', 'splits_expense_only', 'Only expenses can be split.', 'splits');
    }
    const n = shape.splits.length;
    if (n < MIN_SPLIT_LINES || n > MAX_SPLIT_LINES) {
      throw fail(
        'invalid',
        'split_line_count',
        `Use ${MIN_SPLIT_LINES} to ${MAX_SPLIT_LINES} categories.`,
        'splits',
      );
    }
    if (new Set(shape.splits.map((l) => l.categoryId)).size !== n) {
      throw fail(
        'invalid',
        'split_duplicate_category',
        'Each category can be used once.',
        'splits',
      );
    }
    const total = shape.splits.reduce((sum, l) => sum + l.amount, 0n);
    if (shape.splits.some((l) => l.amount <= 0n) || total !== shape.amount) {
      throw fail(
        'invalid',
        'split_total_mismatch',
        'The split amounts must add up to the total.',
        'splits',
      );
    }
  }

  /** A category of the workspace that fits the kind: active, or kept from the current version. */
  private async category(
    tx: Database,
    workspaceId: string,
    id: string,
    kind: TransactionKind,
    path: string,
    kept: Kept,
    keptLedgerIds: string[],
  ) {
    const [category] = await tx
      .select({
        kind: categories.kind,
        ledgerAccountId: categories.ledgerAccountId,
        archivedAt: categories.archivedAt,
      })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, id)));
    if (!category) throw fail('not_found', 'category_not_found', 'Category not found.', path);
    if (category.kind !== kind) {
      throw fail('invalid', 'category_kind_mismatch', `Choose an ${kind} category.`, path);
    }
    const isKept = kept.categoryIds?.includes(id) ?? false;
    if (category.archivedAt && !isKept) {
      throw fail('archived', 'category_archived', 'This category is archived.', path);
    }
    if (isKept) keptLedgerIds.push(category.ledgerAccountId);
    return category.ledgerAccountId;
  }

  /** One of the user's own accounts (never an internal ledger account), active or kept. */
  private async account(
    tx: Database,
    workspaceId: string,
    id: string,
    path: 'accountId' | 'toAccountId',
    kept: Kept,
  ) {
    const [row] = await tx
      .select({
        id: ledgerAccounts.id,
        subtype: ledgerAccounts.subtype,
        archivedAt: ledgerAccounts.archivedAt,
      })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, id),
          inArray(ledgerAccounts.subtype, [...accountTypes]),
        ),
      );
    if (!row) throw fail('not_found', 'account_not_found', 'Account not found.', path);
    if (row.archivedAt && kept.accountId !== row.id && kept.toAccountId !== row.id) {
      throw fail('archived', 'account_archived', 'This account is archived.', path);
    }
    return { id: row.id, type: row.subtype as AccountType };
  }

  /**
   * A card payment can't be more than the card owes (FR-TX-003). The card's row is locked so
   * two payments at once can't both pass. An edited payment's old amount no longer counts.
   */
  private async assertWithinOwed(
    tx: Database,
    workspaceId: string,
    cardId: string,
    amount: bigint,
    replacing?: TransactionDetail,
  ) {
    await tx
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.workspaceId, workspaceId), eq(ledgerAccounts.id, cardId)))
      .for('update');
    const balance = (await this.ledger.balances(workspaceId, [cardId], tx)).get(cardId) ?? 0n;
    // Liabilities are credit-balance accounts: what is owed is the negated ledger balance.
    let owed = -balance;
    if (replacing?.kind === 'card_payment' && replacing.toAccountId === cardId) {
      owed += BigInt(replacing.amount);
    }
    if (amount > owed) {
      throw fail(
        'invalid',
        'exceeds_card_balance',
        owed > 0n
          ? 'A card payment can’t be more than the card owes.'
          : 'This card owes nothing right now.',
        'amount',
      );
    }
  }

  private async setTags(tx: Database, workspaceId: string, entryId: string, tagIds: string[]) {
    if (!tagIds.length) return;
    await tx.insert(entryTags).values(tagIds.map((tagId) => ({ workspaceId, entryId, tagId })));
  }

  /**
   * Entries as domain rows. Income/expense: the account line (asset or liability) gives the
   * account and the amount; the category lines give the category, or the split breakdown. Transfers and card payments:
   * the credited account line is the source, the debited one the destination.
   */
  private async rows(db: Database, workspaceId: string, where: SQL, limit: number): Promise<Row[]> {
    const result = await db.execute<Row>(sql`
      select e.id, e.entry_date::text as date, e.kind, e.status, e.description, e.note,
             e.payee_id, e.source, e.replaces_entry_id is not null as edited,
             e.refund_of_entry_id, coalesce(rf.total, 0)::text as refunded_amount,
             e.created_at, e.created_at::text as created_at_text,
             acct.ledger_account_id as account_id, dest.ledger_account_id as to_account_id,
             abs(acct.amount)::text as amount,
             cat.ids as category_ids, cat.amounts as category_amounts,
             coalesce(tg.ids, '{}') as tag_ids
        from journal_entries e
        join lateral (
          select l.ledger_account_id, l.amount
            from journal_lines l
            join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
           where l.workspace_id = e.workspace_id and l.entry_id = e.id
             and a.class in ('asset', 'liability')
             and (e.kind in ('income', 'expense', 'refund') or l.amount < 0)
           order by l.line_no limit 1
        ) acct on true
        left join lateral (
          select l.ledger_account_id
            from journal_lines l
            join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
           where e.kind in ('transfer', 'card_payment')
             and l.workspace_id = e.workspace_id and l.entry_id = e.id
             and a.class in ('asset', 'liability') and l.amount > 0
           order by l.line_no limit 1
        ) dest on true
        left join lateral (
          select array_agg(c.id::text order by l.line_no) as ids,
                 array_agg(abs(l.amount)::text order by l.line_no) as amounts
            from journal_lines l
            join categories c on c.workspace_id = l.workspace_id and c.ledger_account_id = l.ledger_account_id
           where l.workspace_id = e.workspace_id and l.entry_id = e.id
        ) cat on true
        left join lateral (
          select sum(l.amount) as total
            from journal_entries r
            join journal_lines l on l.workspace_id = r.workspace_id and l.entry_id = r.id
            join ledger_accounts a on a.workspace_id = l.workspace_id and a.id = l.ledger_account_id
           where e.kind = 'expense'
             and r.workspace_id = e.workspace_id and r.refund_of_entry_id = e.id
             and r.status = 'posted' and a.class in ('asset', 'liability')
        ) rf on true
        left join lateral (
          select array_agg(et.tag_id::text order by et.tag_id) as ids
            from entry_tags et
           where et.workspace_id = e.workspace_id and et.entry_id = e.id
        ) tg on true
       where e.workspace_id = ${workspaceId}
         and e.kind in ('income', 'expense', 'transfer', 'card_payment', 'refund')
         and ${where}
       order by e.entry_date desc, e.created_at desc, e.id desc
       limit ${limit}`);
    return result.rows;
  }
}
