import { describe, expect, it } from 'vitest';
import { DASHBOARD_NAV_GROUPS, isKnownCategorySlug, navGroupsFor, slugToCategory } from './dashboard-constants';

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

describe('navGroupsFor', () => {
  it('leaves skin navigation untouched', () =>
    expect(navGroupsFor('cutaneous-melanoma')).toBe(DASHBOARD_NAV_GROUPS));

  it('keeps only the agent live in a heme cancer', () => {
    const items = navGroupsFor('follicular-lymphoma').flat();
    expect(items.filter((i) => i.status === 'live').map((i) => i.key)).toEqual(['ai-agent']);
    expect(items.every((i) => i.key === 'ai-agent' || (i.section === undefined && i.children === undefined))).toBe(true);
    expect(items.find((i) => i.key === 'ai-agent')?.section).toBe('agent');
  });
});
