export type UserServiceErrorCode =
  | 'NOT_FOUND'
  | 'TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INVALID_RESPONSE';

export class UserServiceError extends Error {
  readonly code: UserServiceErrorCode;

  constructor(code: UserServiceErrorCode) {
    super(code);
    this.code = code;
  }
}