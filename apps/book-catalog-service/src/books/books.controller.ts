import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';

import { BooksService } from './books.service.js';
import {
  bookIdParamSchema,
  googleBooksVolumeIdParamSchema,
} from './dto/book-params.dto.js';
import type {
  BookDiscoveryResponse,
  BookImportResponse,
  BookSearchResponse,
  ProviderBookResponse,
  StoredBookResponse,
} from './dto/book-response.dto.js';
import {
  type DiscoveryBooksQuery,
  discoveryBooksQuerySchema,
} from './dto/discovery-books.dto.js';
import {
  type SearchBooksQuery,
  searchBooksQuerySchema,
} from './dto/search-books.dto.js';

/**
 * Book discovery and catalog endpoints. All routes require a valid access
 * token (global `AccessTokenGuard`; none are `@Public()`).
 */
@Controller('books')
export class BooksController {
  constructor(@Inject(BooksService) private readonly books: BooksService) {}

  @Get('search')
  @Header('Cache-Control', 'no-store')
  search(
    @Query({ schema: searchBooksQuerySchema }) query: SearchBooksQuery,
  ): Promise<BookSearchResponse> {
    return this.books.search(query);
  }

  @Get('discovery')
  @Header('Cache-Control', 'no-store')
  discovery(
    @Query({ schema: discoveryBooksQuerySchema }) query: DiscoveryBooksQuery,
  ): Promise<BookDiscoveryResponse> {
    return this.books.discovery(query);
  }

  @Get('provider/google-books/:volumeId')
  @Header('Cache-Control', 'no-store')
  getGoogleBooksVolume(
    @Param('volumeId', { schema: googleBooksVolumeIdParamSchema })
    volumeId: string,
  ): Promise<ProviderBookResponse> {
    return this.books.getGoogleBooksVolume(volumeId);
  }

  @Post('import/google-books/:volumeId')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  importGoogleBooksVolume(
    @Param('volumeId', { schema: googleBooksVolumeIdParamSchema })
    volumeId: string,
  ): Promise<BookImportResponse> {
    return this.books.importGoogleBooksVolume(volumeId);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  getById(
    @Param('id', { schema: bookIdParamSchema }) id: string,
  ): Promise<StoredBookResponse> {
    return this.books.getById(id);
  }
}
