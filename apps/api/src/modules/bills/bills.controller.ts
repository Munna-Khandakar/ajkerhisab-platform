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
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import {
  billListQuerySchema,
  createBillSchema,
  payBillSchema,
  updateBillSchema,
  uuidSchema,
  type CreateBill,
  type PayBill,
  type UpdateBill,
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
import { BillsService } from './bills.service.js';

/** Bills and subscriptions (FR-BILL-*). Payments are expenses linked to the bill. */
@ApiTags('bills')
@Controller('v1/workspaces/:workspaceId/bills')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class BillsController {
  constructor(
    private readonly bills: BillsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @RequirePermission('finance.read')
  list(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: billListQuerySchema }) query: z.infer<typeof billListQuerySchema>,
  ) {
    return this.bills.list(ws.id, query.view);
  }

  /** A bill is a plan and posts nothing, so creating one takes no Idempotency-Key. */
  @Post()
  @RequirePermission('finance.write')
  create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: createBillSchema }) body: CreateBill,
    @Req() req: AppRequest,
  ) {
    return this.bills.create(ws.id, user.id, body, req.requestId);
  }

  @Get(':billId')
  @RequirePermission('finance.read')
  get(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('billId', { schema: uuidSchema }) id: string,
  ) {
    return this.bills.get(ws.id, id);
  }

  @Patch(':billId')
  @RequirePermission('finance.write')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('billId', { schema: uuidSchema }) id: string,
    @Body({ schema: updateBillSchema }) body: UpdateBill,
    @Req() req: AppRequest,
  ) {
    return this.bills.update(ws.id, user.id, id, body, req.requestId);
  }

  /** Only a bill with no payments or history. */
  @Delete(':billId')
  @HttpCode(204)
  @RequirePermission('finance.write')
  async remove(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('billId', { schema: uuidSchema }) id: string,
    @Req() req: AppRequest,
  ) {
    await this.bills.remove(ws.id, user.id, id, req.requestId);
  }

  @Get(':billId/payments')
  @RequirePermission('finance.read')
  payments(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('billId', { schema: uuidSchema }) id: string,
  ) {
    return this.bills.payments(ws.id, id);
  }

  /** Record a full or partial payment as an expense. */
  @Post(':billId/pay')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async pay(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('billId', { schema: uuidSchema }) id: string,
    @Body({ schema: payBillSchema }) body: PayBill,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'bills.pay',
      { id, ...body },
      (tx) => this.bills.pay(tx, ws.id, user.id, id, body, req.requestId),
    );
    return result;
  }

  /** Settle without paying the rest; nothing is recorded. */
  @Post(':billId/close')
  @HttpCode(200)
  @RequirePermission('finance.write')
  close(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('billId', { schema: uuidSchema }) id: string,
    @Req() req: AppRequest,
  ) {
    return this.bills.close(ws.id, user.id, id, req.requestId);
  }
}
