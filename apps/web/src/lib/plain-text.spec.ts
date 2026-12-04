import { describe, expect, it } from 'vitest';

import {
  decodeHtmlEntities,
  htmlDescriptionToParagraphs,
} from '@/lib/plain-text';

describe('plain-text helpers', () => {
  it('decodes common HTML entities', () => {
    expect(decodeHtmlEntities('Tom &amp; Jerry &#39;s &nbsp;tale')).toBe(
      "Tom & Jerry 's  tale",
    );
  });

  it('strips paragraph tags into separate paragraphs', () => {
    expect(
      htmlDescriptionToParagraphs(
        '<p>Illustrated by Arthur Rackham.</p> <p>Far from fading with time.</p>',
      ),
    ).toEqual([
      'Illustrated by Arthur Rackham.',
      'Far from fading with time.',
    ]);
  });

  it('returns an empty list for blank input', () => {
    expect(htmlDescriptionToParagraphs(null)).toEqual([]);
    expect(htmlDescriptionToParagraphs('   ')).toEqual([]);
  });
});
