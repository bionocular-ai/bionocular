import { dashboardRoute } from './constants';
import { HEME_CANCERS, HEME_FAMILIES } from './heme-cancers';

export type FranchiseKey = 'skin' | 'heme';

export interface PortfolioCancer {
  slug: string;
  name: string;
  accent: string;
  family: string;
  href: string;
  action: 'Open dashboard' | 'Ask the agent';
}

export interface Franchise {
  key: FranchiseKey;
  name: string;
  /** `**text**` is drawn bold. */
  scope: string;
  isNew: boolean;
  families: { name: string; cancers: PortfolioCancer[] }[];
}

export const HEME_ACCENT = '#4F6B2A';

const skin = (family: string, name: string, slug: string, accent: string): PortfolioCancer => ({
  slug,
  name,
  accent,
  family,
  href: dashboardRoute(slug),
  action: 'Open dashboard',
});

const SKIN_CANCERS: PortfolioCancer[] = [
  skin('Melanoma', 'Cutaneous / Metastatic Melanoma', 'cutaneous-melanoma', '#1B4F65'),
  skin('Melanoma', 'Cutaneous Melanoma (Brain/CNS Metastases)', 'cutaneous-melanoma-with-brain-cns-metastasis', '#5B3E8F'),
  skin('Melanoma', 'Acral Melanoma', 'acral-melanoma', '#7B3FA0'),
  skin('Melanoma', 'Mucosal Melanoma', 'mucosal-melanoma', '#A63820'),
  skin('Melanoma', 'Uveal Melanoma', 'uveal-melanoma', '#1A4A8A'),
  skin('Other skin cancers', 'Cutaneous Squamous Cell Carcinoma (cSCC)', 'cutaneous-squamous-cell-carcinoma', '#2D7D5A'),
  skin('Other skin cancers', 'Basal Cell Carcinoma (BCC)', 'basal-cell-carcinoma', '#8A5C1E'),
  skin('Other skin cancers', 'Merkel Cell Carcinoma (MCC)', 'merkel-cell-carcinoma', '#1E7070'),
];

const HEME_PORTFOLIO: PortfolioCancer[] = HEME_CANCERS.map((c) => ({
  slug: c.slug,
  name: c.label,
  accent: HEME_ACCENT,
  family: c.family,
  href: dashboardRoute(c.slug, 'agent'),
  action: 'Ask the agent',
}));

const byFamily = (names: readonly string[], cancers: PortfolioCancer[]) =>
  names.map((name) => ({ name, cancers: cancers.filter((c) => c.family === name) }));

export const FRANCHISES: Franchise[] = [
  {
    key: 'skin',
    name: 'Skin Cancer & Melanoma',
    scope: 'Every section',
    isNew: false,
    families: byFamily(['Melanoma', 'Other skin cancers'], SKIN_CANCERS),
  },
  {
    key: 'heme',
    name: 'Hematology',
    scope: '**AI agent** over ASH 2025 abstracts · other sections coming',
    isNew: true,
    families: byFamily(HEME_FAMILIES, HEME_PORTFOLIO),
  },
];

export const PORTFOLIO_COOKIE = 'portfolio_collapsed';

export const DEFAULT_COLLAPSED: Record<FranchiseKey, boolean> = { skin: false, heme: true };

/** The saved collapsed state from the cookie value; anything unreadable falls back to the defaults. */
export function parseCollapsed(raw: string | undefined): Record<FranchiseKey, boolean> {
  let saved: unknown;
  try {
    saved = JSON.parse(decodeURIComponent(raw ?? ''));
  } catch {
    return { ...DEFAULT_COLLAPSED };
  }
  const read = (key: FranchiseKey) => {
    const value = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>)[key] : undefined;
    return typeof value === 'boolean' ? value : DEFAULT_COLLAPSED[key];
  };
  return { skin: read('skin'), heme: read('heme') };
}

export function serializeCollapsed(state: Record<FranchiseKey, boolean>): string {
  return encodeURIComponent(JSON.stringify(state));
}

export type CollapsedState = Record<FranchiseKey, boolean>;
/** Toggles made while filtering; they live only as long as the query. */
export type FilterOverrides = Partial<CollapsedState>;

/** While filtering, every franchise is open unless toggled shut; otherwise the saved state shows. */
export function effectiveCollapsed(saved: CollapsedState, overrides: FilterOverrides, filtering: boolean): CollapsedState {
  return filtering ? { skin: overrides.skin ?? false, heme: overrides.heme ?? false } : saved;
}

/** A toggle while filtering changes only the overrides; otherwise it changes the saved state. */
export function toggleCollapsed(
  saved: CollapsedState,
  overrides: FilterOverrides,
  filtering: boolean,
  key: FranchiseKey,
): { saved: CollapsedState; overrides: FilterOverrides } {
  const flipped = !effectiveCollapsed(saved, overrides, filtering)[key];
  return filtering
    ? { saved, overrides: { ...overrides, [key]: flipped } }
    : { saved: { ...saved, [key]: flipped }, overrides };
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Case- and diacritic-insensitive substring match, so "waldenstrom" finds "Waldenström". */
export function matchesQuery(name: string, query: string): boolean {
  return fold(name).includes(fold(query));
}
