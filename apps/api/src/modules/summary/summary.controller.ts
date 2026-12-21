import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { summaryQuerySchema, type SummaryQuery } from '@ajkerhisab/contracts';
import { CurrentWorkspace, RequireFeature, RequirePermission } from '../../common/decorators.js';
import type { WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { SummaryService } from './summary.service.js';

/** Monthly income, expenses, net cash flow and balances, straight from the ledger. */
@ApiTags('summary')
@Controller('v1/workspaces/:workspaceId/summary')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class SummaryController {
  constructor(private readonly summary: SummaryService) {}

  @Get()
  @RequirePermission('finance.read')
  get(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: summaryQuerySchema }) query: SummaryQuery,
  ) {
    return this.summary.get(ws.id, query.month);
  }
}
