import { Module } from '@nestjs/common';
import { FeaturesModule } from '../features/features.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { CategoriesService } from './categories.service.js';
import { OrganizeDefaultsService } from './organize-defaults.service.js';
import { OrganizeController } from './organize.controller.js';
import { PayeesService } from './payees.service.js';
import { TagsService } from './tags.service.js';

@Module({
  imports: [WorkspacesModule, FeaturesModule],
  controllers: [OrganizeController],
  providers: [OrganizeDefaultsService, CategoriesService, PayeesService, TagsService],
  exports: [OrganizeDefaultsService, CategoriesService, PayeesService],
})
export class OrganizeModule {}
