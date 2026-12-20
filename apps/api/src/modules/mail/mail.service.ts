import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { magicLinkEmail } from './templates.js';

/** Outgoing email over SMTP (Mailpit locally; production provider TBD, Q-12). */
@Injectable()
export class MailService implements OnApplicationShutdown {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    this.transport = nodemailer.createTransport(env.SMTP_URL);
  }

  async sendMagicLink(to: string, url: string, locale: 'en' | 'bn' = 'en'): Promise<void> {
    const message = magicLinkEmail(url, locale);
    await this.transport.sendMail({ from: this.env.MAIL_FROM, to, ...message });
    // Never log the link or the address: the link is a credential.
    this.logger.log('Sign-in email sent');
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}
