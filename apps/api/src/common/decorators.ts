import {
  BadRequestException,
  createParamDecorator,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import { IDEMPOTENCY_KEY_HEADER, idempotencyKeySchema } from '@ajkerhisab/contracts';
import type { AppRequest } from './request.js';
import type { Permission } from '../modules/workspaces/permissions.js';

export const IS_PUBLIC = 'ajkerhisab:public';
export const REQUIRED_PERMISSION = 'ajkerhisab:permission';
export const REQUIRED_FEATURE = 'ajkerhisab:feature';
export const BEARER_ONLY = 'ajkerhisab:bearer-only';

/** Skip the global session guard (health checks, auth provider discovery). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * Routes authenticated by an OAuth bearer token only (the MCP endpoint): no session cookie
 * is read, so the session guard and the cookie CSRF origin check do not apply. The route must
 * verify its token itself (ADR-0010).
 */
export const BearerOnly = () => SetMetadata(BEARER_ONLY, true);

/**
 * Permission required in the workspace named by the `:workspaceId` route parameter.
 * Enforced by WorkspaceGuard (membership first: non-members get 404, never 403).
 */
export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRED_PERMISSION, permission);

/** Feature that must be enabled for the workspace. Enforced by FeatureGuard. */
export const RequireFeature = (featureKey: string) => SetMetadata(REQUIRED_FEATURE, featureKey);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  if (!req.auth) throw new Error('CurrentUser used on a public route');
  return req.auth.user;
});

export const CurrentWorkspace = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  if (!req.workspace) throw new Error('CurrentWorkspace used without WorkspaceGuard');
  return req.workspace;
});

/**
 * The validated `Idempotency-Key` header. Required on financial writes: a retry with the same
 * key returns the original result instead of writing twice (IdempotencyService).
 */
export const IdempotencyKey = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  const parsed = idempotencyKeySchema.safeParse(req.headers[IDEMPOTENCY_KEY_HEADER]);
  if (!parsed.success) {
    throw new BadRequestException({
      error: 'Bad Request',
      message: 'This request needs an Idempotency-Key header (8–128 letters, digits or . _ : -).',
      code: 'idempotency_key_required',
    });
  }
  return parsed.data;
});
