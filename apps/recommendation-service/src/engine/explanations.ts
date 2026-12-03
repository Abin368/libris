import type { ExplanationCode, ScoredRecommendation, UserSignals } from './types.js';

const MESSAGES: Record<ExplanationCode, (ctx: ExplainContext) => string> = {
  genre_pref: (ctx) => {
    const genre = ctx.topGenre ?? 'your preferred';
    return `Matches your preferred ${genre} genre.`;
  },
  genre_affinity: () => 'Similar to a book you rated highly.',
  author_match: () => 'Shares an author with a book in your library.',
  language_match: () => 'Written in a language you often read.',
  rating_affinity: () => 'Similar to a book you rated highly.',
  negative_rating: () => 'Overlaps with categories you rated lower.',
  reading_list: () => 'Based on books in your reading list.',
  popularity: () => 'Popular among Libris readers.',
  trending: (ctx) => {
    const genre = ctx.topGenre ?? 'this';
    return `Trending in ${genre}.`;
  },
};

interface ExplainContext {
  signals: UserSignals;
  topGenre: string | null;
}

function topContributingCodes(
  scored: ScoredRecommendation,
  max = 2,
): ExplanationCode[] {
  const entries = Object.entries(scored.signalWeights) as [
    ExplanationCode,
    number,
  ][];
  entries.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const picked: ExplanationCode[] = [];
  for (const [code] of entries) {
    if (code === 'negative_rating') {
      continue;
    }
    if (!picked.includes(code)) {
      picked.push(code);
    }
    if (picked.length >= max) {
      break;
    }
  }
  if (picked.length === 0 && scored.reasons.length > 0) {
    return scored.reasons.filter((r) => r !== 'negative_rating').slice(0, max);
  }
  return picked;
}

export function explainRecommendation(
  scored: ScoredRecommendation,
  signals: UserSignals,
): string {
  const topGenre =
    signals.preferredGenres[0] ??
    signals.affinityGenres[0] ??
    scored.candidate.categories[0] ??
    null;
  const ctx: ExplainContext = { signals, topGenre };
  const codes = topContributingCodes(scored);
  if (codes.length === 0) {
    return 'Suggested based on your reading activity.';
  }
  return codes.map((code) => MESSAGES[code](ctx)).join(' ');
}