import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_COLLAPSED } from '@/lib/portfolio';

// The real hook builds a Supabase client from env vars a unit test does not have.
vi.mock('@/lib/supabase/hooks', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }));

import DiseasePortfolios from './DiseasePortfolios';

/** The franchise header button for `key`, and the panel it controls. */
function franchise(html: string, key: string) {
  const button = html.match(new RegExp(`<button[^>]*aria-controls="portfolio-${key}"[^>]*>`))?.[0] ?? '';
  const panel = html.match(new RegExp(`<div[^>]*id="portfolio-${key}"[^>]*>`))?.[0] ?? '';
  return { button, panel };
}

describe('DiseasePortfolios', () => {
  it('renders skin open and hematology collapsed by default', () => {
    const html = renderToStaticMarkup(<DiseasePortfolios initialCollapsed={DEFAULT_COLLAPSED} />);
    const skin = franchise(html, 'skin');
    const heme = franchise(html, 'heme');
    expect(skin.button).toContain('aria-expanded="true"');
    expect(skin.panel).not.toContain('inert');
    expect(heme.button).toContain('aria-expanded="false"');
    expect(heme.panel).toContain('inert');
    expect(html).toContain('>New<');
    expect(html).toContain('Myeloma &amp; plasma cell · Leukemias · Lymphomas · Myeloid neoplasms · Across diseases');
    expect(html.replace(/<[^>]+>/g, '')).toContain('Oncology Intelligence · 28 Indications · 2 Franchises');
  });

  it('renders a saved state on the server', () => {
    const html = renderToStaticMarkup(<DiseasePortfolios initialCollapsed={{ skin: true, heme: false }} />);
    expect(franchise(html, 'skin').button).toContain('aria-expanded="false"');
    expect(franchise(html, 'skin').panel).toContain('inert');
    expect(franchise(html, 'heme').button).toContain('aria-expanded="true"');
    expect(franchise(html, 'heme').panel).not.toContain('inert');
  });

  it('numbers the cards 01-28 and links heme cards to the agent', () => {
    const html = renderToStaticMarkup(<DiseasePortfolios initialCollapsed={DEFAULT_COLLAPSED} />);
    expect(html).toContain('>01<');
    expect(html).toContain('>28<');
    expect(html).toContain('href="/dashboard/follicular-lymphoma/agent"');
    expect(html).toMatch(/Ask the agent<svg[^>]*lucide-arrow-right/);
    expect(html).toMatch(/Open dashboard<svg[^>]*lucide-arrow-right/);
  });
});
