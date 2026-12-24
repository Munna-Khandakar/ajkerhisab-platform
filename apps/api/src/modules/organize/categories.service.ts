import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_CATEGORY_COLOR,
  defaultCategories,
  type Category,
  type CategoryIcon,
  type CategoryKind,
  type UpdateCategory,
} from '@ajkerhisab/contracts';
import {
  and,
  categories,
  eq,
  inArray,
  isNull,
  ledgerAccounts,
  type CategoryRow,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { pgErrorCode, UNIQUE_VIOLATION } from '../../common/pg-errors.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { OrganizeDefaultsService } from './organize-defaults.service.js';

export interface NewCategory {
  name: string;
  kind: CategoryKind;
  parentId?: string | null;
  color?: string;
  icon?: CategoryIcon;
}

const notFound = () =>
  new NotFoundException({ message: 'Category not found.', code: 'category_not_found' });
const duplicate = () =>
  new ConflictException({
    error: 'Conflict',
    message: 'A category with this name already exists here.',
    code: 'duplicate_name',
  });
const invalidParent = () =>
  new BadRequestException({
    error: 'Bad Request',
    message: 'A subcategory’s parent must be an active main category of the same kind.',
    code: 'invalid_parent',
    issues: [{ path: 'parentId', message: 'Choose an active main category of the same kind.' }],
  });

const defaultOrder = new Map<string, number>(defaultCategories.map((c, i) => [c.key, i]));

const toDto = (row: CategoryRow): Category => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  parentId: row.parentId,
  icon: row.icon as CategoryIcon,
  color: row.color,
  archived: Boolean(row.archivedAt),
  isDefault: row.defaultKey !== null,
  defaultKey: row.defaultKey,
  createdAt: row.createdAt.toISOString(),
});

/**
 * Income and expense categories with one level of subcategories (FR-ORG-001, FR-ORG-004).
 *
 * Each category owns a ledger account of the matching class, created with it and archived with
 * it, so archived categories can't take new postings while history stays intact. Kind never
 * changes. Migration 0007 enforces the same rules in the database.
 */
