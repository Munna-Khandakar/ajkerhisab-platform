import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { fromNodeHeaders } from 'better-auth/node';
import {
  aiActivityQuerySchema,
  aiConsentApproveSchema,
  aiConsentContextQuerySchema,
  aiConsentDenySchema,
  uuidSchema,
  type AiActivityQuery,
  type AiApplication,
  type AiConnectOverview,
  type AiConsentApprove,
  type AiConsentContext,
  type AiConsentContextQuery,
  type AiConsentDeny,
  type AiConsentResult,
  type AiToolCallPage,
} from '@ajkerhisab/contracts';
import {
  CurrentUser,
  CurrentWorkspace,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { AI_CONNECT_FEATURE, AiConnectService } from './ai-connect.service.js';

/**
 * AI Connect: connected applications (FR-AI-006/007) and the consent screen (FR-AI-002).
 * The consent screen: Better Auth redirects the browser to
 * /connect/consent with a signed query; the page reads the context here and posts the
 * user's decision. Signing in alone grants nothing: only an approval creates a grant.
 */
@ApiTags('ai-connect')
@Controller('v1')
export class AiConnectController {
  constructor(private readonly ai: AiConnectService) {}

  @Get('ai-connect/consent')
  context(
    @CurrentUser() user: AuthUser,
    @Query({ schema: aiConsentContextQuerySchema }) query: AiConsentContextQuery,
  ): Promise<AiConsentContext> {
    return this.ai.consentContext(user.id, query.client_id, query.scope);
  }

  @Post('workspaces/:workspaceId/ai-connect/consent/approve')
  @HttpCode(200)
  @UseGuards(WorkspaceGuard, FeatureGuard)
  @RequireFeature(AI_CONNECT_FEATURE)
  @RequirePermission('ai.connect')
  approve(
    @CurrentUser() user: AuthUser,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Body({ schema: aiConsentApproveSchema }) body: AiConsentApprove,
    @Req() req: AppRequest,
  ): Promise<AiConsentResult> {
    return this.ai.approve(
      ws.id,
      user.id,
      body.oauthQuery,
      body.scopes,
      fromNodeHeaders(req.headers),
      req.requestId,
    );
  }

  /** Denying never needs AI Connect to be on: the application must always get an answer. */
  @Post('ai-connect/consent/deny')
  @HttpCode(200)
  deny(
    @CurrentUser() user: AuthUser,
    @Body({ schema: aiConsentDenySchema }) body: AiConsentDeny,
    @Req() req: AppRequest,
  ): Promise<AiConsentResult> {
    return this.ai.deny(user.id, body.oauthQuery, fromNodeHeaders(req.headers), req.requestId);
  }

  /**
   * Connected applications. Not gated on the feature: with AI Connect off you still see (and
   * keep the history of) what was connected. Any member sees only their own grants.
   */
  @Get('workspaces/:workspaceId/ai-connect')
  @UseGuards(WorkspaceGuard)
  @RequirePermission('workspace.read')
  overview(
    @CurrentUser() user: AuthUser,
    @CurrentWorkspace() ws: WorkspaceContext,
  ): Promise<AiConnectOverview> {
    return this.ai.overview(ws.id, user.id);
  }

  /** Disconnect an application. Always allowed for your own grant, even with AI Connect off. */
  @Post('workspaces/:workspaceId/ai-connect/applications/:grantId/revoke')
  @HttpCode(200)
  @UseGuards(WorkspaceGuard)
  @RequirePermission('workspace.read')
  revoke(
    @CurrentUser() user: AuthUser,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('grantId', { schema: uuidSchema }) grantId: string,
    @Req() req: AppRequest,
  ): Promise<AiApplication> {
    return this.ai.revoke(ws.id, user.id, grantId, req.requestId);
  }

  /** Your applications' tool calls with their results (FR-AI-008). Not feature-gated. */
  @Get('workspaces/:workspaceId/ai-connect/activity')
  @UseGuards(WorkspaceGuard)
  @RequirePermission('workspace.read')
  activity(
    @CurrentUser() user: AuthUser,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: aiActivityQuerySchema }) query: AiActivityQuery,
  ): Promise<AiToolCallPage> {
    return this.ai.activity(ws.id, user.id, query);
  }
}
