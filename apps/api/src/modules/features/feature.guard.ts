import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRED_FEATURE } from '../../common/decorators.js';
import type { AppRequest } from '../../common/request.js';
import { isUsable } from './availability.js';
import { FeaturesService } from './features.service.js';

/**
 * Blocks workspace routes whose feature is not enabled for that workspace. Must run after
 * WorkspaceGuard: `@UseGuards(WorkspaceGuard, FeatureGuard)` with `@RequireFeature('key')`.
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly features: FeaturesService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<string | undefined>(REQUIRED_FEATURE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!key) return true;
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (!req.workspace) throw new Error('FeatureGuard requires WorkspaceGuard to run first');
    const status = await this.features.statusFor(req.workspace.id, key);
    if (!status || !isUsable(status)) {
      throw new ForbiddenException({
        error: 'Feature Unavailable',
        message: `This feature isn’t enabled for this workspace.`,
      });
    }
    return true;
  }
}
