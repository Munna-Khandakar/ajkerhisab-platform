import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  activityAreaPrefixes,
  type ActivityArea,
  type AuditEvent,
  type AuditEventPage,
  uuidSchema,
} from '@ajkerhisab/contracts';
import {
  and,
  auditEvents,
  desc,
  eq,
  gte,
  isNull,
  lt,
  ne,
  or,
  sql,
  type DatabaseHandle,
  type Database,
  type SQL,
} from '@ajkerhisab/db';
import { redactRecord } from '../../common/redact.js';
import { DATABASE } from '../database/database.module.js';
import { safeError } from '../../common/safe-error.js';

export interface AuditInput {
  action: string;
  actorType?: 'user' | 'system' | 'client';
  actorUserId?: string | null;
  workspaceId?: string | null;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
}

/** Cursor = "<ISO time>|<uuid>"; stable ordering by (occurred_at, id) descending. */
export interface ActivityFilter {
  area?: ActivityArea;
  actor?: 'you' | 'others';
  /** Inclusive YYYY-MM-DD days, Asia/Dhaka (UTC+6, no daylight saving). */
  from?: string;
  to?: string;
  /** One AI application: events whose metadata names its client id. */
  clientId?: string;
}

/** Filters for the activity log (FR-ACT-001), as SQL conditions. */
function activityConditions(filter: ActivityFilter, viewerUserId: string): SQL[] {
  const conditions: SQL[] = [];
  if (filter.area) {
    // Prefixes are fixed in code; `_` is escaped so it matches only itself.
    const prefixes = activityAreaPrefixes[filter.area].map(
      (p) => sql`${auditEvents.action} like ${p.replaceAll('_', '\\_') + '%'}`,
    );
    // "AI applications" also lists everything an AI application did elsewhere (a transaction
    // it recorded is `transaction.created` with actor type `client`).
    if (filter.area === 'ai') prefixes.push(eq(auditEvents.actorType, 'client'));
    conditions.push(or(...prefixes)!);
  }
  if (filter.clientId) {
    conditions.push(sql`${auditEvents.metadata}->>'clientId' = ${filter.clientId}`);
  }
  if (filter.actor === 'you') conditions.push(eq(auditEvents.actorUserId, viewerUserId));
  if (filter.actor === 'others') {
    conditions.push(
      or(isNull(auditEvents.actorUserId), ne(auditEvents.actorUserId, viewerUserId))!,
    );
  }
  if (filter.from) {
    conditions.push(gte(auditEvents.occurredAt, new Date(`${filter.from}T00:00:00+06:00`)));
  }
  if (filter.to) {
    const next = new Date(`${filter.to}T00:00:00+06:00`);
    next.setUTCDate(next.getUTCDate() + 1);
    conditions.push(lt(auditEvents.occurredAt, next));
  }
  return conditions;
}

export function decodeCursor(cursor: string | undefined): { at: Date; id: string } | null {
  if (!cursor) return null;
  const [at, id] = cursor.split('|');
  const date = at ? new Date(at) : null;
  if (!date || Number.isNaN(date.getTime()) || !id || !uuidSchema.safeParse(id).success)
    return null;
  return { at: date, id };
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Inject(DATABASE) private readonly database: DatabaseHandle) {}

  /**
   * Append an audit event. Metadata is always redacted. Pass `tx` to record inside the same
   * database transaction as the change being audited.
   */
  async record(input: AuditInput, tx: Database = this.database.db): Promise<void> {
    await tx.insert(auditEvents).values({
      action: input.action,
      actorType: input.actorType ?? (input.actorUserId ? 'user' : 'system'),
      actorUserId: input.actorUserId ?? null,
      workspaceId: input.workspaceId ?? null,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      metadata: redactRecord(input.metadata),
      requestId: input.requestId ?? null,
    });
  }

  /** Best-effort variant for hooks where auditing must not break sign-in. */
  async recordSafely(input: AuditInput): Promise<void> {
    try {
      await this.record(input);
    } catch (error) {
      this.logger.error(
        `Failed to record audit event ${input.action}: ${safeError(error).summary}`,
      );
    }
  }

  /**
   * Activity visible in a workspace: its events, plus the viewer's own account-level events
   * (sign-ins etc., which have no workspace).
   */
  async listForWorkspace(
    workspaceId: string,
    viewerUserId: string,
    cursor: string | undefined,
    limit: number,
    filter: ActivityFilter = {},
  ): Promise<AuditEventPage> {
    const after = decodeCursor(cursor);
    const scope = and(
      or(
        eq(auditEvents.workspaceId, workspaceId),
        and(isNull(auditEvents.workspaceId), eq(auditEvents.actorUserId, viewerUserId)),
      ),
      ...activityConditions(filter, viewerUserId),
    );
    const page = after
      ? and(
          scope,
          or(
            lt(auditEvents.occurredAt, after.at),
            and(eq(auditEvents.occurredAt, after.at), lt(auditEvents.id, after.id)),
          ),
        )
      : scope;
    const rows = await this.database.db
      .select()
      .from(auditEvents)
      .where(page)
      .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
      .limit(limit + 1);
    const events: AuditEvent[] = rows.slice(0, limit).map((r) => ({
      id: r.id,
      occurredAt: r.occurredAt.toISOString(),
      action: r.action,
      actorType: r.actorType,
      byYou: r.actorUserId === viewerUserId,
      targetType: r.targetType,
      target: r.targetType === 'feature' ? r.targetId : null,
      metadata: r.metadata as Record<string, unknown>,
    }));
    const last = rows[limit - 1];
    return {
      events,
      nextCursor:
        rows.length > limit && last ? `${last.occurredAt.toISOString()}|${last.id}` : null,
    };
  }
}
