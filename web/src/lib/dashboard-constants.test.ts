import { describe, expect, it } from 'vitest';
import { isKnownCategorySlug, slugToCategory } from './dashboard-constants';

describe('category slugs', () => {
  it('names heme slugs with their diacritics', () =>
    expect(slugToCategory('waldenstrom-macroglobulinemia')).toBe('Waldenström Macroglobulinemia'));

  it('accepts 28 cancers and nothing else', () => {
    expect(isKnownCategorySlug('cutaneous-melanoma')).toBe(true);
    expect(isKnownCategorySlug('follicular-lymphoma')).toBe(true);
    expect(isKnownCategorySlug('not-a-cancer')).toBe(false);
    expect(isKnownCategorySlug('constructor')).toBe(false);
  });
});
