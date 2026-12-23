import { Body, Controller, Get, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  auditQuerySchema,
  updateWorkspaceSettingsSchema,
  type AuditQuery,
  type UpdateWorkspaceSettings,
} from '@ajkerhisab/contracts';
import { CurrentUser, CurrentWorkspace, RequirePermission } from '../../common/decorators.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { AuditService } from '../audit/audit.service.js';
import { WorkspaceGuard } from './workspace.guard.js';
import { WorkspacesService } from './workspaces.service.js';

@ApiTags('workspaces')
@Controller('v1')
export class WorkspacesController {
  constructor(
    private readonly workspaces: WorkspacesService,
    private readonly audit: AuditService,
  ) {}

  @Get('workspaces')
  async list(@CurrentUser() user: AuthUser) {
    return { workspaces: await this.workspaces.listForUser(user.id) };
  }

  @Get('workspaces/:workspaceId')
  @UseGuards(WorkspaceGuard)
  @RequirePermission('workspace.read')
  get(@CurrentWorkspace() ws: WorkspaceContext) {
    return this.workspaces.getDetail(ws.id, ws.role);
  }

  @Patch('workspaces/:workspaceId')
  @UseGuards(WorkspaceGuard)
  @RequirePermission('workspace.update')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: updateWorkspaceSettingsSchema }) body: UpdateWorkspaceSettings,
    @Req() req: AppRequest,
  ) {
    return this.workspaces.updateSettings(ws.id, ws.role, user.id, body, req.requestId);
  }

  @Get('workspaces/:workspaceId/activity')
  @UseGuards(WorkspaceGuard)
  @RequirePermission('audit.read')
  activity(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Query({ schema: auditQuerySchema }) query: AuditQuery,
  ) {
    return this.audit.listForWorkspace(ws.id, user.id, query.cursor, query.limit, {
      area: query.area,
      actor: query.actor,
      from: query.from,
      to: query.to,
      clientId: query.client,
    });
  }
}
