import {
  BadGatewayException,
  GatewayTimeoutException,
  NotFoundException,
} from '@nestjs/common';

import {
  type GoogleBooksError,
  isGoogleBooksError,
} from '../google-books/google-books.errors.js';

/**
 * Maps a Google Books client error to a Nest HTTP exception. Messages stay the
 * safe provider-facing strings; raw provider bodies and keys are never included.
 */
export function toGoogleBooksHttpException(
  error: GoogleBooksError,
): NotFoundException | GatewayTimeoutException | BadGatewayException {
  switch (error.code) {
    case 'NOT_FOUND':
      return new NotFoundException(error.message);
    case 'TIMEOUT':
      return new GatewayTimeoutException(error.message);
    default:
      return new BadGatewayException(error.message);
  }
}

export function rethrowAsGoogleBooksHttpException(error: unknown): never {
  if (isGoogleBooksError(error)) {
    throw toGoogleBooksHttpException(error);
  }
  throw error;
}
