import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { markNotificationsReadSchema, type MarkNotificationsRead } from '@ajkerhisab/contracts';
import {
  CurrentUser,
  CurrentWorkspace,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import type { AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { NotificationsService } from './notifications.service.js';

/** In-app reminders: bills, scheduled transactions, debts and budgets needing attention. */
@ApiTags('notifications')
@Controller('v1/workspaces/:workspaceId/notifications')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @RequirePermission('finance.read')
  list(@CurrentWorkspace() ws: WorkspaceContext, @CurrentUser() user: AuthUser) {
    return this.notifications.list(ws.id, user.id);
  }

  @Post('read')
  @HttpCode(200)
  @RequirePermission('finance.read')
  markRead(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: markNotificationsReadSchema }) body: MarkNotificationsRead,
  ) {
    return this.notifications.markRead(ws.id, user.id, body.keys);
  }

  @Post('read-all')
  @HttpCode(200)
  @RequirePermission('finance.read')
  markAllRead(@CurrentWorkspace() ws: WorkspaceContext, @CurrentUser() user: AuthUser) {
    return this.notifications.markRead(ws.id, user.id, null);
  }
}