@Injectable()
export class CategoriesService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly defaults: OrganizeDefaultsService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, actorUserId: string, includeArchived: boolean) {
    const rows = await this.database.db.transaction(async (tx) => {
      await this.defaults.ensure(tx, workspaceId, await this.defaults.localeOf(tx, actorUserId));
      return tx
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.workspaceId, workspaceId),
            includeArchived ? undefined : isNull(categories.archivedAt),
          ),
        );
    });
    // Income first, then seeded categories in their designed order, then the user's by name.
    const rank = (r: CategoryRow) => defaultOrder.get(r.defaultKey ?? '') ?? defaultOrder.size;
    rows.sort(
      (a, b) =>
        Number(a.kind === 'expense') - Number(b.kind === 'expense') ||
        rank(a) - rank(b) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
    return rows.map(toDto);
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    input: NewCategory,
    requestId: string,
    db: Database = this.database.db,
  ): Promise<Category> {
    try {
      return await db.transaction(async (tx) => {
        await this.defaults.ensure(tx, workspaceId, await this.defaults.localeOf(tx, actorUserId));
        if (input.parentId)
          await this.assertValidParent(tx, workspaceId, input.parentId, input.kind);

        const [account] = await tx
          .insert(ledgerAccounts)
          .values({
            workspaceId,
            class: input.kind,
            subtype: `${input.kind}_category`,
            name: input.name,
            currency: 'BDT',
          })
          .returning({ id: ledgerAccounts.id });
        if (!account) throw new Error('Ledger account insert returned no row');

        const [row] = await tx
          .insert(categories)
          .values({
            workspaceId,
            kind: input.kind,
            name: input.name,
            parentId: input.parentId ?? null,
            icon: input.icon ?? 'tag',
            color: input.color ?? DEFAULT_CATEGORY_COLOR,
            ledgerAccountId: account.id,
          })
          .returning();
        if (!row) throw new Error('Category insert returned no row');

        await this.audit.record(
          {
            action: 'category.created',
            actorUserId,
            workspaceId,
            targetType: 'category',
            targetId: row.id,
            metadata: { kind: row.kind, subcategory: row.parentId !== null },
            requestId,
          },
          tx,
        );
        return toDto(row);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw duplicate();
      throw error;
    }
  }

  async update(
    workspaceId: string,
    actorUserId: string,
    categoryId: string,
    input: UpdateCategory,
    requestId: string,
  ): Promise<Category> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const current = await this.find(tx, workspaceId, categoryId, true);
        const { archived, ...fields } = input;

        if (fields.parentId !== undefined && fields.parentId !== current.parentId) {
          if (fields.parentId !== null) {
            if (fields.parentId === current.id) throw invalidParent();
            await this.assertValidParent(tx, workspaceId, fields.parentId, current.kind);
            if (await this.hasChildren(tx, workspaceId, current.id)) {
              throw new ConflictException({
                error: 'Conflict',
                message: 'A category with subcategories can’t become a subcategory.',
                code: 'has_subcategories',
              });
            }
          }
        }

        const changed = Object.keys(fields) as (keyof typeof fields)[];
        if (changed.length) {
          await tx
            .update(categories)
            .set(fields)
            .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, categoryId)));
          if (fields.name !== undefined) {
            await this.syncLedgerAccounts(tx, workspaceId, [current.ledgerAccountId], {
              name: fields.name,
            });
          }
          await this.audit.record(
            {
              action: 'category.updated',
              actorUserId,
              workspaceId,
              targetType: 'category',
              targetId: categoryId,
              metadata: { fields: changed },
              requestId,
            },
            tx,
          );
        }

        if (archived !== undefined && archived !== Boolean(current.archivedAt)) {
          if (archived) await this.archive(tx, workspaceId, actorUserId, current, requestId);
          else await this.restore(tx, workspaceId, actorUserId, current, requestId);
        }

        return toDto(await this.find(tx, workspaceId, categoryId));
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw duplicate();
      throw error;
    }
  }

  /** Archive a category and, for a main category, its active subcategories. */
  private async archive(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    category: CategoryRow,
    requestId: string,
  ) {
    const now = new Date();
    const children = await tx
      .update(categories)
      .set({ archivedAt: now })
      .where(
        and(
          eq(categories.workspaceId, workspaceId),
          eq(categories.parentId, category.id),
          isNull(categories.archivedAt),
        ),
      )
      .returning({ ledgerAccountId: categories.ledgerAccountId });
    await tx
      .update(categories)
      .set({ archivedAt: now })
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, category.id)));
    await this.syncLedgerAccounts(
      tx,
      workspaceId,
      [category.ledgerAccountId, ...children.map((c) => c.ledgerAccountId)],
      { archivedAt: now },
    );
    await this.audit.record(
      {
        action: 'category.archived',
        actorUserId,
        workspaceId,
        targetType: 'category',
        targetId: category.id,
        metadata: { subcategories: children.length },
        requestId,
      },
      tx,
    );
  }

  /** Restore one category. A subcategory needs its main category active first. */
  private async restore(
    tx: Database,
    workspaceId: string,
    actorUserId: string,
    category: CategoryRow,
    requestId: string,
  ) {
    if (category.parentId) {
      const parent = await this.find(tx, workspaceId, category.parentId);
      if (parent.archivedAt) {
        throw new ConflictException({
          error: 'Conflict',
          message: 'Restore its main category first.',
          code: 'parent_archived',
        });
      }
    }
    await tx
      .update(categories)
      .set({ archivedAt: null })
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, category.id)));
    await this.syncLedgerAccounts(tx, workspaceId, [category.ledgerAccountId], {
      archivedAt: null,
    });
    await this.audit.record(
      {
        action: 'category.restored',
        actorUserId,
        workspaceId,
        targetType: 'category',
        targetId: category.id,
        requestId,
      },
      tx,
    );
  }

  /** A parent must be an active, top-level category of the same kind in this workspace. */
  private async assertValidParent(
    tx: Database,
    workspaceId: string,
    parentId: string,
    kind: CategoryKind,
  ) {
    const [parent] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, parentId)))
      .for('share');
    // Another workspace's category looks exactly like a missing one.
    if (!parent) {
      throw new NotFoundException({ message: 'Category not found.', code: 'parent_not_found' });
    }
    if (parent.kind !== kind || parent.parentId !== null || parent.archivedAt) {
      throw invalidParent();
    }
  }

  private async hasChildren(tx: Database, workspaceId: string, categoryId: string) {
    const [child] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.parentId, categoryId)))
      .limit(1);
    return Boolean(child);
  }

  private async syncLedgerAccounts(
    tx: Database,
    workspaceId: string,
    ids: string[],
    values: { name?: string; archivedAt?: Date | null },
  ) {
    await tx
      .update(ledgerAccounts)
      .set(values)
      .where(and(eq(ledgerAccounts.workspaceId, workspaceId), inArray(ledgerAccounts.id, ids)));
  }

  private async find(tx: Database, workspaceId: string, categoryId: string, lock = false) {
    const query = tx
      .select()
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, categoryId)));
    const [row] = lock ? await query.for('update') : await query;
    if (!row) throw notFound();
    return row;
  }
}
