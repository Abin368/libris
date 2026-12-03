'use client';

import { useEffect, useMemo, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { ApiError } from '@/lib/api-client';
import {
  mergeRecommendationPages,
  recommendationDedupeKey,
  type ListRecommendationsParams,
  type RecommendationItem,
  type RecommendationListResponse,
} from '@/lib/recommendations';

const DEFAULT_PAGE_SIZE = 12;

export function usePaginatedRecommendations(
  query: (
    params: ListRecommendationsParams,
  ) => UseQueryResult<RecommendationListResponse, ApiError>,
  genreFilter: string | undefined,
  pageSize = DEFAULT_PAGE_SIZE,
) {
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<RecommendationItem[]>([]);

  const params = useMemo(
    () => ({
      limit: pageSize,
      offset,
      ...(genreFilter ? { genre: genreFilter } : {}),
    }),
    [genreFilter, offset, pageSize],
  );

  const result = query(params);

  useEffect(() => {
    if (!result.data) {
      return;
    }
    setItems((prev) => {
      if (offset === 0) {
        return result.data.items;
      }
      const seen = new Set(prev.map(recommendationDedupeKey));
      const { items: merged } = mergeRecommendationPages(
        prev,
        result.data.items,
        seen,
      );
      return merged;
    });
  }, [result.data, offset]);

  return { items, offset, setOffset, query: result };
}