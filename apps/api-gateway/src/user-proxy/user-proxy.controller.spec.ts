import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants.js';
import { RequestMethod } from '@nestjs/common';

import {
  type UserProxiedReply,
  type UserProxiedRequest,
  UserProxyController,
} from './user-proxy.controller.js';
import type { UserProxyService } from './user-proxy.service.js';

describe('UserProxyController', () => {
  let proxy: { forward: ReturnType<typeof vi.fn> };
  let controller: UserProxyController;
  let reply: UserProxiedReply & {
    status: ReturnType<typeof vi.fn>;
    headers: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };

  const request = (
    overrides: Partial<UserProxiedRequest> = {},
  ): UserProxiedRequest => ({ headers: {}, ...overrides });

  beforeEach(() => {
    proxy = {
      forward: vi.fn().mockResolvedValue({
        status: 200,
        headers: { 'cache-control': 'no-store' },
        body: Buffer.from('{"id":"1"}'),
      }),
    };
    controller = new UserProxyController(proxy as unknown as UserProxyService);
    reply = {
      status: vi.fn().mockReturnThis(),
      headers: vi.fn().mockReturnThis(),
      send: vi.fn(),
    };
  });

  it('maps GET /api/users/me to GET /profiles/me', async () => {
    const headers = { authorization: 'Bearer t' };

    await controller.getMe(request({ headers }), reply);

    expect(proxy.forward).toHaveBeenCalledExactlyOnceWith({
      method: 'GET',
      path: '/profiles/me',
      headers,
      body: undefined,
    });
  });

  it('maps PATCH /api/users/me to PATCH /profiles/me with the raw body', async () => {
    const rawBody = Buffer.from('{"bio":null}');
    const headers = { 'content-type': 'application/json' };

    await controller.updateMe(request({ headers, rawBody }), reply);

    expect(proxy.forward).toHaveBeenCalledExactlyOnceWith({
      method: 'PATCH',
      path: '/profiles/me',
      headers,
      body: rawBody,
    });
  });

  it('replies with the upstream status, headers and body unchanged', async () => {
    proxy.forward.mockResolvedValue({
      status: 400,
      headers: { 'content-type': 'application/json' },
      body: Buffer.from('{"statusCode":400}'),
    });

    await controller.updateMe(request(), reply);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.headers).toHaveBeenCalledWith({
      'content-type': 'application/json',
    });
    expect(reply.send).toHaveBeenCalledWith(Buffer.from('{"statusCode":400}'));
  });

  it('sends no payload for an empty upstream body', async () => {
    proxy.forward.mockResolvedValue({
      status: 204,
      headers: {},
      body: Buffer.alloc(0),
    });

    await controller.getMe(request(), reply);

    expect(reply.status).toHaveBeenCalledWith(204);
    expect(reply.send).toHaveBeenCalledWith(undefined);
  });

  it('propagates gateway errors from the proxy service', async () => {
    proxy.forward.mockRejectedValue(new Error('upstream down'));

    await expect(controller.getMe(request(), reply)).rejects.toThrow(
      'upstream down',
    );
    expect(reply.send).not.toHaveBeenCalled();
  });

  describe('route table', () => {
    it('exposes exactly GET and PATCH /api/users/me', () => {
      const proto = UserProxyController.prototype as unknown as Record<
        string,
        unknown
      >;
      const routes = Object.getOwnPropertyNames(proto)
        .filter((name) => name !== 'constructor')
        .map((name) => proto[name] as object)
        .filter((fn) => Reflect.hasMetadata(METHOD_METADATA, fn))
        .map((fn) => [
          Reflect.getMetadata(METHOD_METADATA, fn) as RequestMethod,
          Reflect.getMetadata(PATH_METADATA, fn) as string,
        ]);

      expect(Reflect.getMetadata(PATH_METADATA, UserProxyController)).toBe(
        'api/users',
      );
      expect(routes).toEqual([
        [RequestMethod.GET, 'me'],
        [RequestMethod.PATCH, 'me'],
      ]);
    });
  });
});
