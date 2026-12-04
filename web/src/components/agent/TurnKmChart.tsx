'use client';

import { useState } from 'react';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown } from 'lucide-react';
import KaplanMeierChart, { armColors, Swatch } from '@/components/charts/KaplanMeierChart';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { kmCurvesApi } from '@/lib/api';
import { kmCurveIds, panelsNamedIn, toKmPanels, type KmPanel } from '@/lib/agent/km-panels';
import { cn } from '@/lib/utils';

/**
 * The KM curves a turn read, drawn under its answer, one figure at a time.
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

export function TurnKmChartView({ panels }: { panels: KmPanel[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  if (panels.length === 0) return null;

  const index = Math.max(0, panels.findIndex((panel) => panel.key === picked));
  const panel = panels[index];
  const colors = armColors([panel.curves]);

  return (
    <section aria-label="Survival curves" className="mt-3 mb-1.5">
      <div className="flex flex-wrap items-center gap-2 pb-2.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={TRIGGER_CLASSES}>
              <span className="shrink-0">Survival curve:</span>
              <span className="truncate font-semibold text-(--brand-text)">{panel.label}</span>
              <span className="shrink-0 tabular-nums">
                ({index + 1} of {panels.length})
              </span>
              <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="max-h-[22rem] min-w-[18rem] overflow-y-auto rounded-xl border-(--brand-border) p-1.5"
          >
            <DropdownMenuRadioGroup value={panel.key} onValueChange={setPicked}>
              {panels.map((option) => (
                <DropdownMenuPrimitive.RadioItem key={option.key} value={option.key} className={OPTION_CLASSES}>
                  <Check
                    aria-hidden
                    className="hidden h-4 w-4 shrink-0 text-emerald-600 group-data-[state=checked]:block"
                  />
                  <span
                    aria-hidden
                    className="m-px h-3.5 w-3.5 shrink-0 rounded-full border-[1.5px] border-(--brand-text-muted)/60 group-data-[state=checked]:hidden"
                  />
                  <span className="flex-1">{option.label}</span>
                </DropdownMenuPrimitive.RadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <KaplanMeierChart series={[{ endpoint: panel.endpoint, curves: panel.curves }]} />
      {/* Every line ends labelled with its endpoint only, so the arms are keyed here. */}
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-(--brand-text)">
        {panel.curves.map((curve) => (
          <li key={curve.id} className="inline-flex items-center gap-2">
            <Swatch color={colors.get(curve.id)!} />
            {curve.arm_name}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 font-mono text-[10px] tracking-[0.04em] text-(--brand-text-muted)">
        Reconstructed from published figures.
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
