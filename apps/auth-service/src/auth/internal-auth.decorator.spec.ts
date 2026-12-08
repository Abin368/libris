import { GUARDS_METADATA } from '@nestjs/common/constants';

import {
  INTERNAL_AUTH_MODE_KEY,
  IS_INTERNAL_CONTROLLER_KEY,
  InternalApiController,
  InternalClientCredentialsRoute,
  InternalServiceTokenRoute,
} from './internal-auth.decorator.js';
import { InternalController } from './internal.controller.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { ADMINS_READ_PERMISSION } from './service-auth.constants.js';
import { REQUIRED_SERVICE_PERMISSION_KEY } from './service-permission.decorator.js';
import { ServiceTokenGuard } from './service-token.guard.js';

function methodHandler(
  prototype: object,
  propertyKey: string,
): ((...args: never[]) => unknown) | undefined {
  return Object.getOwnPropertyDescriptor(prototype, propertyKey)?.value as
    | ((...args: never[]) => unknown)
    | undefined;
}

describe('internal auth decorators', () => {
  it('marks InternalController as an internal API controller', () => {
    expect(
      Reflect.getMetadata(IS_INTERNAL_CONTROLLER_KEY, InternalController),
    ).toBe(true);
    expect(Reflect.getMetadata('path', InternalController)).toBe('internal');
  });

  it('applies client-credentials mode and Public to the token endpoint', () => {
    const handler = methodHandler(
      InternalController.prototype,
      'issueServiceToken',
    );
    expect(handler).toBeTypeOf('function');
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler!)).toBe(true);
    expect(Reflect.getMetadata(INTERNAL_AUTH_MODE_KEY, handler!)).toBe(
      'client_credentials',
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, handler!)).toBeUndefined();
  });

  it('applies service-token mode, Public, permission and ServiceTokenGuard to admins', () => {
    const handler = methodHandler(InternalController.prototype, 'listAdmins');
    expect(handler).toBeTypeOf('function');
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler!)).toBe(true);
    expect(Reflect.getMetadata(INTERNAL_AUTH_MODE_KEY, handler!)).toBe(
      'service_token',
    );
    expect(
      Reflect.getMetadata(REQUIRED_SERVICE_PERMISSION_KEY, handler!),
    ).toBe(ADMINS_READ_PERMISSION);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler!)).toEqual([
      ServiceTokenGuard,
    ]);
  });

  it('builds InternalServiceTokenRoute metadata with the required permission', () => {
    class Sample {
      @InternalServiceTokenRoute('demo:read')
      handler(): void {
        return;
      }
    }

    const handler = methodHandler(Sample.prototype, 'handler');
    expect(handler).toBeTypeOf('function');
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler!)).toBe(true);
    expect(Reflect.getMetadata(INTERNAL_AUTH_MODE_KEY, handler!)).toBe(
      'service_token',
    );
    expect(
      Reflect.getMetadata(REQUIRED_SERVICE_PERMISSION_KEY, handler!),
    ).toBe('demo:read');
    expect(Reflect.getMetadata(GUARDS_METADATA, handler!)).toEqual([
      ServiceTokenGuard,
    ]);
  });

  it('builds InternalClientCredentialsRoute without ServiceTokenGuard', () => {
    class Sample {
      @InternalClientCredentialsRoute()
      handler(): void {
        return;
      }
    }

    const handler = methodHandler(Sample.prototype, 'handler');
    expect(handler).toBeTypeOf('function');
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler!)).toBe(true);
    expect(Reflect.getMetadata(INTERNAL_AUTH_MODE_KEY, handler!)).toBe(
      'client_credentials',
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, handler!)).toBeUndefined();
  });

  it('builds InternalApiController metadata', () => {
    @InternalApiController('internal-demo')
    class SampleController {}

    expect(
      Reflect.getMetadata(IS_INTERNAL_CONTROLLER_KEY, SampleController),
    ).toBe(true);
    expect(Reflect.getMetadata('path', SampleController)).toBe('internal-demo');
  });
});
