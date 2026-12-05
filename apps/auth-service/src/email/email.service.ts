import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import { EMAIL_PROVIDER, type EmailProvider } from './email.types.js';
import { buildPasswordResetOtpEmail } from './templates/password-reset-otp.template.js';
import { buildRegistrationOtpEmail } from './templates/registration-otp.template.js';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly otpTtlSeconds: number;

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.otpTtlSeconds = config.get('PASSWORD_RESET_OTP_TTL_SECONDS', {
      infer: true,
    });
  }

  /**
   * Sends a password-reset OTP. Never logs the OTP or email body.
   */
  async sendPasswordResetOtp(to: string, otp: string): Promise<void> {
    const template = buildPasswordResetOtpEmail({
      otp,
      expiresInMinutes: Math.max(1, Math.ceil(this.otpTtlSeconds / 60)),
    });

    try {
      await this.provider.send({
        to,
        subject: template.subject,
        text: template.text,
        html: template.html,
      });
    } catch (error) {
      this.logger.error(
        `Password-reset email failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
      throw error;
    }
  }

  /**
   * Sends a registration email-verification OTP. Never logs the OTP or body.
   */
  async sendRegistrationOtp(to: string, otp: string): Promise<void> {
    const template = buildRegistrationOtpEmail({
      otp,
      expiresInMinutes: Math.max(1, Math.ceil(this.otpTtlSeconds / 60)),
    });

    try {
      await this.provider.send({
        to,
        subject: template.subject,
        text: template.text,
        html: template.html,
      });
    } catch (error) {
      this.logger.error(
        `Registration email failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
      throw error;
    }
  }
}
