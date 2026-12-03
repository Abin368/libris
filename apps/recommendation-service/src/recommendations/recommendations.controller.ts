import {
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type RecommendationQuery,
  type SimilarQuery,
  recommendationQuerySchema,
  similarQuerySchema,
} from './dto/recommendation-query.dto.js';
import type { RecommendationListResponse } from './dto/recommendation-response.dto.js';
import { RecommendationsService } from './recommendations.service.js';

const bookIdParamSchema = z.uuid();

@Controller('recommendations')
export class RecommendationsController {
  constructor(
    @Inject(RecommendationsService)
    private readonly recommendations: RecommendationsService,
  ) {}

  @Get('for-me')
  @Header('Cache-Control', 'no-store')
  forMe(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: recommendationQuerySchema }) query: RecommendationQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<RecommendationListResponse> {
    return this.recommendations.forMe(
      user.id,
      requireBearer(authorization),
      query.limit,
      query.offset,
      query.genre,
    );
  }

  @Get('discover')
  @Header('Cache-Control', 'no-store')
  discover(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: recommendationQuerySchema }) query: RecommendationQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<RecommendationListResponse> {
    return this.recommendations.discover(
      user.id,
      requireBearer(authorization),
      query.limit,
      query.offset,
      query.genre,
    );
  }

  @Get('popular')
  @Header('Cache-Control', 'no-store')
  popular(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: recommendationQuerySchema }) query: RecommendationQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<RecommendationListResponse> {
    return this.recommendations.popular(
      user.id,
      requireBearer(authorization),
      query.limit,
      query.offset,
      query.genre,
    );
  }

  @Get('similar/:bookId')
  @Header('Cache-Control', 'no-store')
  similar(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bookId', { schema: bookIdParamSchema }) bookId: string,
    @Query({ schema: similarQuerySchema }) query: SimilarQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<RecommendationListResponse> {
    return this.recommendations.similar(
      user.id,
      requireBearer(authorization),
      bookId,
      query.limit,
      query.offset,
      query.excludeLibrary ?? false,
    );
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  refresh(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<RecommendationListResponse> {
    return this.recommendations.refresh(
      user.id,
      requireBearer(authorization),
    );
  }
}

function requireBearer(authorization: string | undefined): string {
  if (
    typeof authorization !== 'string' ||
    !authorization.toLowerCase().startsWith('bearer ')
  ) {
    throw new UnauthorizedException('Missing bearer token');
  }
  return authorization;
}