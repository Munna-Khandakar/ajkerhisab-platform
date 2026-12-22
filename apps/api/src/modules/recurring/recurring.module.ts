import { Module } from '@nestjs/common';
import { FeaturesModule } from '../features/features.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { RecurringController } from './recurring.controller.js';
import { RecurringService } from './recurring.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule, LedgerModule, TransactionsModule],
  controllers: [RecurringController],
  providers: [RecurringService],
  exports: [RecurringService],
})
export class RecurringModule {}
