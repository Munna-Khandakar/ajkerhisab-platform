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
  RECURRING_DAYS_BACK,
  RECURRING_DUE_CAP,
  RECURRING_YEARS_AHEAD,
  type CreateRecurring,
  type Occurrence,
  type OccurrenceList,
  type RecordOccurrence,
  type RecordOccurrenceResult,
  type RecurringList,
  type RecurringTemplate,
  type SkipOccurrence,
  type UpdateRecurring,
} from '@ajkerhisab/contracts';
import {
  and,
  categories,
  desc,
  eq,
  inArray,
  isNull,
  ledgerAccounts,
  payees,
  recurringOccurrences,
  recurringTemplates,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { addDays, todayInDhaka } from '../../common/dates.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import {
  anchorOf,
  dueCount,
  firstOnOrAfter,
  nextOccurrence,
  upcoming,
} from '../../common/schedule.js';

type TemplateRow = typeof recurringTemplates.$inferSelect;

const notFound = () =>
  new NotFoundException({
    message: 'Recurring transaction not found.',
    code: 'recurring_not_found',
  });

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

/**
 * Recurring income and expense templates (FR-REC-001..003). Nothing posts by itself: the user
 * records or skips the oldest due occurrence, and only then does `next_date` move on. Recording
 * goes through TransactionsService (same validation and ledger rules as a manual transaction,
 * `source: recurring`) in the caller's transaction with its idempotency record; the occurrence
 * row's unique (template, date) makes a second recording of the same date impossible even
 * without a key. Audit events carry dates, never amounts or names.
 */
