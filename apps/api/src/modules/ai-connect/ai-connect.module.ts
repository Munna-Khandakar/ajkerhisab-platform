import { Module } from '@nestjs/common';
import { FeaturesModule } from '../features/features.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { AiConnectController } from './ai-connect.controller.js';
import { AiConnectService } from './ai-connect.service.js';

/** AI Connect (Phase 6): consent, grants and the MCP access check. MCP tools arrive in P6-03. */
@Module({
  imports: [WorkspacesModule, FeaturesModule],
  controllers: [AiConnectController],
  providers: [AiConnectService],
  exports: [AiConnectService],
})
export class AiConnectModule {}
