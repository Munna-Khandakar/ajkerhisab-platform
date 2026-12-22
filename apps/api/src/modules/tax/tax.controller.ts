import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  saveTaxScenarioSchema,
  taxIncomeQuerySchema,
  uuidSchema,
  type SaveTaxScenario,
  type TaxIncomeQuery,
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
import { TaxService } from './tax.service.js';

/**
 * The workspace-linked tax estimate (P5-07): income for an income year and saved scenarios.
 * Read-only toward the ledger; scenarios are plans, so saves take no Idempotency-Key.
 */
@ApiTags('tax')
@Controller('v1/workspaces/:workspaceId/tax')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class TaxController {
  constructor(private readonly tax: TaxService) {}

  @Get('income')
  @RequirePermission('finance.read')
  income(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: taxIncomeQuerySchema }) query: TaxIncomeQuery,
  ) {
    return this.tax.income(ws.id, query.incomeYear);
  }

  @Get('scenarios')
  @RequirePermission('finance.read')
  list(@CurrentWorkspace() ws: WorkspaceContext) {
    return this.tax.list(ws.id);
  }

  @Post('scenarios')
  @RequirePermission('finance.write')
  create(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: saveTaxScenarioSchema }) body: SaveTaxScenario,
    @Req() req: AppRequest,
  ) {
    return this.tax.create(ws.id, user.id, body, req.requestId);
  }

  @Put('scenarios/:scenarioId')
  @RequirePermission('finance.write')
  update(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('scenarioId', { schema: uuidSchema }) scenarioId: string,
    @Body({ schema: saveTaxScenarioSchema }) body: SaveTaxScenario,
    @Req() req: AppRequest,
  ) {
    return this.tax.update(ws.id, user.id, scenarioId, body, req.requestId);
  }

  @Delete('scenarios/:scenarioId')
  @HttpCode(204)
  @RequirePermission('finance.write')
  async remove(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('scenarioId', { schema: uuidSchema }) scenarioId: string,
    @Req() req: AppRequest,
  ) {
    await this.tax.remove(ws.id, user.id, scenarioId, req.requestId);
  }
}
