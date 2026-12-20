import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  workspaceSettingsSchema,
  type CompleteOnboardingParsed,
  type DashboardWidget,
  type Objective,
  type UpdateWorkspaceSettings,
  type WorkspaceDetail,
  type WorkspaceRole,
  type WorkspaceSummary,
} from '@ajkerhisab/contracts';
import {
  and,
  asc,
  eq,
  users,
  workspaceMembers,
  workspaces,
  type Database,
  type DatabaseHandle,
} from '@ajkerhisab/db';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { rolePermissions } from './permissions.js';

/** Default dashboard widgets per onboarding objective (from the approved prototype). */
const widgetsFor: Record<Objective, DashboardWidget[]> = {
  track: ['trend', 'recent', 'accounts'],
  budget: ['budgets', 'spending', 'pace'],
  save: ['goals'],
  bills: ['bills'],
  debt: ['accounts'],
  ai: ['recent'],
};

export function defaultWidgets(objectives: Objective[]): DashboardWidget[] {
  const set = new Set<DashboardWidget>(['trend']);
  for (const o of objectives) for (const w of widgetsFor[o]) set.add(w);
  return [...set];
}

const toSummary = (w: typeof workspaces.$inferSelect, role: WorkspaceRole): WorkspaceSummary => ({
  id: w.id,
  type: w.type,
  name: w.name,
  role,
  baseCurrency: 'BDT',
  timeZone: w.timeZone,
});

@Injectable()
export class WorkspacesService {
  constructor(
    @Inject(DATABASE) private readonly database: DatabaseHandle,
    private readonly audit: AuditService,
  ) {}

  async listForUser(userId: string): Promise<WorkspaceSummary[]> {
    const rows = await this.database.db
      .select({ workspace: workspaces, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(asc(workspaces.createdAt));
    return rows.map((r) => toSummary(r.workspace, r.role));
  }

  /** The caller's role in a workspace, or null when they are not a member. */
  async getRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    const [row] = await this.database.db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      )
      .limit(1);
    return row?.role ?? null;
  }

  async getDetail(workspaceId: string, role: WorkspaceRole): Promise<WorkspaceDetail> {
    const [w] = await this.database.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!w) throw new NotFoundException('Workspace not found.');
    return {
      ...toSummary(w, role),
      settings: workspaceSettingsSchema.parse(w.settings),
      permissions: [...rolePermissions[role]].sort(),
      createdAt: w.createdAt.toISOString(),
    };
  }

  async updateSettings(
    workspaceId: string,
    role: WorkspaceRole,
    actorUserId: string,
    input: UpdateWorkspaceSettings,
    requestId: string,
  ) {
    await this.database.db.transaction(async (tx) => {
      const [w] = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .for('update');
      if (!w) throw new NotFoundException('Workspace not found.');
      const settings = workspaceSettingsSchema.parse(w.settings);
      if (input.widgets) settings.widgets = input.widgets;
      if (input.checklistDismissed !== undefined)
        settings.checklistDismissed = input.checklistDismissed;
      await tx
        .update(workspaces)
        .set({ settings, ...(input.name ? { name: input.name } : {}) })
        .where(eq(workspaces.id, workspaceId));
      await this.audit.record(
        {
          action: 'workspace.updated',
          actorUserId,
          workspaceId,
          targetType: 'workspace',
          targetId: workspaceId,
          metadata: { fields: Object.keys(input) },
          requestId,
        },
        tx,
      );
    });
    return this.getDetail(workspaceId, role);
  }

  /**
   * Complete onboarding in the caller's transaction: save profile and preferences, create the
   * personal workspace and the owner membership. Idempotent: a repeat returns the existing
   * personal workspace with `created: false`.
   */
  async completeOnboarding(
    tx: Database,
    userId: string,
    input: CompleteOnboardingParsed,
    requestId: string,
  ): Promise<{ workspace: WorkspaceSummary; created: boolean }> {
    // Serialize concurrent attempts for the same user.
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for('update');
    if (!user) throw new NotFoundException('User not found.');

    const [existing] = await tx
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.createdByUserId, userId), eq(workspaces.type, 'personal')))
      .limit(1);

    await tx
      .update(users)
      .set({
        name: input.name,
        locale: input.locale,
        theme: input.theme,
        onboardedAt: new Date(),
      })
      .where(eq(users.id, userId));

    if (existing) return { workspace: toSummary(existing, 'owner'), created: false };

    const settings = {
      objectives: input.objectives,
      widgets: defaultWidgets(input.objectives),
      checklistDismissed: false,
    };
    const [created] = await tx
      .insert(workspaces)
      .values({ type: 'personal', name: input.workspaceName, settings, createdByUserId: userId })
      .returning();
    if (!created) throw new ConflictException('Could not create the workspace.');
    await tx.insert(workspaceMembers).values({ workspaceId: created.id, userId, role: 'owner' });
    await this.audit.record(
      {
        action: 'workspace.created',
        actorUserId: userId,
        workspaceId: created.id,
        targetType: 'workspace',
        targetId: created.id,
        metadata: { type: 'personal', objectives: input.objectives },
        requestId,
      },
      tx,
    );
    return { workspace: toSummary(created, 'owner'), created: true };
  }
}
