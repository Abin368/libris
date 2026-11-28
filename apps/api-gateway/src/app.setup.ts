import type { NestApplicationOptions } from '@nestjs/common';

/**
 * Options shared by `main.ts` and the e2e tests. `rawBody` keeps the exact
 * bytes of each request body so the auth proxy can forward them unchanged
 * instead of re-serialising the parsed JSON.
 */
export const appOptions: NestApplicationOptions = { rawBody: true };
