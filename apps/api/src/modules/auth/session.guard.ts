import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import { BEARER_ONLY, IS_PUBLIC } from '../../common/decorators.js';
import type { AppRequest } from '../../common/request.js';
import { AUTH } from './auth.tokens.js';
import type { Auth } from './auth.factory.js';

/** Global guard: every route requires a valid Better Auth session unless marked @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const bearerOnly = this.reflector.getAllAndOverride<boolean>(BEARER_ONLY, targets);
    // MCP tool calls (ExecutionContext type 'mcp') run only in bearer-only classes: their token
    // was verified by the MCP endpoint before the call. Every other non-HTTP context is denied.
    if (context.getType<string>() === 'mcp') return bearerOnly === true;
    if (context.getType() !== 'http') return false;
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) || bearerOnly) return true;

    const req = context.switchToHttp().getRequest<AppRequest>();
    const result = await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!result) throw new UnauthorizedException('Sign in to continue.');
    req.auth = {
      user: { id: result.user.id, email: result.user.email, name: result.user.name },
      session: {
        id: result.session.id,
        createdAt: result.session.createdAt,
        expiresAt: result.session.expiresAt,
      },
    };
    return true;
  }
}
