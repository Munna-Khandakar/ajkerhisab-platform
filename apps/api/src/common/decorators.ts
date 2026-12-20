import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { AppRequest } from './request.js';
import type { Permission } from '../modules/workspaces/permissions.js';

export const IS_PUBLIC = 'ajkerhisab:public';
export const REQUIRED_PERMISSION = 'ajkerhisab:permission';
export const REQUIRED_FEATURE = 'ajkerhisab:feature';

/** Skip the global session guard (health checks, auth provider discovery). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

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
