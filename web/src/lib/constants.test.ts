import { describe, expect, it } from 'vitest';
import { trialHref } from './constants';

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
