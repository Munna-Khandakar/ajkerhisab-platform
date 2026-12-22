import { Module } from '@nestjs/common';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { FeaturesModule } from '../features/features.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ReportsController } from './reports.controller.js';
import { PlanningReportsService } from './planning-reports.service.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule, BudgetsModule],
  controllers: [ReportsController],
  providers: [ReportsService, PlanningReportsService],
})
export class ReportsModule {}
