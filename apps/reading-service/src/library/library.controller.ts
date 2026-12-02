import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type CreateLibraryEntryDto,
  createLibraryEntrySchema,
} from './dto/create-library-entry.dto.js';
import {
  type LibraryCountsResponse,
  type LibraryEntryResponse,
  type LibraryListResponse,
  toLibraryEntryResponse,
} from './dto/library-response.dto.js';
import {
  type LibraryEntryIdParam,
  type ListLibraryQuery,
  libraryEntryIdParamSchema,
  listLibraryQuerySchema,
} from './dto/library-params.dto.js';
import {
  type UpdateLibraryProgressDto,
  updateLibraryProgressSchema,
} from './dto/update-library-progress.dto.js';
import {
  type UpdateLibraryStatusDto,
  updateLibraryStatusSchema,
} from './dto/update-library-status.dto.js';
import { LibraryService } from './library.service.js';

/**
 * Personal library endpoints. All routes require a valid access token (global
 * `AccessTokenGuard`; none are `@Public()`). Ownership always comes from the
 * JWT subject — never from a client-supplied user id.
 */
@Controller('library')
export class LibraryController {
  constructor(
    @Inject(LibraryService) private readonly library: LibraryService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async add(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createLibraryEntrySchema }) dto: CreateLibraryEntryDto,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<LibraryEntryResponse> {
    return toLibraryEntryResponse(
      await this.library.add(user.id, dto, requireBearer(authorization)),
    );
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listLibraryQuerySchema }) query: ListLibraryQuery,
  ): Promise<LibraryListResponse> {
    return this.library.list(user.id, query);
  }

  @Get('counts')
  @Header('Cache-Control', 'no-store')
  counts(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LibraryCountsResponse> {
    return this.library.counts(user.id);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  async getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: libraryEntryIdParamSchema }) id: LibraryEntryIdParam,
  ): Promise<LibraryEntryResponse> {
    return toLibraryEntryResponse(await this.library.getById(user.id, id));
  }

  @Patch(':id/status')
  @Header('Cache-Control', 'no-store')
  async updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: libraryEntryIdParamSchema }) id: LibraryEntryIdParam,
    @Body({ schema: updateLibraryStatusSchema }) dto: UpdateLibraryStatusDto,
  ): Promise<LibraryEntryResponse> {
    return toLibraryEntryResponse(
      await this.library.updateStatus(user.id, id, dto),
    );
  }

  @Patch(':id/progress')
  @Header('Cache-Control', 'no-store')
  async updateProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: libraryEntryIdParamSchema }) id: LibraryEntryIdParam,
    @Body({ schema: updateLibraryProgressSchema })
    dto: UpdateLibraryProgressDto,
  ): Promise<LibraryEntryResponse> {
    return toLibraryEntryResponse(
      await this.library.updateProgress(user.id, id, dto),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: libraryEntryIdParamSchema }) id: LibraryEntryIdParam,
  ): Promise<void> {
    await this.library.remove(user.id, id);
  }
}

function requireBearer(authorization: string | undefined): string {
  if (
    typeof authorization !== 'string' ||
    !authorization.toLowerCase().startsWith('bearer ')
  ) {
    // The guard already rejected missing tokens; this covers malformed headers
    // before we forward anything to Book Catalog.
    throw new UnauthorizedException('Missing bearer token');
  }
  return authorization;
}
