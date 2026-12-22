import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  createRecurringSchema,
  recordOccurrenceSchema,
  skipOccurrenceSchema,
  updateRecurringSchema,
  uuidSchema,
  type CreateRecurring,
  type RecordOccurrence,
  type SkipOccurrence,
  type UpdateRecurring,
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
import { RecurringService } from './recurring.service.js';

/** Recurring income and expense templates (FR-REC-*). Occurrences are recorded by the user. */
@ApiTags('recurring')
@Controller('v1/workspaces/:workspaceId/recurring')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class RecurringController {
  constructor(
    private readonly recurring: RecurringService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @RequirePermission('finance.read')
  list(@CurrentWorkspace() ws: WorkspaceContext) {
    return this.recurring.list(ws.id);
  }

  /** A template posts nothing by itself, so creating one takes no Idempotency-Key. */
  @Post()
  @RequirePermission('finance.write')
  create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: createRecurringSchema }) body: CreateRecurring,
    @Req() req: AppRequest,
  ) {
    return this.recurring.create(ws.id, user.id, body, req.requestId);
  }

  @Get(':templateId')
  @RequirePermission('finance.read')
  get(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('templateId', { schema: uuidSchema }) id: string,
  ) {
    return this.recurring.get(ws.id, id);
  }

  /** Details, schedule, pause and resume. */
  @Patch(':templateId')
  @RequirePermission('finance.write')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('templateId', { schema: uuidSchema }) id: string,
    @Body({ schema: updateRecurringSchema }) body: UpdateRecurring,
    @Req() req: AppRequest,
  ) {
    return this.recurring.update(ws.id, user.id, id, body, req.requestId);
  }

  /** Removes the template; transactions recorded from it stay. */
  @Delete(':templateId')
  @HttpCode(204)
  @RequirePermission('finance.write')
  async remove(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('templateId', { schema: uuidSchema }) id: string,
    @Req() req: AppRequest,
  ) {
    await this.recurring.remove(ws.id, user.id, id, req.requestId);
  }

  @Get(':templateId/occurrences')
  @RequirePermission('finance.read')
  occurrences(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Param('templateId', { schema: uuidSchema }) id: string,
  ) {
    return this.recurring.occurrences(ws.id, id);
  }

  /** Record the oldest due occurrence as a transaction. */
  @Post(':templateId/record')
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async record(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('templateId', { schema: uuidSchema }) id: string,
    @Body({ schema: recordOccurrenceSchema }) body: RecordOccurrence,
    @Req() req: AppRequest,
  ) {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'recurring.record',
      { id, ...body },
      (tx) => this.recurring.recordOccurrence(tx, ws.id, user.id, id, body, req.requestId),
    );
    return result;
  }

  /** Skip the oldest due occurrence; nothing is recorded. */
  @Post(':templateId/skip')
  @HttpCode(200)
  @RequirePermission('finance.write')
  skip(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('templateId', { schema: uuidSchema }) id: string,
    @Body({ schema: skipOccurrenceSchema }) body: SkipOccurrence,
    @Req() req: AppRequest,
  ) {
    return this.recurring.skipOccurrence(ws.id, user.id, id, body, req.requestId);
  }
}
