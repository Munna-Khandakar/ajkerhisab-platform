import { Module } from '@nestjs/common';
import { FeaturesModule } from '../features/features.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ImportsController } from './imports.controller.js';
import { ImportsService } from './imports.service.js';
import { TransactionsController } from './transactions.controller.js';
import { TransactionsService } from './transactions.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule, LedgerModule],
  controllers: [TransactionsController, ImportsController],
  providers: [TransactionsService, ImportsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}
