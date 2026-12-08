import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AuthProxyController } from './auth-proxy.controller.js';

/**
 * Confirms the public API Gateway never exposes Auth Service internal S2S
 * routes. Routing is an explicit allow-list; this test locks that contract.
 */
describe('API Gateway internal Auth route isolation', () => {
  const controllerSource = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), 'auth-proxy.controller.ts'),
    'utf8',
  );

  it('does not declare /api/internal routes or proxy /internal/* paths', () => {
    expect(controllerSource).not.toMatch(/internal\/oauth\/token/);
    expect(controllerSource).not.toMatch(/internal\/admins/);
    expect(controllerSource).not.toMatch(/api\/internal/);
    expect(controllerSource).not.toMatch(/['"`]\/internal/);
  });

  it('keeps the existing public /api/auth/admins mapping unchanged', () => {
    expect(controllerSource).toContain("@Get('admins')");
    expect(controllerSource).toContain("this.forward('/auth/admins', req, reply)");
  });

  it('exposes AuthProxyController only under api/auth', () => {
    const controllerPath = Reflect.getMetadata(
      'path',
      AuthProxyController,
    ) as string;
    expect(controllerPath).toBe('api/auth');
  });
});
