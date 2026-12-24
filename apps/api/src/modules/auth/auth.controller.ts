import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthProviders } from '@ajkerhisab/contracts';
import { Public } from '../../common/decorators.js';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';

/**
 * Sign-in itself is served by Better Auth under /api/auth/* (mounted in bootstrap.ts).
 * This controller only exposes what the sign-in page needs to render.
 */
@ApiTags('auth')
@Controller('v1/auth')
export class AuthController {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  @Public()
  @Get('providers')
  providers(): AuthProviders {
    return {
      google: this.env.GOOGLE_ENABLED,
      email: true,
      reviewerPassword: this.env.REVIEWER_LOGIN_ENABLED,
    };
  }
}
