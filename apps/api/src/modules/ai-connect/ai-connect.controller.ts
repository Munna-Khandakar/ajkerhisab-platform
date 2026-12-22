import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { fromNodeHeaders } from 'better-auth/node';
import {
  aiConsentApproveSchema,
  aiConsentContextQuerySchema,
  aiConsentDenySchema,
  type AiConsentApprove,
  type AiConsentContext,
  type AiConsentContextQuery,
  type AiConsentDeny,
  type AiConsentResult,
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
 * The AI Connect consent screen (FR-AI-002). Better Auth redirects the browser to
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
}
