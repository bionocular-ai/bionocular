import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { KmCurveRow } from '@/lib/api';
import { toKmPanels } from '@/lib/agent/km-panels';
import { pickedSeries, TurnKmChartView } from './TurnKmChart';

const curve = (id: string, arm_name: string, nct_id: string, publication_id: string, num_patients: number | null = null): KmCurveRow => ({
  id,
  publication_id,
  nct_id,
  cancer_type: 'Cutaneous Melanoma',
  comparison_label: 'Fig 1A',
  arm_name,
  endpoint: 'OS',
  twin_coords: [{ time: 0, surv: 100 }, { time: 60, surv: 52 }],
  published_median: null,
  rate_timepoint: null,
  published_rate: null,
  median_follow_up: null,
  reference: null,
  num_patients,
});

describe('TurnKmChartView', () => {
  it('opens on the first figure, says how many there are, and labels the curves as reconstructed', () => {
    const panels = toKmPanels([
      curve('a', 'Nivolumab + ipilimumab', 'NCT01844505', 'P1'),
      curve('b', 'Relatlimab + nivolumab', 'NCT03470922', 'P2'),
    ]);
    const html = renderToStaticMarkup(<TurnKmChartView panels={panels} />);
    expect(html).toContain(panels[0].label);
    expect(html).toContain('1 of 2 figures');
    expect(html).toContain('Reconstructed from published figures');
  });

  it('keys every line to its arm', () => {
    const panels = toKmPanels([
      curve('a', 'Nivolumab + ipilimumab', 'NCT01844505', 'P1'),
      curve('b', 'Ipilimumab', 'NCT01844505', 'P1'),
    ]);
    const html = renderToStaticMarkup(<TurnKmChartView panels={panels} />);
    expect(html).toContain('Nivolumab + ipilimumab');
    expect(html).toContain('Ipilimumab');
  });

  it('draws nothing without a panel', () => {
    expect(renderToStaticMarkup(<TurnKmChartView panels={[]} />)).toBe('');
  });

  it('opens with the first figure and every one of its arms checked', () => {
    const panels = toKmPanels([
      curve('a', 'Nivolumab + ipilimumab', 'NCT01844505', 'P1', 314),
      curve('b', 'Ipilimumab', 'NCT01844505', 'P1'),
      curve('c', 'Relatlimab + nivolumab', 'NCT03470922', 'P2'),
    ]);
    const html = renderToStaticMarkup(<TurnKmChartView panels={panels} />);
    expect(html.match(/<input type="checkbox"[^>]*checked=""/g)).toHaveLength(2);
    expect(html).toContain('N=314');
    expect(html).not.toContain('Relatlimab + nivolumab');
  });

  it('opens a trial\'s populations side by side, keying arms without the subgroup', () => {
    const lag3 = (row: KmCurveRow, label: string): KmCurveRow => ({ ...row, comparison_label: label });
    const panels = toKmPanels([
      lag3(curve('a', 'Relatlimab + nivolumab', 'NCT03470922', 'P2'), 'Fig 1'),
      lag3(curve('b', 'Relatlimab + nivolumab, LAG-3 expression <1%', 'NCT03470922', 'P2'), 'Fig 3B'),
    ]);
    const html = renderToStaticMarkup(<TurnKmChartView panels={panels} />);
    expect(html).toContain('2 of 2 figures');
    expect(html).toContain('>Overall · OS</figcaption>');
    expect(html).toContain('>LAG-3 expression &lt;1% · OS</figcaption>');
    expect(html).not.toMatch(/<span[^>]*>Relatlimab \+ nivolumab, LAG-3/);
  });

  it('says when the curves come from different trials', () => {
    const panels = toKmPanels([
      curve('a', 'Nivolumab + ipilimumab', 'NCT01844505', 'P1'),
      curve('c', 'Relatlimab + nivolumab', 'NCT03470922', 'P2'),
    ]);
    const html = renderToStaticMarkup(<TurnKmChartView panels={panels} initialPicked={panels.map((p) => p.key)} />);
    expect(html).toContain('not a randomised comparison');
  });
});

describe('pickedSeries', () => {
  const panels = toKmPanels([
    curve('a', 'Nivolumab + ipilimumab', 'NCT01844505', 'P1'),
    curve('b', 'Ipilimumab', 'NCT01844505', 'P1'),
    curve('c', 'Relatlimab + nivolumab', 'NCT03470922', 'P2'),
  ]);

  it('overlays a second figure as its own series', () => {
    const series = pickedSeries(panels, [panels[0].key, panels[1].key], new Set());
    expect(series.map((s) => s.curves.map((c) => c.id))).toEqual([['a', 'b'], ['c']]);
  });

  it('leaves out an unchecked arm and keeps the figure', () => {
    const series = pickedSeries(panels, [panels[0].key], new Set(['b']));
    expect(series.map((s) => s.curves.map((c) => c.id))).toEqual([['a']]);
  });

  it('follows the order the figures were picked in', () => {
    const series = pickedSeries(panels, [panels[1].key, panels[0].key], new Set());
    expect(series[0].curves[0].id).toBe('c');
  });
});
