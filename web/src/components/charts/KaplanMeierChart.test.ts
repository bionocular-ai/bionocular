import { describe, expect, it } from 'vitest';
import type { KmCurveRow } from '@/lib/api';
import { armColors, xAxisFor } from './KaplanMeierChart';

const curve = (id: string, arm_name: string, endpoint: string, comparison_label = 'Overall'): KmCurveRow => ({
  id,
  publication_id: 'N Engl J Med 2022;386:24-34.',
  nct_id: 'NCT03470922',
  cancer_type: 'Cutaneous Melanoma',
  comparison_label,
  arm_name,
  endpoint,
  twin_coords: [],
  published_median: null,
  rate_timepoint: null,
  published_rate: null,
  median_follow_up: null,
  reference: null,
});

describe('armColors', () => {
  it('gives an arm the same color under both endpoints, whatever the figure label', () => {
    const colors = armColors([
      [curve('os-rn', 'relatlimab_nivolumab', 'OS', '01'), curve('os-n', 'nivolumab', 'OS', '01')],
      [curve('pfs-n', 'nivolumab', 'PFS', '02'), curve('pfs-rn', 'relatlimab_nivolumab', 'PFS', '02')],
    ]);
    expect(colors.get('pfs-rn')).toBe(colors.get('os-rn'));
    expect(colors.get('pfs-n')).toBe(colors.get('os-n'));
    expect(colors.get('os-rn')).not.toBe(colors.get('os-n'));
  });

  it("gives a trial's arm one color across its publications", () => {
    const colors = armColors([
      [{ ...curve('os-i', 'Ipilimumab', 'OS'), publication_id: 'J Clin Oncol 40:127-137.' }],
      [{ ...curve('pfs-i', 'Ipilimumab', 'PFS'), publication_id: 'N Engl J Med 2019;381:1535-46.' }],
    ]);
    expect(colors.get('pfs-i')).toBe(colors.get('os-i'));
  });

  it('keeps same-named arms of two trials apart', () => {
    const colors = armColors([[curve('a', 'Nivolumab', 'OS'), { ...curve('b', 'Nivolumab', 'OS'), nct_id: 'NCT01721772' }]]);
    expect(colors.get('a')).not.toBe(colors.get('b'));
  });

  it('keeps same-named arms from two cohorts of one endpoint apart', () => {
    const colors = armColors([
      [curve('a', 'nivolumab', 'PFS', 'LAG-3 <1'), curve('b', 'nivolumab', 'PFS', 'LAG-3 >=1')],
    ]);
    expect(colors.get('a')).not.toBe(colors.get('b'));
  });
});

describe('xAxisFor', () => {
  const ending = (id: string, t: number): KmCurveRow => ({
    ...curve(id, 'a', 'OS'),
    twin_coords: [{ time: 0, surv: 100 }, { time: t, surv: 40 }],
  });

  it('rounds the longest curve up to the next 12 months', () => {
    expect(xAxisFor([ending('a', 86.97), ending('b', 41.9)])).toEqual({
      max: 96,
      ticks: [0, 12, 24, 36, 48, 60, 72, 84, 96],
    });
  });

  it('keeps a curve ending exactly on a year', () => {
    expect(xAxisFor([ending('a', 36)]).max).toBe(36);
  });

  it('never goes below 12 months, even with no points', () => {
    expect(xAxisFor([{ ...curve('a', 'a', 'OS'), twin_coords: [] }])).toEqual({ max: 12, ticks: [0, 12] });
  });
});
