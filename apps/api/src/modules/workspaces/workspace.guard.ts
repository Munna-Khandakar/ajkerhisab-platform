import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRED_PERMISSION } from '../../common/decorators.js';
import type { AppRequest } from '../../common/request.js';
import { type Permission, rolePermissions } from './permissions.js';
import { WorkspacesService } from './workspaces.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves `:workspaceId` against the signed-in user's memberships on every request.
 * The id in the URL is never trusted on its own:
 * - not a member (or the workspace doesn't exist) → 404, so existence never leaks
 * - member without the route's permission → 403
 */
@Injectable()
export class WorkspaceGuard implements CanActivate {
  constructor(
    private readonly workspaces: WorkspacesService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AppRequest>();
    const workspaceId = req.params.workspaceId;
    if (!req.auth || typeof workspaceId !== 'string' || !UUID.test(workspaceId)) {
      throw new NotFoundException('Workspace not found.');
    }
    const role = await this.workspaces.getRole(workspaceId, req.auth.user.id);
    if (!role) throw new NotFoundException('Workspace not found.');

    const granted = rolePermissions[role];
    req.workspace = { id: workspaceId, role, permissions: granted };

    const required = this.reflector.getAllAndOverride<Permission | undefined>(REQUIRED_PERMISSION, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) throw new Error('Workspace-scoped routes must declare @RequirePermission()');
    if (!granted.has(required))
      throw new ForbiddenException('You don’t have permission to do this in this workspace.');
    return true;
  }
}
