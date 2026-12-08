import { describe, expect, it } from 'vitest';
import type { KmCurveRow } from '@/lib/api';
import { describeKmSelection } from './km-agent';

const curve = (over: Partial<KmCurveRow> = {}): KmCurveRow => ({
  id: 'c1',
  publication_id: 'N Engl J Med 2022;386:24-34.',
  nct_id: 'NCT03470922',
  cancer_type: 'Cutaneous Melanoma',
  comparison_label: 'Fig 1',
  arm_name: 'Relatlimab + nivolumab',
  endpoint: 'PFS',
  twin_coords: [
    { time: 0, surv: 100 },
    { time: 10, surv: 60 },
  ],
  published_median: 10.1,
  rate_timepoint: 12,
  published_rate: 47.7,
  median_follow_up: 13.2,
  reference: null,
  num_patients: 355,
  hr: 0.75,
  hr_ci: '0.62-0.92',
  ...over,
});

describe('describeKmSelection', () => {
  it("lists each arm with its publication's numbers only", () => {
    expect(describeKmSelection('Progression-free survival', [curve()])).toBe(
      'About this KM curve (Progression-free survival; published values, curve reconstructed from the published figure):\n' +
        '- Relatlimab + nivolumab (NCT03470922, Fig 1, N Engl J Med 2022;386:24-34.): ' +
        'N=355; median 10.1m; 12m rate 47.7%; HR 0.75 (95% CI 0.62-0.92); median follow-up 13.2m.',
    );
  });

  it('says when the median is not published and drops missing facts', () => {
    const bare = curve({
      arm_name: 'Nivolumab',
      nct_id: null,
      comparison_label: null,
      published_median: null,
      rate_timepoint: null,
      median_follow_up: null,
      num_patients: null,
      hr: null,
      hr_ci: null,
    });
    const text = describeKmSelection('Overall survival', [curve(), bare]);
    expect(text.split('\n')[0]).toBe('About these KM curves (Overall survival; published values, curves reconstructed from the published figures):');
    expect(text.split('\n')[2]).toBe('- Nivolumab (N Engl J Med 2022;386:24-34.): median not published.');
  });

  it('gives an HR without a CI as is', () => {
    expect(describeKmSelection('Overall survival', [curve({ hr_ci: null })])).toContain('; HR 0.75; ');
  });
});
