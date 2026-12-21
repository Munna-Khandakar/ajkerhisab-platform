import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createCategorySchema,
  createPayeeSchema,
  createTagSchema,
  organizeListQuerySchema,
  updateCategorySchema,
  updatePayeeSchema,
  updateTagSchema,
  uuidSchema,
  type UpdateCategory,
  type UpdatePayee,
  type UpdateTag,
} from '@ajkerhisab/contracts';
import type { z } from 'zod';
import {
  CurrentUser,
  CurrentWorkspace,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { CategoriesService } from './categories.service.js';
import { PayeesService } from './payees.service.js';
import { TagsService } from './tags.service.js';

type ListQuery = z.output<typeof organizeListQuerySchema>;

/**
 * Categories, payees and tags of a workspace (Personal Finance, FR-ORG-*). They organize
 * records and never move money, so writes need no idempotency key. Nothing is deleted:
 * PATCH `{ archived: true }` archives and `{ archived: false }` restores.
 */
@ApiTags('organize')
@Controller('v1/workspaces/:workspaceId')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class OrganizeController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly payees: PayeesService,
    private readonly tags: TagsService,
  ) {}

  @Get('categories')
  @RequirePermission('finance.read')
  async listCategories(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Query({ schema: organizeListQuerySchema }) query: ListQuery,
  ) {
    return { categories: await this.categories.list(ws.id, user.id, query.includeArchived) };
  }

  @Post('categories')
  @RequirePermission('finance.write')
  createCategory(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: createCategorySchema }) body: z.output<typeof createCategorySchema>,
    @Req() req: AppRequest,
  ) {
    return this.categories.create(ws.id, user.id, body, req.requestId);
  }

  @Patch('categories/:categoryId')
  @RequirePermission('finance.write')
  updateCategory(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('categoryId', { schema: uuidSchema }) categoryId: string,
    @Body({ schema: updateCategorySchema }) body: UpdateCategory,
    @Req() req: AppRequest,
  ) {
    return this.categories.update(ws.id, user.id, categoryId, body, req.requestId);
  }

  @Get('payees')
  @RequirePermission('finance.read')
  async listPayees(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: organizeListQuerySchema }) query: ListQuery,
  ) {
    return { payees: await this.payees.list(ws.id, query.includeArchived) };
  }

  @Post('payees')
  @RequirePermission('finance.write')
  createPayee(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: createPayeeSchema }) body: z.output<typeof createPayeeSchema>,
    @Req() req: AppRequest,
  ) {
    return this.payees.create(ws.id, user.id, body, req.requestId);
  }

  @Patch('payees/:payeeId')
  @RequirePermission('finance.write')
  updatePayee(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('payeeId', { schema: uuidSchema }) payeeId: string,
    @Body({ schema: updatePayeeSchema }) body: UpdatePayee,
    @Req() req: AppRequest,
  ) {
    return this.payees.update(ws.id, user.id, payeeId, body, req.requestId);
  }

  @Get('tags')
  @RequirePermission('finance.read')
  async listTags(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Query({ schema: organizeListQuerySchema }) query: ListQuery,
  ) {
    return { tags: await this.tags.list(ws.id, user.id, query.includeArchived) };
  }

  @Post('tags')
  @RequirePermission('finance.write')
  createTag(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: createTagSchema }) body: z.output<typeof createTagSchema>,
    @Req() req: AppRequest,
  ) {
    return this.tags.create(ws.id, user.id, body, req.requestId);
  }

  @Patch('tags/:tagId')
  @RequirePermission('finance.write')
  updateTag(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('tagId', { schema: uuidSchema }) tagId: string,
    @Body({ schema: updateTagSchema }) body: UpdateTag,
    @Req() req: AppRequest,
  ) {
    return this.tags.update(ws.id, user.id, tagId, body, req.requestId);
  }
}
