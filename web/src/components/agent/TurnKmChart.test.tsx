import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { KmCurveRow } from '@/lib/api';
import { toKmPanels } from '@/lib/agent/km-panels';
import { TurnKmChartView } from './TurnKmChart';

const curve = (id: string, arm_name: string, nct_id: string, publication_id: string): KmCurveRow => ({
  id,
  publication_id,
  nct_id,
  cancer_type: 'Cutaneous Melanoma',
  comparison_label: 'Fig 1A',
  arm_name,
  endpoint: 'OS',
  twin_coords: [{ time: 0, surv: 100 }, { time: 60, surv: 52 }],
  published_median: null,
  twin_median: null,
  rate_timepoint: null,
  published_rate: null,
  twin_rate: null,
  median_follow_up: null,
  match_pct: null,
  n_points: null,
  reference: null,
});

describe('TurnKmChartView', () => {
  it('opens on the first figure, says how many there are, and labels the curves as reconstructed', () => {
    const panels = toKmPanels([
      curve('a', 'Nivolumab + ipilimumab', 'NCT01844505', 'P1'),
      curve('b', 'Relatlimab + nivolumab', 'NCT03470922', 'P2'),
    ]);
    const html = renderToStaticMarkup(<TurnKmChartView panels={panels} />);
    expect(html).toContain(panels[0].label);
    expect(html).toContain('1 of 2');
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
});
