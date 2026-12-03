import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { BookCatalogClient } from '../book-catalog/book-catalog.client.js';
import { detectColdStart } from '../engine/cold-start.js';
import { genresToDiscoveryQuery } from '../engine/genres.js';
import { rankRecommendations } from '../engine/rank-recommendations.js';
import type {
  CandidateBook,
  LibraryBookMeta,
  RecommendationSection,
} from '../engine/types.js';
import { ReadingServiceClient } from '../reading-service/reading-service.client.js';
import { ReviewServiceClient } from '../review-service/review-service.client.js';
import { UserServiceClient } from '../user-service/user-service.client.js';
import { CacheService, type CacheKind } from './cache.service.js';
import type { RecommendationListResponse } from './dto/recommendation-response.dto.js';
import { RecommendationSettings } from './recommendation.settings.js';
import { buildUserSignals } from './signal-builder.js';

@Injectable()
export class RecommendationsService {
  constructor(
    @Inject(UserServiceClient) private readonly users: UserServiceClient,
    @Inject(ReadingServiceClient) private readonly reading: ReadingServiceClient,
    @Inject(ReviewServiceClient) private readonly reviews: ReviewServiceClient,
    @Inject(BookCatalogClient) private readonly catalog: BookCatalogClient,
    @Inject(CacheService) private readonly cache: CacheService,
    @Inject(RecommendationSettings)
    private readonly recommendationSettings: RecommendationSettings,
  ) {}

  async forMe(
    userId: string,
    authorization: string,
    limit?: number,
    offset?: number,
    genre?: string,
  ): Promise<RecommendationListResponse> {
    return this.generateList(
      userId,
      authorization,
      'personalized',
      'default',
      {
        limit,
        offset,
        genre,
        excludeLibrary: true,
      },
    );
  }

  async discover(
    userId: string,
    authorization: string,
    limit?: number,
    offset?: number,
    genre?: string,
  ): Promise<RecommendationListResponse> {
    return this.generateList(userId, authorization, 'discover', 'default', {
      limit,
      offset,
      genre,
      excludeLibrary: true,
    });
  }

  async popular(
    userId: string,
    authorization: string,
    limit?: number,
    offset?: number,
    genre?: string,
  ): Promise<RecommendationListResponse> {
    return this.generateList(userId, authorization, 'popular', 'default', {
      limit,
      offset,
      genre,
      excludeLibrary: true,
    });
  }

  async similar(
    userId: string,
    authorization: string,
    bookId: string,
    limit?: number,
    offset?: number,
    excludeLibrary = false,
  ): Promise<RecommendationListResponse> {
    const seed = await this.catalog.getStoredBook(bookId, authorization);
    if (!seed) {
      throw new NotFoundException('Book not found');
    }

    return this.generateList(userId, authorization, 'similar', bookId, {
      limit,
      offset,
      excludeLibrary,
      seedBook: this.toLibraryMeta(seed, 'READ'),
      excludeBookIds: new Set([bookId]),
      excludeVolumeIds: new Set([seed.providerVolumeId]),
    });
  }

  async refresh(
    userId: string,
    authorization: string,
  ): Promise<RecommendationListResponse> {
    await this.cache.invalidateUser(userId);
    return this.forMe(userId, authorization);
  }

