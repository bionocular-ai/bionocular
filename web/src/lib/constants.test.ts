import { describe, expect, it } from 'vitest';
import { hemeAgentRedirect, trialHref } from './constants';

describe('trialHref', () => {
  it('sends heme NCT links to the registry', () =>
    expect(trialHref('NCT06097364', 'follicular-lymphoma')).toEqual({
      href: 'https://clinicaltrials.gov/study/NCT06097364',
      external: true,
    }));

  it('keeps skin and slug-less links in the app', () => {
    expect(trialHref('NCT01234567', 'cutaneous-melanoma')).toEqual({
      href: '/trial/nct/NCT01234567?category=cutaneous-melanoma',
      external: false,
    });
    expect(trialHref('NCT01234567')).toEqual({ href: '/trial/nct/NCT01234567', external: false });
  });
});

describe('hemeAgentRedirect', () => {
  it.each([
    ['/dashboard/follicular-lymphoma', '/dashboard/follicular-lymphoma/agent'],
    ['/dashboard/follicular-lymphoma/', '/dashboard/follicular-lymphoma/agent'],
    ['/dashboard/follicular-lymphoma/landscape', '/dashboard/follicular-lymphoma/agent'],
    ['/dashboard/multiple-myeloma/analytics', '/dashboard/multiple-myeloma/agent'],
  ])('%s -> %s', (from, to) => expect(hemeAgentRedirect(from)).toBe(to));

  it.each([
    '/dashboard/follicular-lymphoma/agent',
    '/dashboard/follicular-lymphoma/agent/',
    '/dashboard',
    '/dashboard/cutaneous-melanoma/landscape',
    '/dashboard/not-a-cancer/landscape',
    '/trial/nct/NCT06097364',
  ])('leaves %s alone', (p) => expect(hemeAgentRedirect(p)).toBeNull());
});
