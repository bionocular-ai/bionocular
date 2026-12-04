import { describe, expect, it } from 'vitest';
import type { KmCurveRow } from '@/lib/api';
import { isSubgroupArm, kmCurveIds, panelsNamedIn, toKmPanels } from './km-panels';

const curve = (
  id: string,
  arm_name: string,
  endpoint: string,
  { nct_id = 'NCT01844505' as string | null, comparison_label = 'Fig 1A', publication_id = 'N Engl J Med 2019;381:1535-46.' } = {},
): KmCurveRow => ({
  id,
  publication_id,
  nct_id,
  cancer_type: 'Cutaneous Melanoma',
  comparison_label,
  arm_name,
  endpoint,
  twin_coords: [],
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

const read = (ids: string[]) => ({ ok: true, table: 'km_curves', rows: ids.map((id) => ({ id })) });

describe('kmCurveIds', () => {
  it('unions the ids of every curve read in the turn, first seen first', () => {
    expect(kmCurveIds([read(['k1', 'k2']), read(['k2', 'k3'])])).toEqual(['k1', 'k2', 'k3']);
  });

  it('ignores failed curve reads and other tables', () => {
    expect(
      kmCurveIds([
        { ok: false, reason: 'unfiltered_sweep', table: 'km_curves' },
        { ok: true, table: 'trial_outcomes', rows: [{ id: 'x' }] },
        undefined,
      ]),
    ).toEqual([]);
  });
});

describe('isSubgroupArm', () => {
  it('reads a comma qualifier as a subgroup', () => {
    expect(isSubgroupArm('Dabrafenib, BRAF V600E mutation')).toBe(true);
  });

  it('reads a combination as a treatment, not a subgroup', () => {
    expect(isSubgroupArm('Nivolumab + ipilimumab')).toBe(false);
    expect(isSubgroupArm('Relatlimab-nivolumab')).toBe(false);
  });
});

describe('toKmPanels', () => {
  it('puts spellings of one endpoint in one figure panel', () => {
    const panels = toKmPanels([curve('a', 'Nivolumab', 'OVERALL SURVIVAL'), curve('b', 'Ipilimumab', 'OS')]);
    expect(panels).toHaveLength(1);
    expect(panels[0].endpoint).toBe('OS');
    expect(panels[0].curves.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('keeps two figures of the same endpoint apart', () => {
    const panels = toKmPanels([
      curve('a', 'Nivolumab', 'OS', { comparison_label: 'Fig 1A' }),
      curve('b', 'Nivolumab', 'OS', { comparison_label: 'Fig 2A' }),
    ]);
    expect(panels).toHaveLength(2);
  });

  it('puts the longest follow-up of a trial and endpoint first', () => {
    const until = (row: KmCurveRow, t: number): KmCurveRow => ({ ...row, twin_coords: [{ time: 0, surv: 100 }, { time: t, surv: 50 }] });
    const panels = toKmPanels([
      until(curve('a', 'Nivolumab', 'OS', { publication_id: 'NEJM 2017', comparison_label: 'Fig 1B' }), 36),
      until(curve('b', 'Nivolumab', 'OS', { publication_id: 'JCO 2022', comparison_label: 'Fig 2B' }), 87),
    ]);
    expect(panels.map((p) => p.curves[0].id)).toEqual(['b', 'a']);
  });

  it('leaves out subgroup curves when the trial has an overall-population curve', () => {
    const panels = toKmPanels([
      curve('a', 'Dabrafenib + trametinib', 'OS'),
      curve('b', 'Dabrafenib + trametinib, elevated LDH', 'OS', { comparison_label: 'Fig 3A' }),
    ]);
    expect(panels.flatMap((p) => p.curves.map((c) => c.id))).toEqual(['a']);
  });

  it('keeps the subgroup curves of a trial that has no other curve', () => {
    const panels = toKmPanels([
      curve('a', 'Dabrafenib + trametinib, elevated LDH', 'OS', { nct_id: 'NCT01072175' }),
      curve('b', 'Dabrafenib + trametinib, normal LDH', 'OS', { nct_id: 'NCT01072175' }),
    ]);
    expect(panels).toHaveLength(1);
    expect(panels[0].curves.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('keeps a curve with no NCT id, last, labelled as such', () => {
    const panels = toKmPanels([
      curve('a', 'Nivolumab + relatlimab', 'PFS', { nct_id: null, publication_id: 'P2' }),
      curve('b', 'Nivolumab', 'OS'),
    ]);
    expect(panels.map((p) => p.nctId)).toEqual(['NCT01844505', null]);
    expect(panels[1].label.startsWith('No NCT · ')).toBe(true);
  });
});

describe('panelsNamedIn', () => {
  const panels = toKmPanels([
    curve('a', 'Nivolumab + ipilimumab', 'OS'),
    curve('b', 'Relatlimab + nivolumab', 'PFS', { nct_id: 'NCT03470922', publication_id: 'P2' }),
    curve('c', 'Binimetinib', 'PFS', { nct_id: 'NCT01763164', publication_id: 'P3' }),
  ]);

  it('keeps the trials the answer names, in the order it names them', () => {
    const named = panelsNamedIn(panels, 'RELATIVITY-047 (NCT03470922) improved PFS; CheckMate 067 (NCT01844505) ...');
    expect(named.map((p) => p.nctId)).toEqual(['NCT03470922', 'NCT01844505']);
  });

  it('keeps every panel when the answer names none of their trials', () => {
    expect(panelsNamedIn(panels, 'Here are the curves.')).toEqual(panels);
  });

  it('draws nothing when the answer names only trials without a curve', () => {
    expect(panelsNamedIn(panels, 'RP1 + nivolumab (NCT03767348) has no curve in the database.')).toEqual([]);
  });
});
