import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  createAllocationSchema,
  createGoalSchema,
  goalListQuerySchema,
  updateGoalSchema,
  uuidSchema,
  type CreateAllocation,
  type CreateGoal,
  type UpdateGoal,
} from '@ajkerhisab/contracts';
import type { z } from 'zod';
import {
  CurrentUser,
  CurrentWorkspace,
  IdempotencyKey,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { IdempotencyService } from '../ledger/idempotency.service.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { GoalsService } from './goals.service.js';

/** Savings goals with virtual allocations (Personal Finance, FR-GOAL-*). No money moves. */
@ApiTags('goals')
@Controller('v1/workspaces/:workspaceId/goals')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class GoalsController {
  constructor(
    private readonly goals: GoalsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @RequirePermission('finance.read')
  list(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: goalListQuerySchema }) query: z.infer<typeof goalListQuerySchema>,
  ) {
    return this.goals.list(ws.id, query.includeArchived);
  }

  /** Create a goal; an initial amount is recorded as its first allocation. */
  @Post()
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Body({ schema: createGoalSchema }) body: CreateGoal,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'goals.create',
      body,
      (tx) => this.goals.create(tx, ws.id, user.id, body, req.requestId),
    );
    return result;
  }

  @Get(':goalId')
  @RequirePermission('finance.read')
  get(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('goalId', { schema: uuidSchema }) goalId: string,
  ) {
    return this.goals.get(ws.id, goalId);
  }

  /** Details and lifecycle (complete, reopen, archive, restore). */
  @Patch(':goalId')
  @RequirePermission('finance.write')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('goalId', { schema: uuidSchema }) goalId: string,
    @Body({ schema: updateGoalSchema }) body: UpdateGoal,
    @Req() req: AppRequest,
  ) {
    return this.goals.update(ws.id, user.id, goalId, body, req.requestId);
  }

  @Get(':goalId/allocations')
  @RequirePermission('finance.read')
  allocations(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('goalId', { schema: uuidSchema }) goalId: string,
  ) {
    return this.goals.allocations(ws.id, goalId);
  }

  /** Add savings or withdraw them; returns the updated goal. */
  @Post(':goalId/allocations')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async allocate(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('goalId', { schema: uuidSchema }) goalId: string,
    @Body({ schema: createAllocationSchema }) body: CreateAllocation,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'goals.allocate',
      { goalId, ...body },
      (tx) => this.goals.allocate(tx, ws.id, user.id, goalId, body, req.requestId),
    );
    return result;
  }
}
