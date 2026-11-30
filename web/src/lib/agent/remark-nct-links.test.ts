import { describe, expect, it } from 'vitest';
import { remarkNctLinks } from './remark-nct-links';

function linkFor(categorySlug: string) {
  const tree = {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', value: 'See NCT06097364.' }] }],
  };
  remarkNctLinks(categorySlug)()(tree);
  return tree.children[0].children[1];
}

describe('remarkNctLinks', () => {
  it('links a heme NCT id to the registry', () =>
    expect(linkFor('follicular-lymphoma')).toMatchObject({
      type: 'link',
      url: 'https://clinicaltrials.gov/study/NCT06097364',
    }));

  it('keeps a skin NCT id on the trial page', () =>
    expect(linkFor('cutaneous-melanoma')).toMatchObject({
      type: 'link',
      url: '/trial/nct/NCT06097364?category=cutaneous-melanoma',
    }));
});
