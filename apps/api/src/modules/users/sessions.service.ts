import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gt, ne, sessions, type DatabaseHandle } from '@ajkerhisab/db';
import type { SessionInfo } from '@ajkerhisab/contracts';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';

/**
 * Session management without exposing session tokens. Deleting the row ends the session
 * immediately: Better Auth validates every request against the database (no cookie cache).
 */
@Injectable()
export class SessionsService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const rows = await this.database.db
      .select({
        id: sessions.id,
        createdAt: sessions.createdAt,
        updatedAt: sessions.updatedAt,
        expiresAt: sessions.expiresAt,
        userAgent: sessions.userAgent,
      })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.updatedAt));
    return rows.map((r) => ({
      id: r.id,
      current: r.id === currentSessionId,
      createdAt: r.createdAt.toISOString(),
      lastActiveAt: r.updatedAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      userAgent: r.userAgent ? r.userAgent.slice(0, 300) : null,
    }));
  }

  async revoke(userId: string, sessionId: string, requestId: string): Promise<void> {
    const deleted = await this.database.db
      .delete(sessions)
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
      .returning({ id: sessions.id });
    // Another user's session id behaves exactly like a missing one.
    if (!deleted.length) throw new NotFoundException('Session not found.');
    await this.audit.record({
      action: 'auth.session_revoked',
      actorUserId: userId,
      targetType: 'session',
      targetId: sessionId,
      requestId,
    });
  }

  async revokeOthers(userId: string, currentSessionId: string, requestId: string): Promise<number> {
    const deleted = await this.database.db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.id, currentSessionId)))
      .returning({ id: sessions.id });
    if (deleted.length) {
      await this.audit.record({
        action: 'auth.other_sessions_revoked',
        actorUserId: userId,
        metadata: { count: deleted.length },
        requestId,
      });
    }
    return deleted.length;
  }
}
