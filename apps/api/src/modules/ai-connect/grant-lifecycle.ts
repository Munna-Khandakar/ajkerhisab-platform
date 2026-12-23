import {
  aiGrants,
  and,
  eq,
  inArray,
  isNull,
  lte,
  oauthAccessTokens,
  oauthConsents,
  oauthRefreshTokens,
  workspaces,
  type AiGrantRow,
  type Database,
} from '@ajkerhisab/db';
import type { AuditInput } from '../audit/audit.service.js';

/*
 * AI grant lifecycle helpers shared by the Better Auth configuration (which runs outside Nest's
 * container) and AiConnectService. Plain functions over a database handle or transaction.
 *
 * Invariant: Better Auth's remembered consent and tokens for (user, client, workspace) exist
 * only while the AjkerHisab grant is `authorized`. Ending a grant deletes the consent, so the
 * next authorization shows the consent screen again, and revokes refresh tokens, so the client
 * cannot mint new access tokens. Access tokens already issued are signed JWTs that Better Auth
 * does not store, so the `revoked` update on oauth_access_tokens below does not reach them: the
 * resource check refuses them because their grant is no longer active, and, if the application
 * reconnects, because they were issued before the new grant (AiConnectService.verifyAccessToken).
 */

export type GrantEndReason = 'revoked_by_user' | 'feature_disabled' | 'idle';

/** Recorded for each grant that ends (AuditService.record in the same transaction). */
export type AuditWriter = (input: AuditInput, tx: Database) => Promise<void>;

/** V1: AI applications connect to the user's personal workspace. */
export async function personalWorkspaceId(db: Database, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.createdByUserId, userId), eq(workspaces.type, 'personal')))
    .limit(1);
  return row?.id ?? null;
}

/** End active grants: mark them, forget Better Auth consent, revoke tokens. Returns the ended grants. */
export async function endGrants(
  tx: Database,
  grants: AiGrantRow[],
  status: 'revoked' | 'expired',
  reason: GrantEndReason,
  now = new Date(),
): Promise<AiGrantRow[]> {
  const active = grants.filter((g) => g.status === 'authorized');
  if (active.length === 0) return [];
  const ended = await tx
    .update(aiGrants)
    .set({ status, endReason: reason, endedAt: now })
    .where(
      and(
        inArray(
          aiGrants.id,
          active.map((g) => g.id),
        ),
        eq(aiGrants.status, 'authorized'),
      ),
    )
    .returning();
  for (const g of ended) {
    const tokenOf = (t: typeof oauthRefreshTokens | typeof oauthAccessTokens) =>
      and(eq(t.userId, g.userId), eq(t.clientId, g.clientId), eq(t.referenceId, g.workspaceId));
    await tx
      .delete(oauthConsents)
      .where(
        and(
          eq(oauthConsents.userId, g.userId),
          eq(oauthConsents.clientId, g.clientId),
          eq(oauthConsents.referenceId, g.workspaceId),
        ),
      );
    await tx
      .update(oauthRefreshTokens)
      .set({ revoked: now })
      .where(and(tokenOf(oauthRefreshTokens), isNull(oauthRefreshTokens.revoked)));
    await tx
      .update(oauthAccessTokens)
      .set({ revoked: now })
      .where(and(tokenOf(oauthAccessTokens), isNull(oauthAccessTokens.revoked)));
  }
  return ended;
}

/** Expire a user's grants that were not used for the idle period. Audited as a system action. */
export async function expireIdleGrants(
  db: Database,
  userId: string,
  audit: AuditWriter,
  now = new Date(),
): Promise<AiGrantRow[]> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(aiGrants)
      .where(
        and(
          eq(aiGrants.userId, userId),
          eq(aiGrants.status, 'authorized'),
          lte(aiGrants.expiresAt, now),
        ),
      )
      .for('update');
    const ended = await endGrants(tx, due, 'expired', 'idle', now);
    for (const g of ended) {
      await audit(
        {
          action: 'ai_grant.expired',
          actorType: 'system',
          workspaceId: g.workspaceId,
          targetType: 'ai_grant',
          targetId: g.id,
          metadata: { clientId: g.clientId, reason: 'idle' },
        },
        tx,
      );
    }
    return ended;
  });
}
