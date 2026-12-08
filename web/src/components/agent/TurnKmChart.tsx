'use client';

import { useState } from 'react';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown } from 'lucide-react';
import KaplanMeierChart, { armColors, SERIES_DASH, Swatch, type KmSeries } from '@/components/charts/KaplanMeierChart';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { kmCurvesApi } from '@/lib/api';
import { kmCurveIds, panelsNamedIn, toKmPanels, type KmPanel } from '@/lib/agent/km-panels';
import { cn } from '@/lib/utils';

/**
 * The KM curves a turn read, drawn under its answer: up to four figures at
 * once, each arm switchable, the way the KM page picks them.
 *
 * The model saw the curve rows without their points; the points are fetched
 * here by id, so a reopened chat redraws from the ids it saved.
 */

const TRIGGER_CLASSES = cn(
  'inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 text-[12px]',
  'border-(--brand-border) bg-(--brand-surface) text-(--brand-text-muted) transition-colors',
  'hover:border-(--brand-primary) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--brand-primary)'
);

const OPTION_CLASSES = cn(
  'group flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2',
  'text-[13px] text-(--brand-text) outline-none select-none',
  'focus:bg-(--brand-bg) data-[state=checked]:bg-(--brand-accent-light)/70 data-[state=checked]:font-semibold'
);

/** At most this many figures share the plot, as on the KM page. */
const MAX_FIGURES = SERIES_DASH.length;

/** The picked figures, in the order they were picked, each its own series without its unchecked arms. */
export function pickedSeries(panels: KmPanel[], picked: string[], hidden: Set<string>): KmSeries[] {
  return picked.flatMap((key) => {
    const panel = panels.find((p) => p.key === key);
    return panel ? [{ endpoint: panel.endpoint, curves: panel.curves.filter((c) => !hidden.has(c.id)) }] : [];
  });
}

export function TurnKmChartView({ panels, initialPicked }: { panels: KmPanel[]; initialPicked?: string[] }) {
  const [picked, setPicked] = useState<string[]>(() => initialPicked ?? (panels[0] ? [panels[0].key] : []));
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  if (panels.length === 0) return null;

  const figures = picked.flatMap((key) => panels.filter((p) => p.key === key));
  const series = pickedSeries(panels, picked, hidden);
  // Unchecked arms keep their colour, so a line comes back the colour it left.
  const colors = armColors(figures.map((f) => f.curves));
  const trials = new Set(figures.map((f) => f.nctId));

  const toggleFigure = (key: string) =>
    setPicked((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : prev.length < MAX_FIGURES ? [...prev, key] : prev));
  const toggleArm = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <section aria-label="Survival curves" className="mt-3 mb-1.5">
      <div className="flex flex-wrap items-center gap-2 pb-2.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={TRIGGER_CLASSES}>
              <span className="shrink-0">Survival curves:</span>
              <span className="truncate font-semibold text-(--brand-text)">
                {figures.length === 1 ? figures[0].label : `${figures.length} figures`}
              </span>
              <span className="shrink-0 tabular-nums">
                ({figures.length} of {panels.length} figures)
              </span>
              <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="max-h-[22rem] min-w-[18rem] overflow-y-auto rounded-xl border-(--brand-border) p-1.5"
          >
            <DropdownMenuLabel className="text-xs font-normal text-(--brand-text-muted)">
              Up to {MAX_FIGURES} figures
            </DropdownMenuLabel>
            {panels.map((option) => {
              const on = picked.includes(option.key);
              return (
                <DropdownMenuPrimitive.CheckboxItem
                  key={option.key}
                  checked={on}
                  disabled={!on && picked.length >= MAX_FIGURES}
                  onCheckedChange={() => toggleFigure(option.key)}
                  onSelect={(e) => e.preventDefault()}
                  className={OPTION_CLASSES}
                >
                  <Check
                    aria-hidden
                    className="hidden h-4 w-4 shrink-0 text-emerald-600 group-data-[state=checked]:block"
                  />
                  <span
                    aria-hidden
                    className="m-px h-3.5 w-3.5 shrink-0 rounded-[4px] border-[1.5px] border-(--brand-text-muted)/60 group-data-[state=checked]:hidden"
                  />
                  <span className="flex-1">{option.label}</span>
                </DropdownMenuPrimitive.CheckboxItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <KaplanMeierChart series={series} colors={colors} />
      {/* The key, and the arm picker: one group per figure, in its line style. */}
      <div className="mt-1 flex flex-col gap-2.5">
        {figures.map((figure, i) => (
          <fieldset key={figure.key} className="min-w-0">
            {figures.length > 1 && (
              <legend className="mb-1 flex items-center gap-2 text-[11.5px] text-(--brand-text-muted)">
                <Swatch color="currentColor" dash={SERIES_DASH[i]} />
                {figure.label}
              </legend>
            )}
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-(--brand-text)">
              {figure.curves.map((curve) => (
                <label key={curve.id} className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!hidden.has(curve.id)}
                    onChange={() => toggleArm(curve.id)}
                    className="h-3.5 w-3.5 accent-(--brand-primary)"
                  />
                  <Swatch color={colors.get(curve.id)!} dash={SERIES_DASH[i]} />
                  <span className={cn(hidden.has(curve.id) && 'text-(--brand-text-muted)')}>{curve.arm_name}</span>
                  {curve.num_patients != null && (
                    <span className="tabular-nums text-(--brand-text-muted)">N={curve.num_patients}</span>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="mt-1.5 font-mono text-[10px] tracking-[0.04em] text-(--brand-text-muted)">
        Reconstructed from published figures.
        {trials.size > 1 && ' Curves from different trials are not a randomised comparison.'}
      </p>
    </section>
  );
}

export function TurnKmChart({ outputs, answer }: { outputs: unknown[]; answer: string }) {
  const ids = kmCurveIds(outputs);
  const { data } = useQuery({
    queryKey: ['km-curves-by-id', ids],
    queryFn: () => kmCurvesApi.getByIds(ids),
    enabled: ids.length > 0,
  });
  if (ids.length === 0 || !data) return null;
  return <TurnKmChartView panels={panelsNamedIn(toKmPanels(data), answer)} />;
}
