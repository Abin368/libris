import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { EmailProvider, SendEmailInput } from '../email.types.js';

/**
 * Sends transactional email through the Resend HTTP API.
 * https://resend.com/docs/api-reference/emails/send-email
 */
@Injectable()
export class ResendEmailProvider implements EmailProvider {
  private readonly logger = new Logger(ResendEmailProvider.name);
  private readonly apiKey: string;
  private readonly from: string;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.apiKey = config.get('RESEND_API_KEY', { infer: true });
    this.from = config.get('EMAIL_FROM', { infer: true });
  }

  async send(input: SendEmailInput): Promise<void> {
    if (!this.apiKey) {
      throw new Error('RESEND_API_KEY is not configured');
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
    });

    if (!response.ok) {
      // Log only Resend's error `message` (never request bodies — those contain OTPs).
      let detail = '';
      try {
        const payload = (await response.json()) as { message?: unknown };
        if (typeof payload.message === 'string' && payload.message.length > 0) {
          detail = `: ${payload.message}`;
        }
      } catch {
        // Ignore JSON parse failures; status alone is enough.
      }
      this.logger.error(
        `Resend delivery failed (status=${response.status})${detail}`,
      );
      throw new Error('Email delivery failed');
    }
  }
}
