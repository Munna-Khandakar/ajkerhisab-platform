import { Controller, Get, Header, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  reportNameSchema,
  reportRangeSchema,
  spendingReportQuerySchema,
  type ReportName,
  type ReportRange,
  type SpendingReportQuery,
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
import { ReportsService } from './reports.service.js';

/**
 * Cash flow, spending by category, net worth, budget performance, savings progress and debt
 * summary, straight from the ledger (FR-REP-*).
 */
@ApiTags('reports')
@Controller('v1/workspaces/:workspaceId/reports')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('cashflow')
  @RequirePermission('finance.read')
  cashflow(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: reportRangeSchema }) query: ReportRange,
  ) {
    return this.reports.cashflow(ws.id, query);
  }

  @Get('spending')
  @RequirePermission('finance.read')
  spending(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: spendingReportQuerySchema }) query: SpendingReportQuery,
  ) {
    return this.reports.spending(ws.id, { from: query.from, to: query.to }, query.kind);
  }

  /** Spending by payee (dashboard widget); no CSV export. */
  @Get('payees')
  @RequirePermission('finance.read')
  payees(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: reportRangeSchema }) query: ReportRange,
  ) {
    return this.reports.payees(ws.id, query);
  }

  @Get('networth')
  @RequirePermission('finance.read')
  networth(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: reportRangeSchema }) query: ReportRange,
  ) {
    return this.reports.networth(ws.id, query);
  }

  @Get('budgets')
  @RequirePermission('finance.read')
  budgets(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: reportRangeSchema }) query: ReportRange,
  ) {
    return this.reports.budgets(ws.id, query);
  }

  @Get('savings')
  @RequirePermission('finance.read')
  savings(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: reportRangeSchema }) query: ReportRange,
  ) {
    return this.reports.savings(ws.id, query);
  }

  @Get('debts')
  @RequirePermission('finance.read')
  debts(
    @CurrentWorkspace() ws: WorkspaceContext,
    @Query({ schema: reportRangeSchema }) query: ReportRange,
  ) {
    return this.reports.debts(ws.id, query);
  }

  /** CSV of one report for the same range (spending also takes `kind`). Audited. */
  @Get(':report/export')
  @RequirePermission('finance.read')
  @ApiProduces('text/csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async export(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Param('report', { schema: reportNameSchema }) report: ReportName,
    @Query({ schema: spendingReportQuerySchema }) query: SpendingReportQuery,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const csv = await this.reports.exportCsv(
      ws.id,
      user.id,
      report,
      { from: query.from, to: query.to },
      query.kind,
      req.requestId,
    );
    const suffix = report === 'spending' && query.kind === 'income' ? 'income' : report;
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ajkerhisab-${suffix}-${query.from}-to-${query.to}.csv"`,
    );
    return csv;
  }
}
