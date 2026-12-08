import type { KmCurveRow } from '@/lib/api';

/**
 * The curves on the KM page as context for the agent: what the user is looking
 * at, as each publication reports it. The arm N and HR are joined from
 * trial_outcomes (withPublicationParams); no value read off the reconstructed
 * curve is sent.
 */
export function describeKmSelection(endpointLabel: string, curves: KmCurveRow[]): string {
  const lines = curves.map((c) => {
    const source = [c.nct_id, c.comparison_label, c.publication_id].filter(Boolean).join(', ');
    const facts = [
      c.num_patients != null ? `N=${c.num_patients}` : null,
      c.published_median != null ? `median ${c.published_median}m` : 'median not published',
      c.rate_timepoint != null && c.published_rate != null ? `${c.rate_timepoint}m rate ${c.published_rate}%` : null,
      c.hr != null ? `HR ${c.hr}${c.hr_ci ? ` (95% CI ${c.hr_ci})` : ''}` : null,
      c.median_follow_up != null ? `median follow-up ${c.median_follow_up}m` : null,
    ].filter(Boolean);
    return `- ${c.arm_name} (${source}): ${facts.join('; ')}.`;
  });
  const these =
    curves.length === 1
      ? 'this KM curve (ENDPOINT; published values, curve reconstructed from the published figure)'
      : 'these KM curves (ENDPOINT; published values, curves reconstructed from the published figures)';
  return [`About ${these.replace('ENDPOINT', endpointLabel)}:`, ...lines].join('\n');
}
