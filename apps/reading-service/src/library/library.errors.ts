import {
  BadGatewayException,
  BadRequestException,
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

export function libraryEntryNotFound(): NotFoundException {
  return new NotFoundException('Library entry not found');
}

export function libraryEntryConflict(): ConflictException {
  return new ConflictException('Book is already in your library');
}

export function progressAboveTotal(): BadRequestException {
  return new BadRequestException(
    'currentPage cannot exceed totalPagesSnapshot',
  );
}
