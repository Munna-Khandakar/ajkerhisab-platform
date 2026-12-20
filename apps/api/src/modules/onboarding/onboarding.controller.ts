import { Body, Controller, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { completeOnboardingSchema, type CompleteOnboardingParsed } from '@ajkerhisab/contracts';
import { CurrentUser } from '../../common/decorators.js';
import type { AppRequest, AuthUser } from '../../common/request.js';
import { OnboardingService } from './onboarding.service.js';

@ApiTags('workspaces')
@Controller('v1')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  /** First-time onboarding: profile, preferences, personal workspace and accounts. Idempotent. */
  @Post('onboarding')
  async complete(
    @CurrentUser() user: AuthUser,
    @Body({ schema: completeOnboardingSchema }) body: CompleteOnboardingParsed,
    @Req() req: AppRequest,
  ) {
    return { workspace: await this.onboarding.complete(user.id, body, req.requestId) };
  }
}
