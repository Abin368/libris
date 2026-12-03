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
  type CreateReviewDto,
  createReviewSchema,
} from './dto/create-review.dto.js';
import {
  type BookIdParam,
  type ListBookReviewsQuery,
  type MyReviewQuery,
  type ReviewIdParam,
  bookIdParamSchema,
  listBookReviewsQuerySchema,
  myReviewQuerySchema,
  reviewIdParamSchema,
} from './dto/review-params.dto.js';
import {
  type BookReviewsResponse,
  type RatingSummary,
  type ReviewResponse,
  toReviewResponse,
} from './dto/review-response.dto.js';
import {
  type UpdateReviewDto,
  updateReviewSchema,
} from './dto/update-review.dto.js';
import { ReviewsService } from './reviews.service.js';

/**
 * Rating and review endpoints. All routes require a valid access token (global
 * `AccessTokenGuard`; none are `@Public()`). Ownership always comes from the
 * JWT subject — never from a client-supplied user id.
 */
@Controller('reviews')
export class ReviewsController {
  constructor(
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createReviewSchema }) dto: CreateReviewDto,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<ReviewResponse> {
    return toReviewResponse(
      await this.reviews.create(user.id, dto, requireBearer(authorization)),
    );
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  async getMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: myReviewQuerySchema }) query: MyReviewQuery,
  ): Promise<ReviewResponse | null> {
    const review = await this.reviews.getMine(user.id, query);
    return review ? toReviewResponse(review) : null;
  }

  @Get('books/:bookId/summary')
  @Header('Cache-Control', 'no-store')
  summary(
    @Param('bookId', { schema: bookIdParamSchema }) bookId: BookIdParam,
  ): Promise<RatingSummary> {
    return this.reviews.summaryForBook(bookId);
  }

  @Get('books/:bookId')
  @Header('Cache-Control', 'no-store')
  listForBook(
    @Param('bookId', { schema: bookIdParamSchema }) bookId: BookIdParam,
    @Query({ schema: listBookReviewsQuerySchema }) query: ListBookReviewsQuery,
  ): Promise<BookReviewsResponse> {
    return this.reviews.listForBook(bookId, query);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: reviewIdParamSchema }) id: ReviewIdParam,
    @Body({ schema: updateReviewSchema }) dto: UpdateReviewDto,
  ): Promise<ReviewResponse> {
    return toReviewResponse(await this.reviews.update(user.id, id, dto));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: reviewIdParamSchema }) id: ReviewIdParam,
  ): Promise<void> {
    await this.reviews.remove(user.id, id);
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
