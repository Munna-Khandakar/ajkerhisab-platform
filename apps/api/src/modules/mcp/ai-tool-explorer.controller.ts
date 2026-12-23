import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  aiReadToolInputSchemas,
  aiReadTools,
  aiToolScopes,
  uuidSchema,
  type AiReadTool,
  type AiToolTestResult,
} from '@ajkerhisab/contracts';
import { CurrentUser, CurrentWorkspace, RequirePermission } from '../../common/decorators.js';
import type { AuthUser, WorkspaceContext } from '../../common/request.js';
import { AiConnectService } from '../ai-connect/ai-connect.service.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { AiReadTools } from './ai-read-tools.js';
import { AiToolGate } from './ai-tool-gate.js';

const readTools = new Set<string>(aiReadTools);

/**
 * Tool explorer (P6-06, FR-AI-010): you run a read tool with one of your applications' own
 * permissions and see exactly what it would get. Only your own active grants in this
 * workspace, only tools whose scope you allowed it, and only read tools: recording a
 * transaction here would create a real one. Runs are audited as `ai_tool.tested` by you.
 */
@ApiTags('ai-connect')
@Controller('v1')
export class AiToolExplorerController {
  constructor(
    @Inject(AiConnectService) private readonly ai: AiConnectService,
    @Inject(AiToolGate) private readonly gate: AiToolGate,
    @Inject(AiReadTools) private readonly tools: AiReadTools,
  ) {}

  @Post('workspaces/:workspaceId/ai-connect/applications/:grantId/tools/:tool/test')
  @HttpCode(200)
  @UseGuards(WorkspaceGuard)
  @RequirePermission('workspace.read')
  async test(
    @CurrentUser() user: AuthUser,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('grantId', { schema: uuidSchema }) grantId: string,
    @Param('tool') tool: string,
    @Body() body: unknown,
  ): Promise<AiToolTestResult> {
    if (!readTools.has(tool)) {
      throw new BadRequestException({
        code: 'tool_not_testable',
        message:
          'Only read tools run in the tool explorer. Ask your AI application to record a transaction.',
      });
    }
    const name = tool as AiReadTool;
    const parsed = aiReadToolInputSchemas[name].safeParse(body ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        error: 'Bad Request',
        message: 'The request is invalid.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const caller = await this.ai.explorerCaller(ws.id, user.id, grantId, aiToolScopes[name]);
    const reader = this.tools.readers[name] as (
      input: unknown,
      c: typeof caller,
    ) => Promise<object>;
    const result = await this.gate.test(name, caller, (c) => reader(parsed.data, c));
    return {
      tool: name,
      isError: result.isError === true,
      result: result.structuredContent ?? {},
    };
  }
}
