/**
 * Failure classes for Google Books outbound calls. Messages are safe for API
 * clients: they never include the API key, request URLs, or raw provider bodies.
 */
export type GoogleBooksErrorCode =
  | 'TIMEOUT'
  | 'NETWORK'
  | 'HTTP_CLIENT_ERROR'
  | 'HTTP_SERVER_ERROR'
  | 'NOT_FOUND'
  | 'INVALID_JSON'
  | 'UNEXPECTED_RESPONSE';

const SAFE_MESSAGES: Record<GoogleBooksErrorCode, string> = {
  TIMEOUT: 'Google Books request timed out',
  NETWORK: 'Google Books is unavailable',
  HTTP_CLIENT_ERROR: 'Google Books rejected the request',
  HTTP_SERVER_ERROR: 'Google Books is unavailable',
  NOT_FOUND: 'Google Books volume not found',
  INVALID_JSON: 'Google Books returned an invalid response',
  UNEXPECTED_RESPONSE: 'Google Books returned an unexpected response',
};

export class GoogleBooksError extends Error {
  readonly code: GoogleBooksErrorCode;
  /** Provider HTTP status when the failure came from a non-2xx response. */
  readonly httpStatus?: number;

  constructor(code: GoogleBooksErrorCode, httpStatus?: number) {
    super(SAFE_MESSAGES[code]);
    this.name = 'GoogleBooksError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function isGoogleBooksError(error: unknown): error is GoogleBooksError {
  return error instanceof GoogleBooksError;
}
