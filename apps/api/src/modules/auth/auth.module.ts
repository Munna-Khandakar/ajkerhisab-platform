import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider';
import { Global, Module } from '@nestjs/common';
import type { DatabaseHandle } from '@ajkerhisab/db';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { MailService } from '../mail/mail.service.js';
import { createAuth } from './auth.factory.js';
import { AuthController } from './auth.controller.js';
import { AUTH, CIMD_FETCH } from './auth.tokens.js';

export { AUTH, CIMD_FETCH };

@Global()
@Module({
  providers: [
    // SSRF-safe fetcher for AI applications' client metadata; integration tests override it.
    { provide: CIMD_FETCH, useValue: fetchClientMetadataResource },
    {
      provide: AUTH,
      inject: [APP_ENV, DATABASE, MailService, AuditService, CIMD_FETCH],
      useFactory: (
        env: AppEnv,
        database: DatabaseHandle,
        mail: MailService,
        audit: AuditService,
        cimdFetch: ClientMetadataResourceFetch,
      ) => createAuth({ env, db: database.db, mail, audit, cimdFetch }),
    },
  ],
  controllers: [AuthController],
  exports: [AUTH],
})
export class AuthModule {}
