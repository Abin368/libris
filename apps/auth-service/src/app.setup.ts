import fastifyCookie from '@fastify/cookie';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/**
 * Application-wide HTTP setup shared by `main.ts` and the e2e tests, so tests
 * exercise the same cookie handling as production.
 */
export async function configureApp(app: NestFastifyApplication): Promise<void> {
  await app.register(fastifyCookie);
}
