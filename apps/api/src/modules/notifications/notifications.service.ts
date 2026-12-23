import { Inject, Injectable } from '@nestjs/common';
import type { NotificationList } from '@ajkerhisab/contracts';
import { and, eq, lt, notificationReads, sql, type DatabaseHandle } from '@ajkerhisab/db';
import { todayInDhaka } from '../../common/dates.js';
import { BillsService } from '../bills/bills.service.js';
import { BudgetsService } from '../budgets/budgets.service.js';
import { DATABASE } from '../database/database.module.js';
import { DebtsService } from '../debts/debts.service.js';
import { RecurringService } from '../recurring/recurring.service.js';
import { buildNotifications } from './build-notifications.js';

/** Read marks older than this are dropped; their reminders are long settled or re-keyed. */
const KEEP_READS_DAYS = 180;

/** In-app reminders (FR-NOTIF-001): built live, with each member's own read marks. */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly bills: BillsService,
    private readonly recurring: RecurringService,
    private readonly debts: DebtsService,
    private readonly budgets: BudgetsService,
  ) {}

  async list(workspaceId: string, userId: string): Promise<NotificationList> {
    const today = todayInDhaka();
    const db = this.database.db;
    const [bills, templates, debts, budgets, names, reads] = await Promise.all([
      this.bills.list(workspaceId, 'open'),
      this.recurring.list(workspaceId),
      this.debts.list(workspaceId, undefined, false),
      this.budgets.list(workspaceId, today.slice(0, 7)),
      db.execute<{ id: string; name: string }>(sql`
        select id, name from categories where workspace_id = ${workspaceId} and kind = 'expense'`),
      db
        .select({ key: notificationReads.key })
        .from(notificationReads)
        .where(
          and(eq(notificationReads.workspaceId, workspaceId), eq(notificationReads.userId, userId)),
        ),
    ]);
    const notifications = buildNotifications(
      {
        today,
        bills: bills.bills,
        templates: templates.templates,
        debts: debts.debts,
        budgets: budgets.budgets,
        categoryNames: new Map(names.rows.map((r) => [r.id, r.name])),
      },
      new Set(reads.map((r) => r.key)),
    );
    return { unreadCount: notifications.filter((n) => !n.read).length, notifications };
  }

  /** Mark keys read (all current reminders when `keys` is null). A preference: not audited. */
  async markRead(
    workspaceId: string,
    userId: string,
    keys: readonly string[] | null,
  ): Promise<NotificationList> {
    // Only reminders that exist now can be marked read, so a client can't store arbitrary keys.
    const current = (await this.list(workspaceId, userId)).notifications;
    const known = new Set(current.map((n) => n.key));
    const chosen =
      keys === null
        ? current.filter((n) => !n.read).map((n) => n.key)
        : keys.filter((k) => known.has(k));
    const cutoff = new Date(Date.now() - KEEP_READS_DAYS * 86_400_000);
    await this.database.db.transaction(async (tx) => {
      if (chosen.length > 0) {
        await tx
          .insert(notificationReads)
          .values([...new Set(chosen)].map((key) => ({ workspaceId, userId, key })))
          .onConflictDoNothing();
      }
      await tx
        .delete(notificationReads)
        .where(
          and(
            eq(notificationReads.workspaceId, workspaceId),
            eq(notificationReads.userId, userId),
            lt(notificationReads.readAt, cutoff),
          ),
        );
    });
    return this.list(workspaceId, userId);
  }
}
