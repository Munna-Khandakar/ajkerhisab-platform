import { Controller, Get, Header, Inject, NotFoundException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../common/decorators.js';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';

@ApiExcludeController()
@Controller('.well-known')
export class OpenAiChallengeController {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  @Public()
  @Get('openai-apps-challenge')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  challenge(): string {
    const token = this.env.OPENAI_APPS_CHALLENGE;
    if (!token) throw new NotFoundException();
    return token;
  }
}
