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

  it('maps POST /api/users/profiles/batch to POST /profiles/batch', async () => {
    const rawBody = Buffer.from('{"ids":["11111111-1111-7111-8111-111111111111"]}');

    await controller.batchProfiles(request({ rawBody }), reply);

    expect(proxy.forward).toHaveBeenCalledExactlyOnceWith({
      method: 'POST',
      path: '/profiles/batch',
      headers: {},
      body: rawBody,
    });
  });

  it('maps GET /api/users/by-libris-id/:librisId before :userId swallowing', async () => {
    const librisId = 'LB-01234567';

    await controller.getByLibrisId(librisId, request(), reply);

    expect(proxy.forward).toHaveBeenCalledExactlyOnceWith({
      method: 'GET',
      path: `/profiles/by-libris-id/${encodeURIComponent(librisId)}`,
      headers: {},
      body: undefined,
    });
  });

  it('maps GET /api/users/:userId to GET /profiles/:userId', async () => {
    const userId = '0192f5a0-0000-7000-8000-000000000001';

    await controller.getById(userId, request(), reply);

    expect(proxy.forward).toHaveBeenCalledExactlyOnceWith({
      method: 'GET',
      path: `/profiles/${userId}`,
      headers: {},
      body: undefined,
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
    it('exposes the documented user proxy routes', () => {
      const proto = UserProxyController.prototype as unknown as Record<
        string,
        unknown
      >;
      const routes = Object.getOwnPropertyNames(proto)
        .filter((name) => name !== 'constructor' && name !== 'forward')
        .map((name) => proto[name] as object)
        .filter((fn) => Reflect.hasMetadata(METHOD_METADATA, fn))
        .map((fn) => [
          Reflect.getMetadata(METHOD_METADATA, fn) as RequestMethod,
          Reflect.getMetadata(PATH_METADATA, fn) as string,
        ])
        .sort((a, b) => String(a[1]).localeCompare(String(b[1])));

      expect(Reflect.getMetadata(PATH_METADATA, UserProxyController)).toBe(
        'api/users',
      );
      expect(routes).toEqual(
        expect.arrayContaining([
          [RequestMethod.GET, 'by-libris-id/:librisId'],
          [RequestMethod.GET, ':userId'],
          [RequestMethod.GET, 'me'],
          [RequestMethod.PATCH, 'me'],
          [RequestMethod.POST, 'profiles/batch'],
        ]),
      );
      expect(routes).toHaveLength(5);
    });
  });
});