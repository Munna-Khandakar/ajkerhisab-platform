import { ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { MeResponse, SignInMethod, UpdateProfile, UserProfile } from '@ajkerhisab/contracts';
import {
  accountGroups,
  accountReconciliations,
  accounts,
  and,
  asc,
  auditEvents,
  budgets,
  categories,
  count,
  entryTags,
  eq,
  featureInterests,
  goalAllocations,
  billPayments,
  bills,
  debtEntries,
  debts,
  goals,
  inArray,
  isNull,
  journalEntries,
  notificationReads,
  taxScenarios,
  or,
  journalLines,
  ledgerAccounts,
  payees,
  recurringOccurrences,
  recurringTemplates,
  sessions,
  sql,
  tags,
  users,
  workspaceMembers,
  workspaces,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { buildCsvZip } from './export-csv.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';

/** Account deletion needs a recent sign-in (protects against a stolen, long-lived session). */
export const FRESH_SESSION_MS = 15 * 60 * 1000;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly workspaces: WorkspacesService,
    private readonly audit: AuditService,
  ) {}

  async getProfile(userId: string): Promise<UserProfile> {
    const [u] = await this.database.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!u) throw new NotFoundException('User not found.');
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: u.emailVerified,
      image: u.image,
      locale: u.locale,
      theme: u.theme,
      onboarded: u.onboardedAt !== null,
      createdAt: u.createdAt.toISOString(),
    };
  }

  async me(userId: string): Promise<MeResponse> {
    const [user, workspaceList] = await Promise.all([
      this.getProfile(userId),
      this.workspaces.listForUser(userId),
    ]);
    return { user, workspaces: workspaceList };
  }

  async updateProfile(
    userId: string,
    input: UpdateProfile,
    requestId: string,
  ): Promise<UserProfile> {
    await this.database.db.update(users).set(input).where(eq(users.id, userId));
    await this.audit.record({
      action: 'user.profile_updated',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      metadata: { fields: Object.keys(input) },
      requestId,
    });
    return this.getProfile(userId);
  }

  async signInMethods(userId: string): Promise<SignInMethod[]> {
    const rows = await this.database.db
      .select({ provider: accounts.providerId, linkedAt: accounts.createdAt })
      .from(accounts)
      .where(eq(accounts.userId, userId));
    return rows.map((r) => ({ provider: r.provider, linkedAt: r.linkedAt.toISOString() }));
  }

  /** Everything AjkerHisab stores about the user, as JSON (FR-AUTH-006). Audited. */
  async exportData(userId: string, requestId: string) {
    const data = await this.collectExport(userId);
    await this.recordExport(userId, requestId, 'json');
    return data;
  }

  /**
   * The same data as {@link exportData}, as a ZIP of CSV files that open in a spreadsheet
   * (FR-AUTH-006). Built from the same collection, so the two downloads always agree. Audited.
   */
  async exportCsvZip(userId: string, requestId: string): Promise<Uint8Array> {
    const zip = buildCsvZip(await this.collectExport(userId));
    await this.recordExport(userId, requestId, 'csv');
    return zip;
  }

  private recordExport(userId: string, requestId: string, format: 'json' | 'csv') {
    return this.audit.record({
      action: 'user.data_exported',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      metadata: { format },
      requestId,
    });
  }

  /**
   * Everything AjkerHisab stores about the user. Provider tokens, session tokens and IP
   * addresses are excluded. Each workspace the user owns includes its ledger, organization and
   * planning data; a workspace they only belong to (another role) lists the membership with
   * `ledger` and `planning` null, since that data is the owners'. Every workspace carries the
   * user's own dashboard layout and notification read marks there.
   */
  async collectExport(userId: string) {
    const db = this.database.db;
    const profile = await this.getProfile(userId);
    const [linked, activeSessions, memberships, interests] = await Promise.all([
      db
        .select({ provider: accounts.providerId, linkedAt: accounts.createdAt })
        .from(accounts)
        .where(eq(accounts.userId, userId)),
      db
        .select({
          createdAt: sessions.createdAt,
          expiresAt: sessions.expiresAt,
          userAgent: sessions.userAgent,
        })
        .from(sessions)
        .where(eq(sessions.userId, userId)),
      db
        .select({
          workspace: workspaces,
          role: workspaceMembers.role,
          dashboardLayout: workspaceMembers.dashboardLayout,
        })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
        .where(eq(workspaceMembers.userId, userId)),
      db
        .select({ feature: featureInterests.featureKey, since: featureInterests.createdAt })
        .from(featureInterests)
        .where(eq(featureInterests.userId, userId)),
    ]);
    const activity = await db
      .select({
        at: auditEvents.occurredAt,
        action: auditEvents.action,
        workspaceId: auditEvents.workspaceId,
        metadata: auditEvents.metadata,
      })
      .from(auditEvents)
      .where(eq(auditEvents.actorUserId, userId))
      .orderBy(auditEvents.occurredAt);
    const owned = memberships.filter((m) => m.role === 'owner');
    const ledgers = new Map(
      await Promise.all(
        owned.map(async (m) => [m.workspace.id, await this.exportLedger(m.workspace.id)] as const),
      ),
    );
    const plans = new Map(
      await Promise.all(
        owned.map(
          async (m) => [m.workspace.id, await this.exportPlanning(m.workspace.id)] as const,
        ),
      ),
    );
    const readRows = await db
      .select({
        workspaceId: notificationReads.workspaceId,
        key: notificationReads.key,
        readAt: notificationReads.readAt,
      })
      .from(notificationReads)
      .where(eq(notificationReads.userId, userId))
      .orderBy(asc(notificationReads.readAt), asc(notificationReads.key));
    return {
      format: 'ajkerhisab-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      profile,
      signInMethods: linked,
      sessions: activeSessions,
      workspaces: memberships.map((m) => ({
        id: m.workspace.id,
        type: m.workspace.type,
        name: m.workspace.name,
        role: m.role,
        baseCurrency: m.workspace.baseCurrency,
        timeZone: m.workspace.timeZone,
        settings: m.workspace.settings,
        createdAt: m.workspace.createdAt,
        dashboardLayout: m.dashboardLayout,
        notificationReads: readRows
          .filter((r) => r.workspaceId === m.workspace.id)
          .map(({ workspaceId: _workspaceId, ...r }) => r),
        ledger: ledgers.get(m.workspace.id) ?? null,
        planning: plans.get(m.workspace.id) ?? null,
      })),
      featureInterests: interests,
      activity,
    };
  }

  /**
   * The workspace's complete ledger: every account (including internal equity and category
   * accounts), group and journal entry with its lines, plus categories, payees and tags. Amounts are exact integer strings in
   * minor units (poisha), signed debit-positive, so the export reconciles to the journal.
   */
  private async exportLedger(workspaceId: string) {
    const db = this.database.db;
    const [
      ledgerAccountRows,
      groupRows,
      entryRows,
      lineRows,
      categoryRows,
      payeeRows,
      tagRows,
      entryTagRows,
    ] = await Promise.all([
      db
        .select({
          id: ledgerAccounts.id,
          class: ledgerAccounts.class,
          subtype: ledgerAccounts.subtype,
          name: ledgerAccounts.name,
          currency: ledgerAccounts.currency,
          groupId: ledgerAccounts.groupId,
          institutionLabel: ledgerAccounts.institutionLabel,
          archivedAt: ledgerAccounts.archivedAt,
          createdAt: ledgerAccounts.createdAt,
        })
        .from(ledgerAccounts)
        .where(eq(ledgerAccounts.workspaceId, workspaceId))
        .orderBy(asc(ledgerAccounts.createdAt)),
      db
        .select({
          id: accountGroups.id,
          name: accountGroups.name,
          sortOrder: accountGroups.sortOrder,
        })
        .from(accountGroups)
        .where(eq(accountGroups.workspaceId, workspaceId))
        .orderBy(asc(accountGroups.sortOrder)),
      db
        .select({
          id: journalEntries.id,
          date: journalEntries.entryDate,
          kind: journalEntries.kind,
          status: journalEntries.status,
          currency: journalEntries.currency,
          description: journalEntries.description,
          note: journalEntries.note,
          payeeId: journalEntries.payeeId,
          source: journalEntries.source,
          reversesEntryId: journalEntries.reversesEntryId,
          refundOfEntryId: journalEntries.refundOfEntryId,
          replacesEntryId: journalEntries.replacesEntryId,
          createdAt: journalEntries.createdAt,
        })
        .from(journalEntries)
        .where(eq(journalEntries.workspaceId, workspaceId))
        .orderBy(asc(journalEntries.entryDate), asc(journalEntries.createdAt)),
      db
        .select({
          entryId: journalLines.entryId,
          lineNo: journalLines.lineNo,
          accountId: journalLines.ledgerAccountId,
          amount: sql<string>`${journalLines.amount}::text`,
          memo: journalLines.memo,
        })
        .from(journalLines)
        .where(eq(journalLines.workspaceId, workspaceId))
        .orderBy(asc(journalLines.entryId), asc(journalLines.lineNo)),
      db
        .select({
          id: categories.id,
          parentId: categories.parentId,
          kind: categories.kind,
          name: categories.name,
          icon: categories.icon,
          color: categories.color,
          ledgerAccountId: categories.ledgerAccountId,
          archivedAt: categories.archivedAt,
          createdAt: categories.createdAt,
        })
        .from(categories)
        .where(eq(categories.workspaceId, workspaceId))
        .orderBy(asc(categories.createdAt), asc(categories.id)),
      db
        .select({
          id: payees.id,
          name: payees.name,
          kind: payees.kind,
          archivedAt: payees.archivedAt,
          createdAt: payees.createdAt,
        })
        .from(payees)
        .where(eq(payees.workspaceId, workspaceId))
        .orderBy(asc(payees.createdAt), asc(payees.id)),
      db
        .select({
          id: tags.id,
          name: tags.name,
          color: tags.color,
          archivedAt: tags.archivedAt,
          createdAt: tags.createdAt,
        })
        .from(tags)
        .where(eq(tags.workspaceId, workspaceId))
        .orderBy(asc(tags.createdAt), asc(tags.id)),
      db
        .select({ entryId: entryTags.entryId, tagId: entryTags.tagId })
        .from(entryTags)
        .where(eq(entryTags.workspaceId, workspaceId)),
    ]);
    const tagsByEntry = new Map<string, string[]>();
    for (const { entryId, tagId } of entryTagRows) {
      tagsByEntry.set(entryId, [...(tagsByEntry.get(entryId) ?? []), tagId]);
    }
    const linesByEntry = new Map<string, Omit<(typeof lineRows)[number], 'entryId'>[]>();
    for (const { entryId, ...line } of lineRows) {
      linesByEntry.set(entryId, [...(linesByEntry.get(entryId) ?? []), line]);
    }
    return {
      amountUnit: 'minor (poisha), signed: + debit, − credit',
      accounts: ledgerAccountRows,
      groups: groupRows,
      entries: entryRows.map((e) => ({
        ...e,
        tagIds: tagsByEntry.get(e.id) ?? [],
        lines: linesByEntry.get(e.id) ?? [],
      })),
      categories: categoryRows,
      payees: payeeRows,
      tags: tagRows,
    };
  }

  /**
   * Planning data, which never touches the ledger: budgets, savings goals with their full
   * allocation history, reconciliation checkpoints and recurring templates with their occurrences, and bills with links to their payment
   * transactions, and debts with links to their journal entries. Amounts are minor-unit strings.
   */
  private async exportPlanning(workspaceId: string) {
    const db = this.database.db;
    const [
      budgetRows,
      goalRows,
      allocationRows,
      checkpointRows,
      templateRows,
      occurrenceRows,
      billRows,
      billPaymentRows,
      debtRows,
      debtEntryRows,
      taxScenarioRows,
    ] = await Promise.all([
      db
        .select({
          id: budgets.id,
          month: budgets.month,
          categoryId: budgets.categoryId,
          limit: sql<string>`${budgets.limitAmount}::text`,
          currency: budgets.currency,
        })
        .from(budgets)
        .where(eq(budgets.workspaceId, workspaceId))
        .orderBy(asc(budgets.month), asc(budgets.id)),
      db
        .select({
          id: goals.id,
          name: goals.name,
          target: sql<string>`${goals.targetAmount}::text`,
          currency: goals.currency,
          targetDate: goals.targetDate,
          linkedAccountId: goals.linkedAccountId,
          status: goals.status,
          completedAt: goals.completedAt,
          createdAt: goals.createdAt,
        })
        .from(goals)
        .where(eq(goals.workspaceId, workspaceId))
        .orderBy(asc(goals.createdAt), asc(goals.id)),
      db
        .select({
          goalId: goalAllocations.goalId,
          amount: sql<string>`${goalAllocations.amount}::text`,
          date: goalAllocations.allocationDate,
          note: goalAllocations.note,
          createdAt: goalAllocations.createdAt,
        })
        .from(goalAllocations)
        .where(eq(goalAllocations.workspaceId, workspaceId))
        .orderBy(asc(goalAllocations.allocationDate), asc(goalAllocations.createdAt)),
      db
        .select({
          accountId: accountReconciliations.accountId,
          statementDate: accountReconciliations.statementDate,
          statementBalance: sql<string>`${accountReconciliations.statementBalance}::text`,
          createdAt: accountReconciliations.createdAt,
        })
        .from(accountReconciliations)
        .where(eq(accountReconciliations.workspaceId, workspaceId))
        .orderBy(asc(accountReconciliations.statementDate)),
      db
        .select({
          id: recurringTemplates.id,
          name: recurringTemplates.name,
          kind: recurringTemplates.kind,
          amount: sql<string>`${recurringTemplates.amount}::text`,
          currency: recurringTemplates.currency,
          accountId: recurringTemplates.accountId,
          categoryId: recurringTemplates.categoryId,
          payeeId: recurringTemplates.payeeId,
          frequency: recurringTemplates.frequency,
          interval: recurringTemplates.interval,
          anchorDay: recurringTemplates.anchorDay,
          nextDate: recurringTemplates.nextDate,
          status: recurringTemplates.status,
          archivedAt: recurringTemplates.archivedAt,
          createdAt: recurringTemplates.createdAt,
        })
        .from(recurringTemplates)
        .where(eq(recurringTemplates.workspaceId, workspaceId))
        .orderBy(asc(recurringTemplates.createdAt), asc(recurringTemplates.id)),
      db
        .select({
          templateId: recurringOccurrences.templateId,
          occurrenceDate: recurringOccurrences.occurrenceDate,
          status: recurringOccurrences.status,
          entryId: recurringOccurrences.entryId,
          createdAt: recurringOccurrences.createdAt,
        })
        .from(recurringOccurrences)
        .where(eq(recurringOccurrences.workspaceId, workspaceId))
        .orderBy(asc(recurringOccurrences.occurrenceDate)),
      db
        .select({
          id: bills.id,
          name: bills.name,
          amount: sql<string>`${bills.amount}::text`,
          currency: bills.currency,
          dueDate: bills.dueDate,
          categoryId: bills.categoryId,
          payeeId: bills.payeeId,
          frequency: bills.frequency,
          previousBillId: bills.previousBillId,
          closedAt: bills.closedAt,
          createdAt: bills.createdAt,
        })
        .from(bills)
        .where(eq(bills.workspaceId, workspaceId))
        .orderBy(asc(bills.dueDate), asc(bills.createdAt)),
      db
        .select({
          billId: billPayments.billId,
          entryId: billPayments.entryId,
          createdAt: billPayments.createdAt,
        })
        .from(billPayments)
        .where(eq(billPayments.workspaceId, workspaceId))
        .orderBy(asc(billPayments.createdAt)),
      db
        .select({
          id: debts.id,
          direction: debts.direction,
          name: debts.name,
          counterparty: debts.counterparty,
          ledgerAccountId: debts.ledgerAccountId,
          principal: sql<string>`${debts.principal}::text`,
          currency: debts.currency,
          startDate: debts.startDate,
          dueDate: debts.dueDate,
          cancelledAt: debts.cancelledAt,
          createdAt: debts.createdAt,
        })
        .from(debts)
        .where(eq(debts.workspaceId, workspaceId))
        .orderBy(asc(debts.startDate), asc(debts.createdAt)),
      db
        .select({ debtId: debtEntries.debtId, entryId: debtEntries.entryId })
        .from(debtEntries)
        .where(eq(debtEntries.workspaceId, workspaceId))
        .orderBy(asc(debtEntries.createdAt)),
      db
        .select({
          id: taxScenarios.id,
          name: taxScenarios.name,
          incomeYear: taxScenarios.incomeYear,
          ruleVersion: taxScenarios.ruleVersion,
          inputs: taxScenarios.inputs,
          createdAt: taxScenarios.createdAt,
          updatedAt: taxScenarios.updatedAt,
        })
        .from(taxScenarios)
        .where(eq(taxScenarios.workspaceId, workspaceId))
        .orderBy(asc(taxScenarios.createdAt)),
    ]);
    return {
      budgets: budgetRows,
      goals: goalRows.map((g) => ({
        ...g,
        allocations: allocationRows
          .filter((a) => a.goalId === g.id)
          .map(({ goalId: _goalId, ...a }) => a),
      })),
      reconciliations: checkpointRows,
      recurring: templateRows.map((t) => ({
        ...t,
        occurrences: occurrenceRows
          .filter((o) => o.templateId === t.id)
          .map(({ templateId: _templateId, ...o }) => o),
      })),
      bills: billRows.map((b) => ({
        ...b,
        payments: billPaymentRows
          .filter((p) => p.billId === b.id)
          .map(({ billId: _billId, ...p }) => p),
      })),
      debts: debtRows.map((d) => ({
        ...d,
        entryIds: debtEntryRows.filter((e) => e.debtId === d.id).map((e) => e.entryId),
      })),
      taxScenarios: taxScenarioRows,
    };
  }

  /**
   * Permanently delete the account: sessions, sign-in methods, memberships, interests and every
   * workspace where the user is the only owner (with all of that workspace's data). Runs in one
   * transaction with audit erasure explicitly allowed. Requires a recent sign-in and the
   * account email typed back. Leaves one anonymous audit entry (FR-AUTH-007): the action, time
   * and request id only, with no user id, email, name or workspace id.
   */
  async deleteAccount(
    userId: string,
    confirmEmail: string,
    sessionCreatedAt: Date,
    requestId?: string,
  ): Promise<void> {
    if (Date.now() - sessionCreatedAt.getTime() > FRESH_SESSION_MS) {
      throw new ForbiddenException({
        error: 'Reauthentication Required',
        message: 'For your security, sign in again before deleting your account.',
      });
    }
    await this.database.db.transaction(async (tx) => {
      const [u] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');
      if (!u) throw new NotFoundException('User not found.');
      if (u.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
        throw new ForbiddenException('The email you typed doesn’t match this account.');
      }
      // The only places where history may be erased: the audit trail and the ledger
      // (migrations 0002 and 0004), and only for the workspaces deleted below.
      await tx.execute(sql`SET LOCAL ajkerhisab.audit_erasure = 'on'`);
      await tx.execute(sql`SET LOCAL ajkerhisab.erasure = 'on'`);

      // Workspaces where this user is the sole owner are deleted with all their data.
      const owned = await tx
        .select({ id: workspaceMembers.workspaceId })
        .from(workspaceMembers)
        .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.role, 'owner')));
      const soleOwned: string[] = [];
      for (const { id } of owned) {
        const [row] = await tx
          .select({ owners: count() })
          .from(workspaceMembers)
          .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.role, 'owner')));
        if ((row?.owners ?? 0) <= 1) soleOwned.push(id);
      }
      if (soleOwned.length) await tx.delete(workspaces).where(inArray(workspaces.id, soleOwned));
      // The user's own events outside any workspace (account created, sign-ins, exports,
      // profile changes) would still carry their id as the target. In a workspace shared with
      // others, events stay in its history and the actor becomes null (foreign key).
      await tx
        .delete(auditEvents)
        .where(
          and(
            isNull(auditEvents.workspaceId),
            or(eq(auditEvents.actorUserId, userId), eq(auditEvents.targetId, userId)),
          ),
        );
      await tx.delete(users).where(eq(users.id, userId));
      await this.audit.record({ action: 'user.deleted', actorType: 'system', requestId }, tx);
    });
    // No user data in this log line by design.
    this.logger.log('An account was deleted');
  }
}
