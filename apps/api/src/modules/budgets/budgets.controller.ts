import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  budgetListQuerySchema,
  copyBudgetsSchema,
  createBudgetSchema,
  updateBudgetSchema,
  uuidSchema,
  type BudgetListQuery,
  type CopyBudgets,
  type CreateBudget,
  type UpdateBudget,
} from '@ajkerhisab/contracts';
import {
  CurrentUser,
  CurrentWorkspace,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { BudgetsService } from './budgets.service.js';

/** Monthly budgets (Personal Finance, FR-BUD-*). Plans only: no money moves. */
@ApiTags('budgets')
@Controller('v1/workspaces/:workspaceId/budgets')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get()
  @RequirePermission('finance.read')
  list(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: budgetListQuerySchema }) query: BudgetListQuery,
  ) {
    return this.budgets.list(ws.id, query.month);
  }

  @Post()
  @RequirePermission('finance.write')
  create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: createBudgetSchema }) body: CreateBudget,
    @Req() req: AppRequest,
  ) {
    return this.budgets.create(ws.id, user.id, body, req.requestId);
  }

  /** Copy the previous month's budgets into `month`, keeping the ones it already has. */
  @Post('copy')
  @HttpCode(200)
  @RequirePermission('finance.write')
  copy(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: copyBudgetsSchema }) body: CopyBudgets,
    @Req() req: AppRequest,
  ) {
    return this.budgets.copy(ws.id, user.id, body, req.requestId);
  }

  @Patch(':budgetId')
  @RequirePermission('finance.write')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('budgetId', { schema: uuidSchema }) budgetId: string,
    @Body({ schema: updateBudgetSchema }) body: UpdateBudget,
    @Req() req: AppRequest,
  ) {
    return this.budgets.update(ws.id, user.id, budgetId, body, req.requestId);
  }

  @Delete(':budgetId')
  @HttpCode(204)
  @RequirePermission('finance.write')
  async remove(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('budgetId', { schema: uuidSchema }) budgetId: string,
    @Req() req: AppRequest,
  ) {
    await this.budgets.remove(ws.id, user.id, budgetId, req.requestId);
  }
}
