import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { Public } from '../auth/public.decorator.js';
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
import type {
  CoverIssueReportResponse,
  CoverOverrideResponse,
  CoverReportsListResponse,
} from './dto/cover-report-response.dto.js';
import {
  type CreateCoverReportDto,
  coverReportIdParamSchema,
  createCoverReportSchema,
  type ListAdminCoverReportsQuery,
  listAdminCoverReportsQuerySchema,
  type ReviewCoverReportDto,
  reviewCoverReportSchema,
  type SetCoverOverrideDto,
  setCoverOverrideSchema,
} from './dto/cover-report.dto.js';
import {
  type DiscoveryBooksQuery,
  discoveryBooksQuerySchema,
} from './dto/discovery-books.dto.js';
import {
  type SearchBooksQuery,
  searchBooksQuerySchema,
} from './dto/search-books.dto.js';

/**
 * Only the explicit guest read routes are public. Other routes require a valid access
 * token (global `AccessTokenGuard`). Admin routes also
 * require `ADMIN` via `@Roles` / global `RolesGuard`.
 */
@Controller('books')
export class BooksController {
  constructor(@Inject(BooksService) private readonly books: BooksService) {}

  @Public()
  @Get('guest/search')
  @Header('Cache-Control', 'no-store')
  guestSearch(
    @Query({ schema: searchBooksQuerySchema }) query: SearchBooksQuery,
  ): Promise<BookSearchResponse> {
    return this.books.search(query);
  }

  @Public()
  @Get('guest/discovery')
  @Header('Cache-Control', 'no-store')
  guestDiscovery(
    @Query({ schema: discoveryBooksQuerySchema }) query: DiscoveryBooksQuery,
  ): Promise<BookDiscoveryResponse> {
    return this.books.discovery(query);
  }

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

  @Post('cover-reports')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  createCoverReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createCoverReportSchema }) dto: CreateCoverReportDto,
  ): Promise<CoverIssueReportResponse> {
    return this.books.createCoverReport(user.id, dto);
  }

  @Get('cover-reports/me')
  @Header('Cache-Control', 'no-store')
  listMyCoverReports(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CoverIssueReportResponse[]> {
    return this.books.listMyCoverReports(user.id);
  }

  @Roles('ADMIN')
  @Get('admin/cover-reports')
  @Header('Cache-Control', 'no-store')
  listAdminCoverReports(
    @Query({ schema: listAdminCoverReportsQuerySchema })
    query: ListAdminCoverReportsQuery,
  ): Promise<CoverReportsListResponse> {
    return this.books.listAdminCoverReports(query);
  }

  @Roles('ADMIN')
  @Post('admin/cover-reports/:id/review')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  reviewCoverReport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: coverReportIdParamSchema }) id: string,
    @Body({ schema: reviewCoverReportSchema }) dto: ReviewCoverReportDto,
  ): Promise<CoverIssueReportResponse> {
    return this.books.reviewCoverReport(id, user.id, dto);
  }

  @Roles('ADMIN')
  @Put('admin/books/:id/cover-override')
  @Header('Cache-Control', 'no-store')
  setCoverOverride(
    @Param('id', { schema: bookIdParamSchema }) id: string,
    @Body({ schema: setCoverOverrideSchema }) dto: SetCoverOverrideDto,
  ): Promise<CoverOverrideResponse> {
    return this.books.setCoverOverride(id, dto);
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
