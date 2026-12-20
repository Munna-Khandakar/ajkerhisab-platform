import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AuditEvent, AuditEventPage } from '@ajkerhisab/contracts';
import {
  and,
  auditEvents,
  desc,
  eq,
  isNull,
  lt,
  or,
  type DatabaseHandle,
  type Database,
} from '@ajkerhisab/db';
import { redactRecord } from '../../common/redact.js';
import { DATABASE } from '../database/database.module.js';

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
function decodeCursor(cursor: string | undefined): { at: Date; id: string } | null {
  if (!cursor) return null;
  const [at, id] = cursor.split('|');
  const date = at ? new Date(at) : null;
  if (!date || Number.isNaN(date.getTime()) || !id || !/^[0-9a-f-]{36}$/.test(id)) return null;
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
        `Failed to record audit event ${input.action}: ${(error as Error).message}`,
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
  ): Promise<AuditEventPage> {
    const after = decodeCursor(cursor);
    const scope = or(
      eq(auditEvents.workspaceId, workspaceId),
      and(isNull(auditEvents.workspaceId), eq(auditEvents.actorUserId, viewerUserId)),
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
