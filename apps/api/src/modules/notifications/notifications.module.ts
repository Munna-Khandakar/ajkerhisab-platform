import { Module } from '@nestjs/common';
import { BillsModule } from '../bills/bills.module.js';
import { BudgetsModule } from '../budgets/budgets.module.js';
import { DebtsModule } from '../debts/debts.module.js';
import { FeaturesModule } from '../features/features.module.js';
import { RecurringModule } from '../recurring/recurring.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [
    WorkspacesModule,
    FeaturesModule,
    BillsModule,
    RecurringModule,
    DebtsModule,
    BudgetsModule,
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
