import { Body, Controller, Delete, Get, Put, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { updateDashboardLayoutSchema, type UpdateDashboardLayout } from '@ajkerhisab/contracts';
import {
  CurrentUser,
  CurrentWorkspace,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import type { AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { DashboardService } from './dashboard.service.js';

/**
 * The dashboard: each member's own widget layout, and insights for the current month. Viewers
 * may arrange their own dashboard; a layout never changes what anyone else sees.
 */
@ApiTags('dashboard')
@Controller('v1/workspaces/:workspaceId/dashboard')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('layout')
  @RequirePermission('finance.read')
  layout(@CurrentWorkspace() ws: WorkspaceContext, @CurrentUser() user: AuthUser) {
    return this.dashboard.layout(ws.id, user.id);
  }

  @Put('layout')
  @RequirePermission('finance.read')
  save(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: updateDashboardLayoutSchema }) body: UpdateDashboardLayout,
  ) {
    return this.dashboard.saveLayout(ws.id, user.id, body.widgets);
  }

  /** Back to the default layout. */
  @Delete('layout')
  @RequirePermission('finance.read')
  reset(@CurrentWorkspace() ws: WorkspaceContext, @CurrentUser() user: AuthUser) {
    return this.dashboard.saveLayout(ws.id, user.id, null);
  }

  @Get('insights')
  @RequirePermission('finance.read')
  insights(@CurrentWorkspace() ws: WorkspaceContext) {
    return this.dashboard.insights(ws.id);
  }
}
