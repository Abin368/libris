import {
  BadGatewayException,
  ConflictException,
  GatewayTimeoutException,
  NotFoundException,
} from '@nestjs/common';

import {
  type BookCatalogError,
  isBookCatalogError,
} from '../book-catalog/book-catalog.errors.js';

export function toBookCatalogHttpException(
  error: BookCatalogError,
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

export function rethrowAsBookCatalogHttpException(error: unknown): never {
  if (isBookCatalogError(error)) {
    throw toBookCatalogHttpException(error);
  }
  throw error;
}

export function reviewNotFound(): NotFoundException {
  return new NotFoundException('Review not found');
}

export function reviewConflict(): ConflictException {
  return new ConflictException('You have already rated this book');
}
