import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  defaultGroupFor,
  defaultGroupKeys,
  type AccountGroup,
  type AccountType,
  type UpdateAccountGroup,
} from '@ajkerhisab/contracts';
import {
  accountGroups,
  and,
  asc,
  eq,
  ledgerAccounts,
  sql,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { t, type Locale } from '@ajkerhisab/i18n';
import { pgErrorCode, UNIQUE_VIOLATION } from '../../common/pg-errors.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';

const toDto = (g: typeof accountGroups.$inferSelect): AccountGroup => ({
  id: g.id,
  name: g.name,
  sortOrder: g.sortOrder,
});

const duplicate = () =>
  new ConflictException({
    error: 'Conflict',
    message: 'A group with this name already exists.',
    code: 'duplicate_name',
  });

/** Account groups (FR-ACC-003). Groups organize accounts; they never move money. */
@Injectable()
export class GroupsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string): Promise<AccountGroup[]> {
    const rows = await this.database.db
      .select()
      .from(accountGroups)
      .where(eq(accountGroups.workspaceId, workspaceId))
      .orderBy(asc(accountGroups.sortOrder), asc(accountGroups.createdAt));
    return rows.map(toDto);
  }

  /** Verify a group belongs to the workspace (another workspace's group looks missing). */
  async assertInWorkspace(tx: Database, workspaceId: string, groupId: string): Promise<void> {
    const [row] = await tx
      .select({ id: accountGroups.id })
      .from(accountGroups)
      .where(and(eq(accountGroups.workspaceId, workspaceId), eq(accountGroups.id, groupId)));
    if (!row) throw new NotFoundException({ message: 'Group not found.', code: 'group_not_found' });
  }

  /**
   * Create the three default groups the first time a workspace gets accounts (no groups and no
   * accounts yet). After that the user owns them: renamed or deleted groups are never recreated.
   */
  async ensureDefaults(tx: Database, workspaceId: string, locale: Locale): Promise<void> {
    const [state] = await tx
      .execute<{ groups: number; accounts: number }>(
        sql`select
            (select count(*)::int from account_groups where workspace_id = ${workspaceId}) as groups,
            (select count(*)::int from ledger_accounts
              where workspace_id = ${workspaceId} and class in ('asset', 'liability')) as accounts`,
      )
      .then((r) => r.rows);
    if (!state || state.groups > 0 || state.accounts > 0) return;
    await tx
      .insert(accountGroups)
      .values(
        defaultGroupKeys.map((key, index) => ({
          workspaceId,
          name: t(locale, `accounts.group.${key}`),
          sortOrder: index,
          defaultKey: key,
        })),
      )
      .onConflictDoNothing();
  }

  /** The default group for an account type, if the user still has it. */
  async defaultFor(tx: Database, workspaceId: string, type: AccountType): Promise<string | null> {
    const [row] = await tx
      .select({ id: accountGroups.id })
      .from(accountGroups)
      .where(
        and(
          eq(accountGroups.workspaceId, workspaceId),
          eq(accountGroups.defaultKey, defaultGroupFor[type]),
        ),
      );
    return row?.id ?? null;
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    name: string,
    requestId: string,
  ): Promise<AccountGroup> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(accountGroups)
          .values({
            workspaceId,
            name,
            sortOrder: sql`(select coalesce(max(sort_order), -1) + 1 from account_groups where workspace_id = ${workspaceId})`,
          })
          .returning();
        if (!created) throw new Error('Group insert returned no row');
        await this.audit.record(
          {
            action: 'account_group.created',
            actorUserId,
            workspaceId,
            targetType: 'account_group',
            targetId: created.id,
            requestId,
          },
          tx,
        );
        return toDto(created);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw duplicate();
      throw error;
    }
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    groupId: string,
    input: UpdateAccountGroup,
    requestId: string,
  ): Promise<AccountGroup> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const [updated] = await tx
          .update(accountGroups)
          .set(input)
          .where(and(eq(accountGroups.workspaceId, workspaceId), eq(accountGroups.id, groupId)))
          .returning();
        if (!updated) {
          throw new NotFoundException({ message: 'Group not found.', code: 'group_not_found' });
        }
        await this.audit.record(
          {
            action: 'account_group.updated',
            actorUserId,
            workspaceId,
            targetType: 'account_group',
            targetId: groupId,
            metadata: { fields: Object.keys(input) },
            requestId,
          },
          tx,
        );
        return toDto(updated);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw duplicate();
      throw error;
    }
  }

  /** Delete a group; its accounts become ungrouped. No balances or history change. */
  async remove(
    workspaceId: string,
    actorUserId: string,
    groupId: string,
    requestId: string,
  ): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await this.assertInWorkspace(tx, workspaceId, groupId);
      await tx
        .update(ledgerAccounts)
        .set({ groupId: null })
        .where(
          and(eq(ledgerAccounts.workspaceId, workspaceId), eq(ledgerAccounts.groupId, groupId)),
        );
      await tx
        .delete(accountGroups)
        .where(and(eq(accountGroups.workspaceId, workspaceId), eq(accountGroups.id, groupId)));
      await this.audit.record(
        {
          action: 'account_group.deleted',
          actorUserId,
          workspaceId,
          targetType: 'account_group',
          targetId: groupId,
          requestId,
        },
        tx,
      );
    });
  }
}
