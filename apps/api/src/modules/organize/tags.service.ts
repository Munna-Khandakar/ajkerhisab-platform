import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DEFAULT_TAG_COLOR, defaultTags, type Tag, type UpdateTag } from '@ajkerhisab/contracts';
import { and, eq, isNull, tags, type DatabaseHandle, type TagRow } from '@ajkerhisab/db';
import { pgErrorCode, UNIQUE_VIOLATION } from '../../common/pg-errors.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { OrganizeDefaultsService } from './organize-defaults.service.js';

const toDto = (row: TagRow): Tag => ({
  id: row.id,
  name: row.name,
  color: row.color,
  archived: Boolean(row.archivedAt),
  isDefault: row.defaultKey !== null,
  createdAt: row.createdAt.toISOString(),
});

const duplicate = () =>
  new ConflictException({
    error: 'Conflict',
    message: 'A tag with this name already exists.',
    code: 'duplicate_name',
  });

const defaultOrder = new Map<string, number>(defaultTags.map((t, i) => [t.key, i]));

/** Free-form labels across categories (FR-ORG-003). Archived, never deleted. */
@Injectable()
export class TagsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly defaults: OrganizeDefaultsService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, actorUserId: string, includeArchived: boolean): Promise<Tag[]> {
    const rows = await this.database.db.transaction(async (tx) => {
      await this.defaults.ensure(tx, workspaceId, await this.defaults.localeOf(tx, actorUserId));
      return tx
        .select()
        .from(tags)
        .where(
          and(
            eq(tags.workspaceId, workspaceId),
            includeArchived ? undefined : isNull(tags.archivedAt),
          ),
        );
    });
    const rank = (r: TagRow) => defaultOrder.get(r.defaultKey ?? '') ?? defaultOrder.size;
    rows.sort(
      (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
    return rows.map(toDto);
  }

  async create(
    workspaceId: string,
    actorUserId: string,
    input: { name: string; color?: string },
    requestId: string,
  ): Promise<Tag> {
    try {
      return await this.database.db.transaction(async (tx) => {
        // Seed first, so a user's own "Eid" tag can't block (or be confused with) the default.
        await this.defaults.ensure(tx, workspaceId, await this.defaults.localeOf(tx, actorUserId));
        const [row] = await tx
          .insert(tags)
          .values({ workspaceId, name: input.name, color: input.color ?? DEFAULT_TAG_COLOR })
          .returning();
        if (!row) throw new Error('Tag insert returned no row');
        await this.audit.record(
          {
            action: 'tag.created',
            actorUserId,
            workspaceId,
            targetType: 'tag',
            targetId: row.id,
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
    tagId: string,
    input: UpdateTag,
    requestId: string,
  ): Promise<Tag> {
    try {
      return await this.database.db.transaction(async (tx) => {
        const where = and(eq(tags.workspaceId, workspaceId), eq(tags.id, tagId));
        const [current] = await tx.select().from(tags).where(where).for('update');
        if (!current) {
          throw new NotFoundException({ message: 'Tag not found.', code: 'tag_not_found' });
        }
        const { archived, ...fields } = input;
        const archiving = archived !== undefined && archived !== Boolean(current.archivedAt);
        const values = {
          ...fields,
          ...(archiving ? { archivedAt: archived ? new Date() : null } : {}),
        };
        const [row] = Object.keys(values).length
          ? await tx.update(tags).set(values).where(where).returning()
          : [current];
        const audit = { actorUserId, workspaceId, targetType: 'tag', targetId: tagId, requestId };
        if (Object.keys(fields).length) {
          await this.audit.record(
            { ...audit, action: 'tag.updated', metadata: { fields: Object.keys(fields) } },
            tx,
          );
        }
        if (archiving) {
          await this.audit.record(
            { ...audit, action: archived ? 'tag.archived' : 'tag.restored' },
            tx,
          );
        }
        return toDto(row ?? current);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw duplicate();
      throw error;
    }
  }
}
