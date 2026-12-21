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
import {
  accountEntriesQuerySchema,
  accountListQuerySchema,
  createAccountGroupSchema,
  createAccountSchema,
  reconcileAccountSchema,
  updateAccountGroupSchema,
  updateAccountSchema,
  uuidSchema,
  type AccountEntriesQuery,
  type CreateAccountGroup,
  type ReconcileAccount,
  type UpdateAccount,
  type UpdateAccountGroup,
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
import { AccountsService } from './accounts.service.js';
import { GroupsService } from './groups.service.js';
import { ReconciliationsService } from './reconciliations.service.js';

/** Accounts and account groups of a workspace (Personal Finance). */
@ApiTags('accounts')
@Controller('v1/workspaces/:workspaceId')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly groups: GroupsService,
    private readonly reconciliations: ReconciliationsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get('accounts')
  @RequirePermission('finance.read')
  list(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: accountListQuerySchema }) query: z.output<typeof accountListQuerySchema>,
  ) {
    return this.accounts.list(ws.id, query.includeArchived);
  }

  @Post('accounts')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Body({ schema: createAccountSchema }) body: z.output<typeof createAccountSchema>,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'accounts.create',
      body,
      (tx) =>
        this.accounts.create(
          tx,
          ws.id,
          user.id,
          { ...body, openingBalance: BigInt(body.openingBalance) },
          req.requestId,
        ),
    );
    return result;
  }

  @Get('accounts/:accountId')
  @RequirePermission('finance.read')
  get(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('accountId', { schema: uuidSchema }) accountId: string,
  ) {
    return this.accounts.get(ws.id, accountId);
  }

  @Patch('accounts/:accountId')
  @RequirePermission('finance.write')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('accountId', { schema: uuidSchema }) accountId: string,
    @Body({ schema: updateAccountSchema }) body: UpdateAccount,
    @Req() req: AppRequest,
  ) {
    return this.accounts.update(ws.id, user.id, accountId, body, req.requestId);
  }

  @Get('accounts/:accountId/entries')
  @RequirePermission('finance.read')
  entries(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('accountId', { schema: uuidSchema }) accountId: string,
    @Query({ schema: accountEntriesQuerySchema }) query: AccountEntriesQuery,
  ) {
    return this.accounts.entries(ws.id, accountId, query.cursor, query.limit);
  }

  /**
   * Compare a statement with the recorded balance (FR-ACC-006). A POST that changes nothing:
   * the statement balance travels in the body, so it never appears in URLs or access logs.
   */
  @Post('accounts/:accountId/reconciliations/compare')
  @HttpCode(200)
  @RequirePermission('finance.read')
  compareStatement(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('accountId', { schema: uuidSchema }) accountId: string,
    @Body({ schema: reconcileAccountSchema }) body: ReconcileAccount,
  ) {
    return this.reconciliations.compare(ws.id, accountId, body);
  }

  /** Record a checkpoint; only a statement that matches is accepted (409 `balance_mismatch`). */
  @Post('accounts/:accountId/reconciliations')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async reconcile(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('accountId', { schema: uuidSchema }) accountId: string,
    @Body({ schema: reconcileAccountSchema }) body: ReconcileAccount,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'accounts.reconcile',
      { accountId, ...body },
      (tx) => this.reconciliations.record(tx, ws.id, user.id, accountId, body, req.requestId),
    );
    return result;
  }

  @Get('accounts/:accountId/reconciliations')
  @RequirePermission('finance.read')
  listReconciliations(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('accountId', { schema: uuidSchema }) accountId: string,
  ) {
    return this.reconciliations.list(ws.id, accountId);
  }

  @Get('account-groups')
  @RequirePermission('finance.read')
  async listGroups(@CurrentWorkspace() ws: WorkspaceContext) {
    return { groups: await this.groups.list(ws.id) };
  }

  @Post('account-groups')
  @RequirePermission('finance.write')
  createGroup(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: createAccountGroupSchema }) body: CreateAccountGroup,
    @Req() req: AppRequest,
  ) {
    return this.groups.create(ws.id, user.id, body.name, req.requestId);
  }

  @Patch('account-groups/:groupId')
  @RequirePermission('finance.write')
  updateGroup(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('groupId', { schema: uuidSchema }) groupId: string,
    @Body({ schema: updateAccountGroupSchema }) body: UpdateAccountGroup,
    @Req() req: AppRequest,
  ) {
    return this.groups.update(ws.id, user.id, groupId, body, req.requestId);
  }

  @Delete('account-groups/:groupId')
  @HttpCode(204)
  @RequirePermission('finance.write')
  async removeGroup(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('groupId', { schema: uuidSchema }) groupId: string,
    @Req() req: AppRequest,
  ) {
    await this.groups.remove(ws.id, user.id, groupId, req.requestId);
  }
}
