import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  featureKeySchema,
  setFeatureEnabledSchema,
  type SetFeatureEnabled,
} from '@ajkerhisab/contracts';
import { CurrentUser, CurrentWorkspace, RequirePermission } from '../../common/decorators.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { FeaturesService } from './features.service.js';

@ApiTags('features')
@Controller('v1')
export class FeaturesController {
  constructor(private readonly features: FeaturesService) {}

  @Get('workspaces/:workspaceId/features')
  @UseGuards(WorkspaceGuard)
  @RequirePermission('features.read')
  async list(@CurrentWorkspace() ws: WorkspaceContext, @CurrentUser() user: AuthUser) {
    return { features: await this.features.listForWorkspace(ws.id, user.id) };
  }

  @Put('workspaces/:workspaceId/features/:featureKey')
  @UseGuards(WorkspaceGuard)
  @RequirePermission('features.manage')
  async setEnabled(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('featureKey', { schema: featureKeySchema }) featureKey: string,
    @Body({ schema: setFeatureEnabledSchema }) body: SetFeatureEnabled,
    @Req() req: AppRequest,
  ) {
    await this.features.setEnabled(ws.id, featureKey, body.enabled, user.id, req.requestId);
    return { features: await this.features.listForWorkspace(ws.id, user.id) };
  }

  @Put('features/:featureKey/interest')
  @HttpCode(HttpStatus.NO_CONTENT)
  async registerInterest(
    @CurrentUser() user: AuthUser,
    @Param('featureKey', { schema: featureKeySchema }) featureKey: string,
    @Req() req: AppRequest,
  ) {
    await this.features.setInterest(user.id, featureKey, true, req.requestId);
  }

  @Delete('features/:featureKey/interest')
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdrawInterest(
    @CurrentUser() user: AuthUser,
    @Param('featureKey', { schema: featureKeySchema }) featureKey: string,
    @Req() req: AppRequest,
  ) {
    await this.features.setInterest(user.id, featureKey, false, req.requestId);
  }
}
