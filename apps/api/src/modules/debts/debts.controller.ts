import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import {
  createDebtSchema,
  debtListQuerySchema,
  repayDebtSchema,
  updateDebtSchema,
  uuidSchema,
  type CreateDebt,
  type RepayDebt,
  type UpdateDebt,
} from '@ajkerhisab/contracts';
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
import { DebtsService } from './debts.service.js';

/** Money borrowed and lent (FR-DEBT-*). Every financial change takes an Idempotency-Key. */
@ApiTags('debts')
@Controller('v1/workspaces/:workspaceId/debts')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class DebtsController {
  constructor(
    private readonly debts: DebtsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @RequirePermission('finance.read')
  list(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: debtListQuerySchema }) query: z.infer<typeof debtListQuerySchema>,
  ) {
    return this.debts.list(ws.id, query.direction, query.includeClosed);
  }

  /** Record a debt: money moved through an account now, or already owed. */
  @Post()
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Body({ schema: createDebtSchema }) body: CreateDebt,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'debts.create',
      body,
      (tx) => this.debts.create(tx, ws.id, user.id, body, req.requestId),
    );
    return result;
  }

  @Get(':debtId')
  @RequirePermission('finance.read')
  get(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('debtId', { schema: uuidSchema }) id: string,
  ) {
    return this.debts.get(ws.id, id);
  }

  /** Name, counterparty and due date. */
  @Patch(':debtId')
  @RequirePermission('finance.write')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('debtId', { schema: uuidSchema }) id: string,
    @Body({ schema: updateDebtSchema }) body: UpdateDebt,
    @Req() req: AppRequest,
  ) {
    return this.debts.update(ws.id, user.id, id, body, req.requestId);
  }

  @Get(':debtId/movements')
  @RequirePermission('finance.read')
  movements(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('debtId', { schema: uuidSchema }) id: string,
  ) {
    return this.debts.movements(ws.id, id);
  }

  /** A repayment (borrowed) or collection (lent), with optional interest. */
  @Post(':debtId/repay')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async repay(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('debtId', { schema: uuidSchema }) id: string,
    @Body({ schema: repayDebtSchema }) body: RepayDebt,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'debts.repay',
      { id, ...body },
      (tx) => this.debts.repay(tx, ws.id, user.id, id, body, req.requestId),
    );
    return result;
  }

  @Post(':debtId/repayments/:entryId/reverse')
  @HttpCode(200)
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async reverse(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('debtId', { schema: uuidSchema }) id: string,
    @Param('entryId', { schema: uuidSchema }) entryId: string,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'debts.reverse',
      { id, entryId },
      (tx) => this.debts.reverseRepayment(tx, ws.id, user.id, id, entryId, req.requestId),
    );
    return result;
  }

  /** Recorded by mistake: reverse the opening. Only without posted repayments. */
  @Post(':debtId/cancel')
  @HttpCode(200)
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async cancel(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('debtId', { schema: uuidSchema }) id: string,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'debts.cancel',
      { id },
      (tx) => this.debts.cancel(tx, ws.id, user.id, id, req.requestId),
    );
    return result;
  }
}