  private async generateList(
    userId: string,
    authorization: string,
    section: RecommendationSection,
    contextKey: string,
    options: {
      limit?: number;
      offset?: number;
      genre?: string;
      excludeLibrary: boolean;
      seedBook?: LibraryBookMeta;
      excludeBookIds?: Set<string>;
      excludeVolumeIds?: Set<string>;
    },
  ): Promise<RecommendationListResponse> {
    const kind = section as CacheKind;
    const cached = await this.cache.read(userId, kind, contextKey);
    if (cached) {
      return this.applyPagination(cached, options.limit, options.offset);
    }

    const limit = this.clampLimit(options.limit);
    const offset = options.offset ?? 0;

    const [profile, libraryEntries, ratings] = await Promise.all([
      this.users.getMeProfile(authorization),
      this.reading.listAllLibraryEntries(authorization),
      this.reviews.listMyRatings(authorization),
    ]);

    const bookIds = libraryEntries.map((e) => e.bookId);
    const storedByBookId = await this.catalog.getBooksByIds(
      bookIds,
      authorization,
    );

    const preferredGenres = profile?.preferredGenres ?? [];
    const signals = buildUserSignals({
      preferredGenres,
      libraryEntries,
      storedByBookId,
      ratings,
    });

    const cold = detectColdStart(signals, ratings);

    const discoveryGenres = this.discoveryGenreQuery(
      section,
      preferredGenres,
      signals.affinityGenres,
      options.seedBook,
      options.genre,
      cold.coldStart,
    );

    const discovery = await this.catalog.discovery(
      authorization,
      discoveryGenres,
    );

    const candidates = this.discoveryToCandidates(discovery, section);

    const { items, total } = rankRecommendations(
      candidates,
      signals,
      {
        section,
        seedBook: options.seedBook,
        trendingGenre: cold.coldStart
          ? (options.genre ?? preferredGenres[0] ?? null)
          : null,
      },
      {
        limit: this.recommendationSettings.maxLimit,
        offset: 0,
        excludeLibrary: options.excludeLibrary,
        excludeBookIds: options.excludeBookIds,
        excludeVolumeIds: options.excludeVolumeIds,
        genreFilter: options.genre ?? null,
      },
    );

    const generatedAt = new Date().toISOString();
    const full: RecommendationListResponse = {
      items: items.slice(offset, offset + limit),
      total,
      limit,
      offset,
      generatedAt,
      cacheHit: false,
      coldStart: cold.coldStart,
    };

    await this.cache.write(userId, kind, contextKey, {
      ...full,
      items,
      limit: this.recommendationSettings.maxLimit,
      offset: 0,
    });

    return full;
  }

  private applyPagination(
    cached: RecommendationListResponse,
    limitInput?: number,
    offsetInput?: number,
  ): RecommendationListResponse {
    const limit = this.clampLimit(limitInput);
    const offset = offsetInput ?? 0;
    return {
      ...cached,
      items: cached.items.slice(offset, offset + limit),
      limit,
      offset,
      cacheHit: true,
    };
  }

  private clampLimit(limit?: number): number {
    const value = limit ?? this.recommendationSettings.defaultLimit;
    return Math.min(
      Math.max(1, value),
      this.recommendationSettings.maxLimit,
    );
  }

  private discoveryGenreQuery(
    section: RecommendationSection,
    preferred: readonly string[],
    affinity: readonly string[],
    seedBook: LibraryBookMeta | undefined,
    genreFilter: string | undefined,
    coldStart: boolean,
  ): string | undefined {
    if (genreFilter) {
      return genresToDiscoveryQuery([genreFilter]);
    }
    if (section === 'similar' && seedBook) {
      const tokens = seedBook.categories.length
        ? seedBook.categories.slice(0, 3)
        : preferred;
      return genresToDiscoveryQuery(tokens);
    }
    if (coldStart || section === 'discover' || section === 'popular') {
      const combined = [...preferred, ...affinity];
      if (combined.length > 0) {
        return genresToDiscoveryQuery(combined);
      }
      return undefined;
    }
    const personalized = [...new Set([...preferred, ...affinity])];
    return personalized.length > 0
      ? genresToDiscoveryQuery(personalized)
      : undefined;
  }

  private discoveryToCandidates(
    discovery: Awaited<ReturnType<BookCatalogClient['discovery']>>,
    section: RecommendationSection,
  ): CandidateBook[] {
    if (!discovery) {
      return [];
    }

    const candidates: CandidateBook[] = [];
    let sectionIndex = 0;
    for (const sec of discovery.sections) {
      if (sec.status !== 'ok') {
        sectionIndex += 1;
        continue;
      }
      let bookIndex = 0;
      for (const book of sec.books) {
        const syntheticPopularity = Math.max(
          0,
          1 - (sectionIndex * 0.08 + bookIndex * 0.02),
        );
        candidates.push({
          id: book.providerVolumeId,
          bookId: null,
          provider: 'google-books',
          providerVolumeId: book.providerVolumeId,
          title: book.title,
          authors: book.authors,
          categories: book.categories,
          coverImageUrl: book.coverImageUrl,
          language: book.language,
          popularityScore:
            section === 'popular' ? syntheticPopularity : syntheticPopularity * 0.6,
          popularityRatingCount: section === 'popular' ? 0 : 0,
        });
        bookIndex += 1;
      }
      sectionIndex += 1;
    }

    return candidates;
  }

  private toLibraryMeta(
    stored: NonNullable<Awaited<ReturnType<BookCatalogClient['getStoredBook']>>>,
    status: LibraryBookMeta['status'],
  ): LibraryBookMeta {
    return {
      bookId: stored.id,
      providerVolumeId: stored.providerVolumeId,
      title: stored.title,
      authors: stored.authors,
      categories: stored.categories,
      language: stored.language,
      status,
    };
  }
}