import { describe, expect, it } from 'vitest';
import { HEME_FAMILIES } from './heme-cancers';
import { FRANCHISES, effectiveCollapsed, matchesQuery, parseCollapsed, serializeCollapsed, toggleCollapsed } from './portfolio';

describe('FRANCHISES', () => {
  it('has 8 skin and 20 heme cancers, numbered in one list', () => {
    expect(FRANCHISES.map((f) => f.key)).toEqual(['skin', 'heme']);
    expect(FRANCHISES[0].families.flatMap((f) => f.cancers)).toHaveLength(8);
    expect(FRANCHISES[1].families.flatMap((f) => f.cancers)).toHaveLength(20);
    expect(FRANCHISES[1].families.map((f) => f.name)).toEqual(HEME_FAMILIES);
  });

  it('sends heme cards to the agent and skin cards to the dashboard', () => {
    const all = FRANCHISES.flatMap((f) => f.families.flatMap((g) => g.cancers));
    expect(all.find((c) => c.slug === 'follicular-lymphoma')).toMatchObject({ href: '/dashboard/follicular-lymphoma/agent', action: 'Ask the agent', accent: '#4F6B2A' });
    expect(all.find((c) => c.slug === 'uveal-melanoma')).toMatchObject({ href: '/dashboard/uveal-melanoma', action: 'Open dashboard' });
  });
});

describe('parseCollapsed', () => {
  it.each([undefined, '', '%7Bbad', encodeURIComponent('{"skin":"yes","zzz":true}'), encodeURIComponent('[1,2]')])(
    'falls back to the defaults on %s', (raw) => expect(parseCollapsed(raw)).toEqual({ skin: false, heme: true }));

  it('round-trips a saved state', () =>
    expect(parseCollapsed(serializeCollapsed({ skin: true, heme: false }))).toEqual({ skin: true, heme: false }));
});

describe('matchesQuery', () => {
  it.each([['waldenstrom', 'Waldenström Macroglobulinemia'], ['  LYMPH ', 'Follicular Lymphoma'], ['', 'Acral Melanoma']])(
    '%s matches %s', (q, name) => expect(matchesQuery(name, q)).toBe(true));

  it('rejects a non-match', () => expect(matchesQuery('Acral Melanoma', 'myeloma')).toBe(false));
});

describe('filter collapse', () => {
  const saved = { skin: false, heme: true };

  it('opens every franchise while filtering', () =>
    expect(effectiveCollapsed(saved, {}, true)).toEqual({ skin: false, heme: false }));

  it('restores the saved state when the filter clears', () =>
    expect(effectiveCollapsed(saved, { skin: true }, false)).toBe(saved));

  it('keeps a toggle made while filtering out of the saved state', () => {
    const next = toggleCollapsed(saved, {}, true, 'heme');
    expect(next.saved).toBe(saved);
    expect(effectiveCollapsed(next.saved, next.overrides, true)).toEqual({ skin: false, heme: true });
    expect(effectiveCollapsed(next.saved, next.overrides, false)).toEqual(saved);
  });

  it('saves a toggle made without a filter', () =>
    expect(toggleCollapsed(saved, {}, false, 'heme').saved).toEqual({ skin: false, heme: false }));
});
