import { Body, Controller, HttpCode, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  commitImportSchema,
  importPreviewQuerySchema,
  MAX_IMPORT_BYTES,
  uuidSchema,
  type CommitImport,
  type ImportCommitResult,
  type ImportPreview,
  type ImportPreviewQuery,
} from '@ajkerhisab/contracts';
import {
  CurrentUser,
  CurrentWorkspace,
  IdempotencyKey,
  RequireFeature,
  RequirePermission,
} from '../../common/decorators.js';
import { readRawBody } from '../../common/raw-body.js';
import type { AppRequest, AuthUser, WorkspaceContext } from '../../common/request.js';
import { FeatureGuard } from '../features/feature.guard.js';
import { IdempotencyService } from '../ledger/idempotency.service.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { ImportsService } from './imports.service.js';

/**
 * CSV import of income and expense (FR-TX-012): `POST /imports` with the file as the body
 * previews it; `POST /imports/:id/commit` records it.
 */
@ApiTags('imports')
@Controller('v1/workspaces/:workspaceId/imports')
@UseGuards(WorkspaceGuard, FeatureGuard)
@RequireFeature('personal-finance')
export class ImportsController {
  constructor(
    private readonly imports: ImportsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /** The file is the request body (`text/csv`, UTF-8, at most 1 MiB). Nothing is recorded yet. */
  @Post()
  @RequirePermission('finance.write')
  @ApiConsumes('text/csv')
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  async preview(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @Query({ schema: importPreviewQuerySchema }) query: ImportPreviewQuery,
    @Req() req: AppRequest,
  ): Promise<ImportPreview> {
    const file = await readRawBody(req, { limit: MAX_IMPORT_BYTES, types: ['text/csv'] });
    return this.imports.preview(ws.id, user.id, query, file);
  }

  @Post(':importId/commit')
  @HttpCode(200)
  @RequirePermission('finance.write')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  async commit(
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AuthUser,
    @IdempotencyKey() key: string,
    @Param('importId', { schema: uuidSchema }) importId: string,
    @Body({ schema: commitImportSchema }) body: CommitImport,
    @Req() req: AppRequest,
  ): Promise<ImportCommitResult> {
    const { result } = await this.idempotency.run(
      { workspaceId: ws.id, actorUserId: user.id, key },
      'imports.commit',
      { importId, ...body },
      (tx) => this.imports.commit(tx, ws.id, user.id, importId, body, req.requestId),
    );
    return result;
  }
}
