import { Module } from '@nestjs/common';
import { BillsModule } from '../bills/bills.module.js';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { DebtsModule } from '../debts/debts.module.js';
import { FeaturesModule } from '../features/features.module.js';
import { GoalsModule } from '../goals/goals.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule, BudgetsModule, BillsModule, DebtsModule, GoalsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
