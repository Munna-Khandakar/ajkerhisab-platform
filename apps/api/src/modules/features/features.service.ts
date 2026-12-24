import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { FeatureState, WorkspaceFeature } from '@ajkerhisab/contracts';
import {
  aiGrants,
  and,
  asc,
  eq,
  featureCatalog,
  featureInterests,
  workspaceFeatures,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { endGrants } from '../ai-connect/grant-lifecycle.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { effectiveStatus } from './availability.js';

@Injectable()
export class FeaturesService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
  ) {}

  async listForWorkspace(workspaceId: string, userId: string): Promise<WorkspaceFeature[]> {
    const db = this.database.db;
    const [catalog, optIns, interests] = await Promise.all([
      db.select().from(featureCatalog).orderBy(asc(featureCatalog.sortOrder)),
      db.select().from(workspaceFeatures).where(eq(workspaceFeatures.workspaceId, workspaceId)),
      db.select().from(featureInterests).where(eq(featureInterests.userId, userId)),
    ]);
    const enabledByKey = new Map(optIns.map((o) => [o.featureKey, o.enabled]));
    const interested = new Set(interests.map((i) => i.featureKey));
    return catalog.map((f) => ({
      key: f.key,
      category: f.category,
      status: effectiveStatus(f.state, enabledByKey.get(f.key)),
      toggleable: f.state === 'available',
      interested: interested.has(f.key),
    }));
  }

  /** Effective status of one feature for a workspace (used by FeatureGuard). */
  async statusFor(workspaceId: string, featureKey: string): Promise<FeatureState | null> {
    const [row] = await this.database.db
      .select({ state: featureCatalog.state, enabled: workspaceFeatures.enabled })
      .from(featureCatalog)
      .leftJoin(
        workspaceFeatures,
        and(
          eq(workspaceFeatures.featureKey, featureCatalog.key),
          eq(workspaceFeatures.workspaceId, workspaceId),
        ),
      )
      .where(eq(featureCatalog.key, featureKey))
      .limit(1);
    return row ? effectiveStatus(row.state, row.enabled) : null;
  }

  async setEnabled(
    workspaceId: string,
    featureKey: string,
    enabled: boolean,
    actorUserId: string,
    requestId: string,
    db: Database = this.database.db,
  ) {
    await db.transaction(async (tx) => {
      const [feature] = await tx
        .select()
        .from(featureCatalog)
        .where(eq(featureCatalog.key, featureKey))
        .limit(1);
      if (!feature) throw new NotFoundException('Feature not found.');
      if (feature.state !== 'available') {
        throw new ConflictException(
          feature.state === 'enabled'
            ? 'This feature is always on.'
            : 'This feature can’t be turned on yet.',
        );
      }
      await tx
        .insert(workspaceFeatures)
        .values({ workspaceId, featureKey, enabled, updatedByUserId: actorUserId })
        .onConflictDoUpdate({
          target: [workspaceFeatures.workspaceId, workspaceFeatures.featureKey],
          set: { enabled, updatedByUserId: actorUserId, updatedAt: new Date() },
        });
      await this.audit.record(
        {
          action: enabled ? 'feature.enabled' : 'feature.disabled',
          actorUserId,
          workspaceId,
          targetType: 'feature',
          targetId: featureKey,
          requestId,
        },
        tx,
      );
      // Turning AI Connect off disconnects every application in the workspace (MCP.md §4).
      if (featureKey === 'ai-connect' && !enabled) {
        const active = await tx
          .select()
          .from(aiGrants)
          .where(and(eq(aiGrants.workspaceId, workspaceId), eq(aiGrants.status, 'authorized')))
          .for('update');
        for (const g of await endGrants(tx, active, 'revoked', 'feature_disabled')) {
          await this.audit.record(
            {
              action: 'ai_grant.revoked',
              actorUserId,
              workspaceId,
              targetType: 'ai_grant',
              targetId: g.id,
              metadata: { clientId: g.clientId, reason: 'feature_disabled' },
              requestId,
            },
            tx,
          );
        }
      }
    });
  }

  /** "Notify me". Idempotent. Only Coming Soon features accept interest. */
  async setInterest(userId: string, featureKey: string, interested: boolean, requestId: string) {
    const [feature] = await this.database.db
      .select()
      .from(featureCatalog)
      .where(eq(featureCatalog.key, featureKey))
      .limit(1);
    if (!feature) throw new NotFoundException('Feature not found.');
    if (interested && feature.state !== 'coming_soon') {
      throw new BadRequestException(
        'You can only ask to be notified about features that are coming soon.',
      );
    }
    if (interested) {
      const inserted = await this.database.db
        .insert(featureInterests)
        .values({ userId, featureKey })
        .onConflictDoNothing()
        .returning();
      if (inserted.length) {
        await this.audit.record({
          action: 'feature.interest_registered',
          actorUserId: userId,
          targetType: 'feature',
          targetId: featureKey,
          requestId,
        });
      }
    } else {
      const deleted = await this.database.db
        .delete(featureInterests)
        .where(
          and(eq(featureInterests.userId, userId), eq(featureInterests.featureKey, featureKey)),
        )
        .returning();
      if (deleted.length) {
        await this.audit.record({
          action: 'feature.interest_withdrawn',
          actorUserId: userId,
          targetType: 'feature',
          targetId: featureKey,
          requestId,
        });
      }
    }
  }
}
