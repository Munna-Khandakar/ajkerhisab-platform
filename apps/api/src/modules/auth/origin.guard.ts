import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import type { AppRequest } from '../../common/request.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defense for cookie-authenticated /v1 writes (Better Auth protects its own routes).
 * State-changing requests must come from a trusted browser origin. SameSite=Lax cookies are
 * the first layer; this is the second.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (SAFE_METHODS.has(req.method)) return true;

    if (req.header('sec-fetch-site') === 'cross-site')
      throw new ForbiddenException('Cross-site request blocked.');
    const origin = req.header('origin') ?? originOf(req.header('referer'));
    if (!origin || !this.env.TRUSTED_ORIGINS.includes(origin)) {
      throw new ForbiddenException('Request origin is not allowed.');
    }
    return true;
  }
}

function originOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}
