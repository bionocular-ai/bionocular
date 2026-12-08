import { describe, expect, it } from 'vitest';
import type { KmCurveRow } from '@/lib/api';
import { withPublicationParams, type KmOutcomeRow } from './km-publication';

const PUB = 'N Engl J Med 2022;386:24-34.';

const curve = (arm_name: string, endpoint = 'PFS', publication_id = PUB): KmCurveRow => ({
  id: `Batch-I_31_Overall_${arm_name}`,
  publication_id,
  nct_id: 'NCT03470922',
  cancer_type: 'Cutaneous Melanoma',
  comparison_label: 'Fig 1',
  arm_name,
  endpoint,
  twin_coords: [],
  published_median: null,
  rate_timepoint: null,
  published_rate: null,
  median_follow_up: null,
  reference: publication_id,
});

const outcome = (arm_name: string, fields: Partial<KmOutcomeRow> = {}): KmOutcomeRow => ({
  publication_id: PUB,
  arm_name,
  num_patients: null,
  hr_os: null,
  ci_hr_os: null,
  hr_pfs: null,
  ci_hr_pfs: null,
  hr_rfs: null,
  ci_hr_rfs: null,
  hr_efs: null,
  ci_hr_efs: null,
  ...fields,
});

const joinOne = (c: KmCurveRow, outcomes: KmOutcomeRow[]) => withPublicationParams([c], outcomes)[0];

describe('withPublicationParams', () => {
  it('matches equal token sets regardless of order and "plus"', () => {
    const row = joinOne(curve('Atezolizumab + cobimetinib + vemurafenib'), [
      outcome('Placebo + Vemurafenib + Cobimetinib', { num_patients: 258 }),
      outcome('Atezolizumab plus Vemurafenib + Cobimetinib', { num_patients: 256 }),
    ]);
    expect(row.num_patients).toBe(256);
  });

  it('falls back to a unique subset', () => {
    expect(joinOne(curve('Neoadjuvant nivolumab'), [outcome('Nivolumab', { num_patients: 23 })]).num_patients).toBe(23);
  });

  it('prefers the equal set over a subset', () => {
    const row = joinOne(curve('Nivolumab + ipilimumab'), [
      outcome('Nivolumab', { num_patients: 316 }),
      outcome('nivolumab plus ipilimumab', { num_patients: 314 }),
    ]);
    expect(row.num_patients).toBe(314);
  });

  it('treats an ambiguous subset as no match', () => {
    const row = joinOne(curve('Neoadjuvant nivolumab + relatlimab'), [
      outcome('Nivolumab', { num_patients: 10 }),
      outcome('Relatlimab', { num_patients: 11 }),
    ]);
    expect(row).toMatchObject({ num_patients: null, hr: null, hr_ci: null });
  });

  it('gives a subgroup curve no whole-arm numbers', () => {
    const row = joinOne(curve('Pembrolizumab, PD-L1 negative'), [outcome('Pembrolizumab', { num_patients: 50, hr_pfs: 0.5 })]);
    expect(row).toMatchObject({ num_patients: null, hr: null, hr_ci: null });
  });

  it("picks the curve endpoint's HR", () => {
    const oc = [outcome('Relatlimab-Nivolumab', { num_patients: 355, hr_pfs: 0.75, ci_hr_pfs: '0.62-0.92', hr_os: 0.8, ci_hr_os: '0.64-1.01' })];
    expect(joinOne(curve('Relatlimab + nivolumab', 'PROGRESSION-FREE SURVIVAL'), oc)).toMatchObject({ num_patients: 355, hr: 0.75, hr_ci: '0.62-0.92' });
    expect(joinOne(curve('Relatlimab + nivolumab', 'OS'), oc)).toMatchObject({ hr: 0.8, hr_ci: '0.64-1.01' });
  });

  it('never matches another publication', () => {
    expect(joinOne(curve('Nivolumab', 'OS', 'Lancet 2020'), [outcome('Nivolumab', { num_patients: 9 })]).num_patients).toBeNull();
  });

  it('keeps N but has no HR for an endpoint without an HR column', () => {
    expect(joinOne(curve('Nivolumab', 'DOR'), [outcome('Nivolumab', { num_patients: 9, hr_os: 0.5 })])).toMatchObject({ num_patients: 9, hr: null, hr_ci: null });
  });

  it('expands D + T shorthand', () => {
    expect(joinOne(curve('Dabrafenib + trametinib'), [outcome('D + T 150/2'), outcome('Dabrafenib plus Trametinib', { num_patients: 211 })]).num_patients).toBe(211);
  });
});
