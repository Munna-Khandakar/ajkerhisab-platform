import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  createRefundSchema,
  createTransactionSchema,
  transactionExportQuerySchema,
  transactionListQuerySchema,
  updateTransactionSchema,
  uuidSchema,
  type CreateRefund,
  type TransactionExportQuery,
  type TransactionListQuery,
  type UpdateTransaction,
} from '@ajkerhisab/contracts';
import type { z } from 'zod';
import {
  CurrentUser,
  CurrentWorkspace,
  IdempotencyKey,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import { todayInDhaka } from '../../common/dates.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { IdempotencyService } from '../ledger/idempotency.service.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { TransactionsService } from './transactions.service.js';

/**
 * Transactions (Personal Finance): income, expense, transfers, card payments and refunds, plus
 * reversal. Writes are financial: they require an Idempotency-Key, and a retry with the same
 * key returns the original result.
 */
@ApiTags('transactions')
@Controller('v1/workspaces/:workspaceId/transactions')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class TransactionsController {
  constructor(
    private readonly transactions: TransactionsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @RequirePermission('finance.read')
  list(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: transactionListQuerySchema }) query: TransactionListQuery,
  ) {
    return this.transactions.list(ws.id, query);
  }

  @Post()
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Body({ schema: createTransactionSchema }) body: z.output<typeof createTransactionSchema>,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'transactions.create',
      body,
      (tx) =>
        this.transactions.create(
          tx,
          ws.id,
          user.id,
          { ...body, amount: BigInt(body.amount) },
          req.requestId,
        ),
    );
    return result;
  }

  /** CSV of the transactions matching the list's filters (FR-TX-011). Declared before `:id`. */
  @Get('export')
  @RequirePermission('finance.read')
  @ApiProduces('text/csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async export(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Query({ schema: transactionExportQuerySchema }) query: TransactionExportQuery,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const { csv } = await this.transactions.exportCsv(ws.id, user.id, query, req.requestId);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ajkerhisab-transactions-${todayInDhaka()}.csv"`,
    );
    return csv;
  }

  @Get(':transactionId')
  @RequirePermission('finance.read')
  get(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('transactionId', { schema: uuidSchema }) transactionId: string,
  ) {
    return this.transactions.get(ws.id, transactionId);
  }

  @Patch(':transactionId')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('transactionId', { schema: uuidSchema }) transactionId: string,
    @Body({ schema: updateTransactionSchema }) body: UpdateTransaction,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      // The id is part of the operation, so one key can't be replayed against another entry.
      `transactions.update:${transactionId}`,
      body,
      (tx) => this.transactions.update(tx, ws.id, user.id, transactionId, body, req.requestId),
    );
    return result;
  }

  /** Refund an unsplit expense (FR-TX-005). Returns the new refund. */
  @Post(':transactionId/refunds')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async refund(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('transactionId', { schema: uuidSchema }) transactionId: string,
    @Body({ schema: createRefundSchema }) body: CreateRefund,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      `transactions.refund:${transactionId}`,
      body,
      (tx) => this.transactions.refund(tx, ws.id, user.id, transactionId, body, req.requestId),
    );
    return result;
  }

  /** Reverse (cancel) a transaction (FR-TX-006). Returns it, now `reversed`. */
  @Post(':transactionId/reverse')
  @HttpCode(200)
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async reverse(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('transactionId', { schema: uuidSchema }) transactionId: string,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      `transactions.reverse:${transactionId}`,
      {},
      (tx) => this.transactions.reverse(tx, ws.id, user.id, transactionId, req.requestId),
    );
    return result;
  }
}
