import { Module } from '@nestjs/common';
import { FeaturesModule } from '../features/features.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { TaxController } from './tax.controller.js';
import { TaxService } from './tax.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule],
  controllers: [TaxController],
  providers: [TaxService],
})
export class TaxModule {}
