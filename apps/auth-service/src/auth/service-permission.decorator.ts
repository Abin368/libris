import { SetMetadata } from '@nestjs/common';

export const REQUIRED_SERVICE_PERMISSION_KEY = 'requiredServicePermission';

/** Declares the service permission required by an internal endpoint. */
export const RequireServicePermission = (permission: string) =>
  SetMetadata(REQUIRED_SERVICE_PERMISSION_KEY, permission);
