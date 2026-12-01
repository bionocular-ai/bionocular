'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight, Search } from 'lucide-react';
import { useSession } from '@/lib/supabase/hooks';
import { Logo } from '@/components/Logo';
import { UserMenu } from '@/components/user-menu';
import { HomeNavLink } from '@/components/nav/HomeNavLink';
import { ROUTES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import {
  FRANCHISES,
  HEME_ACCENT,
  PORTFOLIO_COOKIE,
  effectiveCollapsed,
  matchesQuery,
  parseCollapsed,
  serializeCollapsed,
  toggleCollapsed,
  type CollapsedState,
  type FilterOverrides,
  type FranchiseKey,
} from '@/lib/portfolio';

const ALL_CANCERS = FRANCHISES.flatMap((f) => f.families.flatMap((g) => g.cancers));
/** A card's place in the full list, whatever the filter shows. */
const ORDINAL = new Map(ALL_CANCERS.map((c, i) => [c.slug, i]));

const EASE = 'ease-[cubic-bezier(.2,.8,.2,1)]';

/** Remembers the open/collapsed choice where the server reads it, so the next first paint is already right. */
function saveCollapsed(state: CollapsedState) {
  document.cookie = `${PORTFOLIO_COOKIE}=${serializeCollapsed(state)}; path=/; max-age=31536000; samesite=lax`;
}

export interface DiseasePortfoliosProps {
  initialCollapsed: CollapsedState;
}

export default function DiseasePortfolios({ initialCollapsed }: DiseasePortfoliosProps) {
  const { data: session } = useSession();
  const [query, setQuery] = React.useState('');
  // Back/Forward remounts from the router's cache with the first server render's prop, so the
  // client reads the cookie itself; on first hydration both hold the same value.
  const [saved, setSaved] = React.useState(() =>
    typeof document === 'undefined'
      ? initialCollapsed
      : parseCollapsed(document.cookie.split('; ').find((c) => c.startsWith(`${PORTFOLIO_COOKIE}=`))?.slice(PORTFOLIO_COOKIE.length + 1)),
  );
  const [overrides, setOverrides] = React.useState<FilterOverrides>({});

  const q = query.trim();
  const filtering = q !== '';
  const collapsed = effectiveCollapsed(saved, overrides, filtering);
  const matchCount = ALL_CANCERS.filter((c) => matchesQuery(c.name, q)).length;

  const toggle = (key: FranchiseKey) => {
    const next = toggleCollapsed(saved, overrides, filtering, key);
    setOverrides(next.overrides);
    if (next.saved !== saved) {
      setSaved(next.saved);
      saveCollapsed(next.saved);
    }
  };

  return (
    <>
      <style>{`
        @keyframes cardIn {
          from { opacity: 0; transform: translateY(10px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .cancer-card { animation: cardIn 0.35s ease both; }
        @media (prefers-reduced-motion: reduce) { .cancer-card { animation: none; } }
      `}</style>

      <div
        className="flex flex-col h-screen w-full overflow-hidden relative font-(family-name:--font-display) selection:bg-[var(--brand-accent-light)] selection:text-[var(--brand-primary)]"
        style={{ backgroundColor: '#F4F8F6' }}
      >
        <header className="bg-white border-b border-slate-200 shrink-0 z-50 sticky top-0 shadow-sm">
          <div className="w-full px-4 sm:px-8">
            <div className="flex items-center justify-between h-14 gap-4">
              <Link href={ROUTES.DASHBOARD} className="brand flex-shrink-0">
                <Logo className="text-[22px]" />
              </Link>
              <div className="flex items-center gap-2">
                <HomeNavLink />
                {session?.user && (
                  <UserMenu
                    email={session.user.email || null}
                    name={session.user.user_metadata?.full_name || null}
                    image={undefined}
                  />
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 flex flex-col items-center pt-8 sm:pt-10 lg:pt-12 pb-16 sm:pb-20 px-4 sm:px-12 lg:px-16 xl:px-20 2xl:px-24 overflow-y-auto z-10 custom-scrollbar relative">
          <div className="@container w-full max-w-7xl 2xl:max-w-[1600px]">

            {/* Hero row: title left, search right */}
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-5 mb-4">
              <div>
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-balance text-(--brand-text-muted) mb-2">
                  {/* Each count stays on one line with its noun when the eyebrow wraps on a phone. */}
                  Oncology Intelligence · <span className="whitespace-nowrap">{ALL_CANCERS.length} Indications</span> · <span className="whitespace-nowrap">{FRANCHISES.length} Franchises</span>
                </p>
                {/* The same title type as PageHeader on every other page. */}
                <h1
                  className="font-semibold leading-[1.1] tracking-[-0.01em] text-(--brand-text)"
                  style={{ fontSize: 'clamp(24px, 3.4vw, 34px)' }}
                >
                  Disease Portfolios{' '}
                  <span style={{ color: 'var(--brand-primary)' }}>
                    <span className="brand-text"><span className="brand-bio">bio</span>nocular</span>
                  </span>
                </h1>
                <p className="mt-2 text-sm text-[var(--brand-text-muted)] max-w-md">
                  Human-verified oncology signals and clinical trial intelligence.
                </p>
              </div>

              <div className="relative group w-full sm:w-64 shrink-0">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search className="h-3.5 w-3.5 text-[var(--brand-text-muted)] group-focus-within:text-[var(--brand-primary)] transition-colors" />
                </div>
                <input
                  type="text"
                  aria-label="Filter indications"
                  placeholder="Filter indications…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOverrides({});
                  }}
                  className="block w-full pl-9 pr-3 py-2.5 bg-white border border-[var(--brand-border)] rounded-lg text-[var(--brand-text)] placeholder-[var(--brand-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent-light)] focus:border-[var(--brand-primary)] shadow-sm transition-all text-sm"
                />
              </div>
            </div>

            {/* Hairline divider */}
            <div className="h-px bg-[var(--brand-border)] mb-1.5" />
            <p role="status" aria-live="polite" className="min-h-[18px] mb-2 text-xs text-(--brand-text-muted)">
              {filtering && (matchCount
                ? `${matchCount} of ${ALL_CANCERS.length} match “${q}”`
                : `No indications match “${q}”`)}
            </p>

            <div>
              {FRANCHISES.map((fr) => {
                const families = fr.families
                  .map((g) => ({ ...g, cancers: g.cancers.filter((c) => matchesQuery(c.name, q)) }))
                  .filter((g) => g.cancers.length > 0);
                if (families.length === 0) return null;
                const open = !collapsed[fr.key];
                const panelId = `portfolio-${fr.key}`;
                const subline = 'col-start-1 row-start-1 sm:truncate transition-opacity duration-200 ease-out motion-reduce:transition-none';

                return (
                  <section key={fr.key} className="border-t border-(--brand-border) first:border-t-0">
                    <h2>
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => toggle(fr.key)}
                        className="group/fr flex w-full cursor-pointer items-center gap-3 rounded-lg px-1.5 pt-4 pb-3.5 text-left hover:bg-(--brand-text)/[0.035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand-primary)"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            'grid size-[22px] flex-none place-items-center text-(--brand-text-muted) transition-transform duration-[260ms] group-active/fr:scale-90 motion-reduce:transition-none',
                            EASE,
                            open && 'rotate-90',
                          )}
                        >
                          <ChevronRight className="size-3.5" strokeWidth={2.2} />
                        </span>
                        <span className="grid min-w-0 flex-1 gap-[3px]">
                          <span className="flex items-baseline gap-2.5">
                            <span className="text-base sm:text-lg font-semibold tracking-[-0.012em] text-(--brand-text)">{fr.name}</span>
                            <span className="font-mono text-[11px] text-(--brand-text-muted)">
                              {fr.families.reduce((n, g) => n + g.cancers.length, 0)}
                            </span>
                            {fr.isNew && (
                              <span className="self-center rounded-full bg-(--brand-accent-light) px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-(--brand-primary)">
                                New
                              </span>
                            )}
                          </span>
                          {/* Both lines share one grid cell, so the header keeps its height as they cross-fade. */}
                          <span className="grid min-w-0 text-[12.5px] font-normal text-(--brand-text-muted)">
                            <span className={cn(subline, !open && 'opacity-0')}>
                              {fr.scope.split('**').map((part, i) => (
                                <React.Fragment key={i}>
                                  {i % 2 ? <b className="font-semibold" style={{ color: HEME_ACCENT }}>{part}</b> : part}
                                </React.Fragment>
                              ))}
                            </span>
                            <span aria-hidden className={cn(subline, open && 'opacity-0')}>
                              {fr.families.map((g) => g.name).join(' · ')}
                            </span>
                          </span>
                        </span>
                      </button>
                    </h2>

                    <div
                      id={panelId}
                      inert={!open}
                      className={cn(
                        'grid [transition:grid-template-rows_280ms_cubic-bezier(.2,.8,.2,1),opacity_200ms_ease-out] motion-reduce:transition-none',
                        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0',
                      )}
                    >
                      {/* Bleeds sideways so card focus rings and hover shadows are not clipped. */}
                      <div className="min-h-0 overflow-hidden -mx-2.5 px-2.5">
                        <div className="pb-[18px]">
                          {families.map((g) => (
                            <div
                              key={g.name}
                              className="grid grid-cols-1 gap-1.5 border-t border-[#e3ede9] py-3 first:border-t-0 first:pt-1 @min-[720px]:grid-cols-[168px_minmax(0,1fr)] @min-[720px]:gap-3.5 @min-[1000px]:grid-cols-1 @min-[1000px]:gap-2"
                            >
                              <h3 className="font-mono text-[10.5px] font-normal uppercase leading-normal tracking-[0.12em] text-(--brand-text-muted) @min-[720px]:pt-3 @min-[1000px]:pt-0">
                                {g.name}
                              </h3>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 sm:gap-3 @min-[1000px]:grid-cols-6 @min-[1000px]:gap-2.5">
                                {g.cancers.map((c) => {
                                  const i = ORDINAL.get(c.slug) ?? 0;
                                  return (
                                    <Link
                                      key={c.slug}
                                      href={c.href}
                                      style={{ animationDelay: `${Math.min(i * 11, 300)}ms` }}
                                      className="cancer-card group relative flex min-h-0 flex-row items-center overflow-hidden rounded-[7px] border border-[#dce9e4] bg-white px-3 py-[11px] transition-[translate,scale,box-shadow] duration-200 ease-out hover:-translate-y-px hover:shadow-[0_10px_24px_-14px_rgba(27,79,101,.4)] active:scale-[0.98] active:duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand-primary) motion-reduce:transition-none sm:min-h-[92px] sm:flex-col sm:items-stretch sm:px-3.5 sm:py-[13px]"
                                    >
                                      {/* Large faint ordinal, decorative. */}
                                      <span
                                        aria-hidden
                                        className="pointer-events-none absolute right-2 bottom-0 hidden select-none text-[44px] font-black leading-none tabular-nums opacity-[0.07] sm:block"
                                        style={{ color: c.accent }}
                                      >
                                        {String(i + 1).padStart(2, '0')}
                                      </span>
                                      <span className="relative flex-1 text-[14.5px] font-semibold leading-[1.3] tracking-[-0.01em] text-(--brand-text) hyphens-auto [overflow-wrap:break-word] @min-[1000px]:text-sm">
                                        {c.name}
                                      </span>
                                      {/* Shown on hover or keyboard focus, and always where there is no hover. */}
                                      <span
                                        aria-hidden
                                        className="relative mt-2 hidden items-center gap-0.5 text-xs font-semibold opacity-0 -translate-x-1.5 transition-[opacity,translate] duration-200 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 motion-reduce:transition-none sm:flex [@media(hover:none)]:opacity-100 [@media(hover:none)]:translate-x-0"
                                        style={{ color: c.accent }}
                                      >
                                        {c.action}
                                        <ArrowRight className="h-3 w-3" />
                                      </span>
                                      <ChevronRight aria-hidden className="ml-auto size-4 shrink-0 text-[#9DB5AD] sm:hidden" />
                                    </Link>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
