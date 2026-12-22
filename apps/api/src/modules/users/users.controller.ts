import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  deleteAccountSchema,
  updateProfileSchema,
  uuidSchema,
  type DeleteAccount,
  type UpdateProfile,
} from '@ajkerhisab/contracts';
import { CurrentUser } from '../../common/decorators.js';
import type { AppRequest, AuthUser } from '../../common/request.js';
import { SessionsService } from './sessions.service.js';
import { UsersService } from './users.service.js';

/** A full export reads everything the user has: fewer per minute than ordinary requests. */
const EXPORT_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('me')
@Controller('v1/me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id);
  }

  @Patch()
  update(
    @CurrentUser() user: AuthUser,
    @Body({ schema: updateProfileSchema }) body: UpdateProfile,
    @Req() req: AppRequest,
  ) {
    return this.users.updateProfile(user.id, body, req.requestId);
  }

  @Get('sign-in-methods')
  async signInMethods(@CurrentUser() user: AuthUser) {
    return { methods: await this.users.signInMethods(user.id) };
  }

  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  async listSessions(@CurrentUser() user: AuthUser, @Req() req: AppRequest) {
    return { sessions: await this.sessions.list(user.id, req.auth!.session.id) };
  }

  /** Sign out every other device. */
  @Delete('sessions')
  async revokeOtherSessions(@CurrentUser() user: AuthUser, @Req() req: AppRequest) {
    return {
      revoked: await this.sessions.revokeOthers(user.id, req.auth!.session.id, req.requestId),
    };
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', { schema: uuidSchema }) sessionId: string,
    @Req() req: AppRequest,
  ) {
    await this.sessions.revoke(user.id, sessionId, req.requestId);
  }

  @Get('export')
  @Throttle(EXPORT_LIMIT)
  @Header('Cache-Control', 'no-store')
  @Header('Content-Disposition', 'attachment; filename="ajkerhisab-export.json"')
  export(@CurrentUser() user: AuthUser, @Req() req: AppRequest) {
    return this.users.exportData(user.id, req.requestId);
  }

  /** The same data as a ZIP of CSV files (one per kind of record), for spreadsheets. */
  @Get('export/csv')
  @Throttle(EXPORT_LIMIT)
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/zip')
  @Header('Content-Disposition', 'attachment; filename="ajkerhisab-export-csv.zip"')
  async exportCsv(@CurrentUser() user: AuthUser, @Req() req: AppRequest) {
    return new StreamableFile(await this.users.exportCsvZip(user.id, req.requestId));
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @CurrentUser() user: AuthUser,
    @Body({ schema: deleteAccountSchema }) body: DeleteAccount,
    @Req() req: AppRequest,
  ) {
    await this.users.deleteAccount(
      user.id,
      body.confirmEmail,
      req.auth!.session.createdAt,
      req.requestId,
    );
  }
}
