import { Global, Module } from '@nestjs/common';
import type { DatabaseHandle } from '@ajkerhisab/db';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { AuditService } from '../audit/audit.service.js';
import { DATABASE } from '../database/database.module.js';
import { MailService } from '../mail/mail.service.js';
import { createAuth } from './auth.factory.js';
import { AuthController } from './auth.controller.js';
import { AUTH } from './auth.tokens.js';

export { AUTH };

@Global()
@Module({
  providers: [
    {
      provide: AUTH,
      inject: [APP_ENV, DATABASE, MailService, AuditService],
      useFactory: (env: AppEnv, database: DatabaseHandle, mail: MailService, audit: AuditService) =>
        createAuth({ env, db: database.db, mail, audit }),
    },
  ],
  controllers: [AuthController],
  exports: [AUTH],
})
export class AuthModule {}