@Injectable()
export class RecurringService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly transactions: TransactionsService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string): Promise<RecurringList> {
    const rows = await this.database.db
      .select()
      .from(recurringTemplates)
      .where(
        and(eq(recurringTemplates.workspaceId, workspaceId), isNull(recurringTemplates.archivedAt)),
      );
    const today = todayInDhaka();
    const templates = rows.map((r) => this.toDto(r, today));
    const rank = (t: RecurringTemplate) => (t.due ? 0 : t.status === 'active' ? 1 : 2);
    templates.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        a.nextDate.localeCompare(b.nextDate) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
    return { templates };
  }

  async get(
    workspaceId: string,
    id: string,
    db: Database = this.database.db,
  ): Promise<RecurringTemplate> {
    return this.toDto(await this.find(db, workspaceId, id), todayInDhaka());
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    input: CreateRecurring,
    requestId: string,
  ): Promise<RecurringTemplate> {
    this.assertScheduleDate(input.startDate, 'startDate');
    return this.database.db.transaction(async (tx) => {
      await this.assertAccount(tx, workspaceId, input.accountId);
      await this.assertCategory(tx, workspaceId, input.categoryId, input.kind);
      if (input.payeeId) await this.assertPayee(tx, workspaceId, input.payeeId);
      const [row] = await tx
        .insert(recurringTemplates)
        .values({
          workspaceId,
          name: input.name,
          kind: input.kind,
          amount: BigInt(input.amount),
          accountId: input.accountId,
          categoryId: input.categoryId,
          payeeId: input.payeeId ?? null,
          frequency: input.frequency,
          interval: input.interval,
          anchorDay: anchorOf(input.startDate),
          nextDate: input.startDate,
          createdByUserId: actorUserId,
        })
        .returning();
      await this.auditEvent(tx, 'recurring.created', workspaceId, actorUserId, row!.id, requestId, {
        kind: input.kind,
        frequency: input.frequency,
      });
      return this.toDto(row!, todayInDhaka());
    });
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    id: string,
    input: UpdateRecurring,
    requestId: string,
  ): Promise<RecurringTemplate> {
    return this.database.db.transaction(async (tx) => {
      const current = await this.find(tx, workspaceId, id, true);
      const today = todayInDhaka();
      if (input.accountId && input.accountId !== current.accountId) {
        await this.assertAccount(tx, workspaceId, input.accountId);
      }
      if (input.categoryId && input.categoryId !== current.categoryId) {
        await this.assertCategory(tx, workspaceId, input.categoryId, current.kind);
      }
      if (input.payeeId && input.payeeId !== current.payeeId) {
        await this.assertPayee(tx, workspaceId, input.payeeId);
      }

      let nextDate = current.nextDate;
      let anchorDay = current.anchorDay;
      if (input.nextDate !== undefined && input.nextDate !== current.nextDate) {
        this.assertScheduleDate(input.nextDate, 'nextDate');
        const [last] = await tx
          .select({ date: recurringOccurrences.occurrenceDate })
          .from(recurringOccurrences)
          .where(
            and(
              eq(recurringOccurrences.workspaceId, workspaceId),
              eq(recurringOccurrences.templateId, id),
            ),
          )
          .orderBy(desc(recurringOccurrences.occurrenceDate))
          .limit(1);
        if (last && input.nextDate <= last.date) {
          throw fail(
            'invalid',
            'next_date_before_last',
            'Choose a date after the last recorded or skipped occurrence.',
            'nextDate',
          );
        }
        nextDate = input.nextDate;
      }
      // Re-anchor when the user picks a new next date, or when a weekly template becomes
      // monthly or yearly (a weekly anchor means nothing for months). Monthly ↔ yearly keeps the
      // anchor, so a 31st stays the 31st after a clamped 28 February (FR-REC-002).
      if (
        nextDate !== current.nextDate ||
        (input.frequency && input.frequency !== current.frequency && current.frequency === 'weekly')
      ) {
        anchorDay = anchorOf(nextDate);
      }
      const frequency = input.frequency ?? current.frequency;
      const interval = input.interval ?? current.interval;
      const status = input.status ?? current.status;
      // Resuming skips what fell due while paused: the next date jumps to today or later.
      if (current.status === 'paused' && status === 'active' && nextDate < today) {
        nextDate = firstOnOrAfter(nextDate, today, { frequency, interval, anchorDay });
      }

      const [row] = await tx
        .update(recurringTemplates)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.amount !== undefined ? { amount: BigInt(input.amount) } : {}),
          ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.payeeId !== undefined ? { payeeId: input.payeeId } : {}),
          frequency,
          interval,
          anchorDay,
          nextDate,
          status,
        })
        .where(and(eq(recurringTemplates.workspaceId, workspaceId), eq(recurringTemplates.id, id)))
        .returning();
      const action =
        status !== current.status
          ? status === 'paused'
            ? 'recurring.paused'
            : 'recurring.resumed'
          : 'recurring.updated';
      await this.auditEvent(tx, action, workspaceId, actorUserId, id, requestId, {
        changed: Object.keys(input).filter((k) => k !== 'status'),
      });
      return this.toDto(row!, today);
    });
  }

  /** Hide the template; transactions already recorded from it stay as they are. */
  async remove(workspaceId: string, actorUserId: string, id: string, requestId: string) {
    await this.database.db.transaction(async (tx) => {
      await this.find(tx, workspaceId, id, true);
      await tx
        .update(recurringTemplates)
        .set({ archivedAt: new Date() })
        .where(and(eq(recurringTemplates.workspaceId, workspaceId), eq(recurringTemplates.id, id)));
      await this.auditEvent(tx, 'recurring.deleted', workspaceId, actorUserId, id, requestId, {});
    });
  }

  /** Record the oldest due occurrence as a transaction, in the caller's transaction. */
  async recordOccurrence(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    id: string,
    input: RecordOccurrence,
    requestId: string,
  ): Promise<RecordOccurrenceResult> {
    const template = await this.lockDue(tx, workspaceId, id, input.occurrenceDate);
    const transaction = await this.transactions.create(
      tx,
      workspaceId,
      actorUserId,
      {
        kind: template.kind,
        amount: input.amount ? BigInt(input.amount) : template.amount,
        date: input.date ?? input.occurrenceDate,
        accountId: template.accountId,
        categoryId: template.categoryId,
        payeeId: template.payeeId,
        description: template.name,
        ...(input.note ? { note: input.note } : {}),
        source: 'recurring',
      },
      requestId,
    );
    const row = await this.advance(tx, template, 'recorded', transaction.id, actorUserId);
    await this.auditEvent(tx, 'recurring.recorded', workspaceId, actorUserId, id, requestId, {
      occurrenceDate: input.occurrenceDate,
    });
    return { template: this.toDto(row, todayInDhaka()), transactionId: transaction.id };
  }

  /** Skip the oldest due occurrence: nothing is recorded and the next date moves on. */
  async skipOccurrence(
    workspaceId: string,
    actorUserId: string,
    id: string,
    input: SkipOccurrence,
    requestId: string,
  ): Promise<RecurringTemplate> {
    return this.database.db.transaction(async (tx) => {
      const template = await this.lockDue(tx, workspaceId, id, input.occurrenceDate);
      const row = await this.advance(tx, template, 'skipped', null, actorUserId);
      await this.auditEvent(tx, 'recurring.skipped', workspaceId, actorUserId, id, requestId, {
        occurrenceDate: input.occurrenceDate,
      });
      return this.toDto(row, todayInDhaka());
    });
  }

  /** Recorded and skipped occurrences, newest first, with each transaction's current version. */
  async occurrences(workspaceId: string, id: string): Promise<OccurrenceList> {
    const db = this.database.db;
    await this.find(db, workspaceId, id);
    // An edited transaction is replaced by a new version; follow the chain to the latest one.
    const { rows } = await db.execute<{
      id: string;
      occurrence_date: string;
      status: 'recorded' | 'skipped';
      created_at: Date | string;
      entry_id: string | null;
      entry_date: string | null;
      entry_status: 'posted' | 'reversed' | null;
      amount: string | null;
    }>(sql`
      with recursive occ as (
        select o.id, o.occurrence_date, o.status, o.created_at, o.entry_id
          from recurring_occurrences o
         where o.workspace_id = ${workspaceId}::uuid and o.template_id = ${id}::uuid
         order by o.occurrence_date desc
         limit 60
      ), chain as (
        select occ.id as occ_id, e.id, 0 as depth
          from occ join journal_entries e
            on e.workspace_id = ${workspaceId}::uuid and e.id = occ.entry_id
        union all
        select chain.occ_id, e.id, chain.depth + 1
          from chain join journal_entries e
            on e.workspace_id = ${workspaceId}::uuid and e.replaces_entry_id = chain.id
         where chain.depth < 50
      ), latest as (
        select distinct on (occ_id) occ_id, id from chain order by occ_id, depth desc
      )
      select occ.id, occ.occurrence_date::text, occ.status, occ.created_at,
             e.id as entry_id, e.entry_date::text as entry_date, e.status as entry_status,
             (select sum(l.amount)::text from journal_lines l
               where l.workspace_id = e.workspace_id and l.entry_id = e.id and l.amount > 0)
               as amount
        from occ
        left join latest on latest.occ_id = occ.id
        left join journal_entries e on e.workspace_id = ${workspaceId}::uuid and e.id = latest.id
       order by occ.occurrence_date desc`);
    const list: Occurrence[] = rows.map((r) => ({
      id: r.id,
      occurrenceDate: r.occurrence_date,
      status: r.status,
      transaction:
        r.entry_id && r.entry_date && r.entry_status && r.amount
          ? { id: r.entry_id, date: r.entry_date, amount: r.amount, status: r.entry_status }
          : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
    return { occurrences: list };
  }

  /**
   * Lock the template and check `occurrenceDate` is its oldest due occurrence. A retry of an
   * occurrence already handled finds the next date moved on: 409 `occurrence_not_next`.
   */
  private async lockDue(tx: Database, workspaceId: string, id: string, occurrenceDate: string) {
    const template = await this.find(tx, workspaceId, id, true);
    if (template.status !== 'active') {
      throw fail('archived', 'recurring_paused', 'Resume this recurring transaction first.');
    }
    if (occurrenceDate !== template.nextDate) {
      throw new ConflictException({
        message: 'This occurrence was already recorded or skipped, or isn’t the next one.',
        code: 'occurrence_not_next',
      });
    }
    if (occurrenceDate > todayInDhaka()) {
      throw fail('archived', 'occurrence_not_due', 'This occurrence isn’t due yet.');
    }
    return template;
  }

  private async advance(
    tx: Database,
    template: TemplateRow,
    status: 'recorded' | 'skipped',
    entryId: string | null,
    actorUserId: string,
  ) {
    await tx.insert(recurringOccurrences).values({
      workspaceId: template.workspaceId,
      templateId: template.id,
      occurrenceDate: template.nextDate,
      status,
      entryId,
      createdByUserId: actorUserId,
    });
    const [row] = await tx
      .update(recurringTemplates)
      .set({ nextDate: nextOccurrence(template.nextDate, template) })
      .where(
        and(
          eq(recurringTemplates.workspaceId, template.workspaceId),
          eq(recurringTemplates.id, template.id),
        ),
      )
      .returning();
    return row!;
  }

  private async find(db: Database, workspaceId: string, id: string, lock = false) {
    const query = db
      .select()
      .from(recurringTemplates)
      .where(
        and(
          eq(recurringTemplates.workspaceId, workspaceId),
          eq(recurringTemplates.id, id),
          isNull(recurringTemplates.archivedAt),
        ),
      );
    const [row] = lock ? await query.for('update') : await query;
    if (!row) throw notFound();
    return row;
  }

  /** A first or next date: up to a year back (to catch up) and two years ahead. */
  private assertScheduleDate(date: string, path: 'startDate' | 'nextDate') {
    const today = todayInDhaka();
    if (date < addDays(today, -RECURRING_DAYS_BACK)) {
      throw fail('invalid', 'date_too_early', 'Choose a date within the last year.', path);
    }
    const latest = `${Number(today.slice(0, 4)) + RECURRING_YEARS_AHEAD}${today.slice(4)}`;
    if (date > latest) {
      throw fail('invalid', 'date_too_far', 'Choose a date within the next two years.', path);
    }
  }

  private async assertAccount(db: Database, workspaceId: string, id: string) {
    const [row] = await db
      .select({ archivedAt: ledgerAccounts.archivedAt })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, workspaceId),
          eq(ledgerAccounts.id, id),
          inArray(ledgerAccounts.subtype, [...accountTypes]),
        ),
      );
    if (!row) throw fail('not_found', 'account_not_found', 'Account not found.', 'accountId');
    if (row.archivedAt) {
      throw fail('archived', 'account_archived', 'This account is archived.', 'accountId');
    }
  }

  private async assertCategory(db: Database, workspaceId: string, id: string, kind: string) {
    const [row] = await db
      .select({ kind: categories.kind, archivedAt: categories.archivedAt })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, id)));
    if (!row) throw fail('not_found', 'category_not_found', 'Category not found.', 'categoryId');
    if (row.kind !== kind) {
      throw fail('invalid', 'category_kind_mismatch', `Choose an ${kind} category.`, 'categoryId');
    }
    if (row.archivedAt) {
      throw fail('archived', 'category_archived', 'This category is archived.', 'categoryId');
    }
  }

  private async assertPayee(db: Database, workspaceId: string, id: string) {
    const [row] = await db
      .select({ archivedAt: payees.archivedAt })
      .from(payees)
      .where(and(eq(payees.workspaceId, workspaceId), eq(payees.id, id)));
    if (!row) throw fail('not_found', 'payee_not_found', 'Payee not found.', 'payeeId');
    if (row.archivedAt)
      throw fail('archived', 'payee_archived', 'This payee is archived.', 'payeeId');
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
      { action, actorUserId, workspaceId, targetType: 'recurring', targetId, metadata, requestId },
      tx,
    );
  }

  private toDto(r: TemplateRow, today: string): RecurringTemplate {
    const schedule = { frequency: r.frequency, interval: r.interval, anchorDay: r.anchorDay };
    const active = r.status === 'active';
    return {
      id: r.id,
      name: r.name,
      kind: r.kind,
      amount: r.amount.toString(),
      accountId: r.accountId,
      categoryId: r.categoryId,
      payeeId: r.payeeId,
      frequency: r.frequency,
      interval: r.interval,
      nextDate: r.nextDate,
      status: r.status,
      due: active && r.nextDate <= today,
      dueCount: active ? dueCount(r.nextDate, today, schedule, RECURRING_DUE_CAP) : 0,
      upcoming: upcoming(r.nextDate, schedule, 3),
      createdAt: r.createdAt.toISOString(),
    };
  }
}
