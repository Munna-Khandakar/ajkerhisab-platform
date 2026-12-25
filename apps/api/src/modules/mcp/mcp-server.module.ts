import { Module } from '@nestjs/common';
import { McpModule } from '@nestjs/mcp';
import { BearerOnly } from '../../common/decorators.js';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { AccountsModule } from '../accounts/accounts.module.js';
import { AiConnectModule } from '../ai-connect/ai-connect.module.js';
import { AiConnectService } from '../ai-connect/ai-connect.service.js';
import { BillsModule } from '../bills/bills.module.js';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { FeaturesModule } from '../features/features.module.js';
import { GoalsModule } from '../goals/goals.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { OrganizeModule } from '../organize/organize.module.js';
import { SummaryModule } from '../summary/summary.module.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { AI_TOOL_LIMITS, AiToolGate, DEFAULT_AI_TOOL_LIMITS } from './ai-tool-gate.js';
import { AiReadTools } from './ai-read-tools.js';
import { OpenAiChallengeController } from './openai-challenge.controller.js';
import { AiToolExplorerController } from './ai-tool-explorer.controller.js';
import { AiWriteTools } from './ai-write-tools.js';
import { mcpOptions } from './mcp-options.js';

/**
 * The MCP endpoint for AI applications (P6-03, ADR-0010, MCP.md). Bearer tokens only: the
 * session guard and cookie CSRF check skip it, and every request's token is checked against
 * an active AI grant before any tool runs.
 */
@Module({
  imports: [
    AiConnectModule,
    WorkspacesModule,
    FeaturesModule,
    AccountsModule,
    TransactionsModule,
    SummaryModule,
    BudgetsModule,
    GoalsModule,
    BillsModule,
    LedgerModule,
    OrganizeModule,
    McpModule.forRootAsync({
      path: 'mcp',
      decorators: [BearerOnly()],
      imports: [AiConnectModule],
      inject: [APP_ENV, AiConnectService],
      useFactory: (env: AppEnv, aiConnect: AiConnectService) => mcpOptions(env, aiConnect),
    }),
  ],
  controllers: [AiToolExplorerController, OpenAiChallengeController],
  providers: [
    AiToolGate,
    AiReadTools,
    AiWriteTools,
    { provide: AI_TOOL_LIMITS, useValue: DEFAULT_AI_TOOL_LIMITS },
  ],
})
export class McpServerModule {}
