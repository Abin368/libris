import { Injectable, Logger } from '@nestjs/common';

import type { EmailProvider, SendEmailInput } from '../email.types.js';

/**
 * Development/test provider. Logs delivery metadata. In `development` only,
 * also prints the plain-text body so local OTP flows can be completed without
 * a real mailbox. Production must never use this provider.
 */
@Injectable()
export class ConsoleEmailProvider implements EmailProvider {
  private readonly logger = new Logger(ConsoleEmailProvider.name);

  async send(input: SendEmailInput): Promise<void> {
    this.logger.log(
      `Email queued (console provider): to=${input.to} subject=${input.subject}`,
    );
    if (process.env.NODE_ENV === 'development') {
      this.logger.log(`Dev email text:\n${input.text}`);
    }
  }
}
