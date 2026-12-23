import { Module } from '@nestjs/common';
import { FeaturesModule } from '../features/features.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { SummaryController } from './summary.controller.js';
import { SummaryService } from './summary.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule],
  controllers: [SummaryController],
  providers: [SummaryService],
  exports: [SummaryService],
})
export class SummaryModule {}
