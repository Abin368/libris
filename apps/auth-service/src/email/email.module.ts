import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import { EmailService } from './email.service.js';
import { EMAIL_PROVIDER } from './email.types.js';
import { ConsoleEmailProvider } from './providers/console.email-provider.js';
import { ResendEmailProvider } from './providers/resend.email-provider.js';

@Module({
  providers: [
    EmailService,
    ConsoleEmailProvider,
    ResendEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      inject: [ConfigService, ConsoleEmailProvider, ResendEmailProvider],
      useFactory: (
        config: ConfigService<EnvironmentVariables, true>,
        consoleProvider: ConsoleEmailProvider,
        resendProvider: ResendEmailProvider,
      ) =>
        config.get('EMAIL_PROVIDER', { infer: true }) === 'resend'
          ? resendProvider
          : consoleProvider,
    },
  ],
  exports: [EmailService],
})
export class EmailModule {}
