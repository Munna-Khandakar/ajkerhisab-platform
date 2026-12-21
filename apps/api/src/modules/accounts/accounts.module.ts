import { Module } from '@nestjs/common';
import { FeaturesModule } from '../features/features.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';
import { GroupsService } from './groups.service.js';
import { ReconciliationsService } from './reconciliations.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule, LedgerModule],
  controllers: [AccountsController],
  providers: [AccountsService, GroupsService, ReconciliationsService],
  exports: [AccountsService],
})
export class AccountsModule {}
