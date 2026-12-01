/**
 * Application constants
 * Centralized constants to avoid magic strings and improve maintainability
 */

import { isHemeSlug } from './heme-cancers';

export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  SIGNUP: '/signup',
  FORGOT_PASSWORD: '/forgot-password',
  RESET_PASSWORD: '/reset-password',
  DASHBOARD: '/dashboard',
  ANALYTICS: '/analytics',
  AGENT: '/agent',
} as const;

export const PUBLIC_ROUTES = [
  ROUTES.HOME,
  ROUTES.LOGIN,
  ROUTES.SIGNUP,
  ROUTES.FORGOT_PASSWORD,
  ROUTES.RESET_PASSWORD,
  ROUTES.ANALYTICS,
] as const;

export const AUTH_ERROR_MESSAGES = {
  INVALID_CREDENTIALS: 'Invalid email or password',
  GENERIC_ERROR: 'An error occurred. Please try again.',
  REQUIRED_FIELDS: 'Please enter both email and password',
  INVALID_EMAIL: 'Please enter a valid email address',
} as const;

/**
 * Anchored on purpose - PostgREST takes whatever string it is handed, and the
 * agent table links only cells that are really NCT numbers.
 */
export const NCT_ID_PATTERN = /^NCT\d{8}$/;

/** Trial detail page for an NCT number, scoped to the dashboard category it was reached from. */
export function trialRoute(nctId: string, categorySlug?: string): string {
  const qs = categorySlug ? `?${new URLSearchParams({ category: categorySlug }).toString()}` : '';
  return `/trial/nct/${nctId}${qs}`;
}

/** A trial's page on ClinicalTrials.gov, by NCT number. */
export const REGISTRY_STUDY_URL = 'https://clinicaltrials.gov/study/';

/**
 * Where an NCT number in an agent answer links to. A heme trial has no trial
 * page of its own yet - the in-app one is built for melanoma, with a landscape
 * back-link and an outcomes table that would show ASH arms without their
 * response rates - so it goes to the registry its record came from.
 */
export function trialHref(nctId: string, categorySlug?: string): { href: string; external: boolean } {
  if (categorySlug && isHemeSlug(categorySlug)) {
    return { href: `${REGISTRY_STUDY_URL}${nctId}`, external: true };
  }
  return { href: trialRoute(nctId, categorySlug), external: false };
}

/**
 * The Analytics page, per `?mode`. One page, three hubs: the page header and
 * the agent's hand-off link name the destination from here so they cannot drift.
 */
export const HUB_TITLES = {
  efficacy: 'Efficacy Intelligence Hub',
  safety: 'Safety Intelligence Hub',
  all: 'Efficacy vs Safety Index Hub',
} as const;

export type HubMode = keyof typeof HUB_TITLES;

export function dashboardRoute(slug: string, section?: string, query?: Record<string, string>): string {
  const base = `/dashboard/${slug}`;
  const path = section ? `${base}/${section}` : base;
  const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
  return `${path}${qs}`;
}

/** Where a heme dashboard path goes: heme cancers open agent-first, so every section but the agent lands there. */
export function hemeAgentRedirect(pathname: string): string | null {
  const [, root, slug, section] = pathname.split('/');
  if (root !== 'dashboard' || !slug || !isHemeSlug(slug) || section === 'agent') return null;
  return dashboardRoute(slug, 'agent');
}
