/**
 * The publication's own numbers for a KM curve: arm N and the hazard ratio
 * with its 95% CI, joined from `trial_outcomes` on the same publication and arm.
 *
 * Only whole-arm curves are joined: a publication's N and HR describe the whole
 * arm, so a subgroup curve ("Pembrolizumab, PD-L1 negative") gets none rather
 * than the wrong ones. The two tables word arms differently ("Atezolizumab +
 * cobimetinib + vemurafenib" vs "Atezolizumab + Vemurafenib + Cobimetinib"),
 * so arms match by their set of words.
 */

import type { KmCurveRow } from '@/lib/api';
import { isSubgroupArm } from '@/lib/agent/km-panels';
import { canonicalEndpoint } from '@/lib/km-endpoints';

export interface KmOutcomeRow {
  publication_id: string;
  arm_name: string;
  num_patients: number | null;
  hr_os: number | null;
  ci_hr_os: string | null;
  hr_pfs: number | null;
  ci_hr_pfs: string | null;
  hr_rfs: number | null;
  ci_hr_rfs: string | null;
  hr_efs: number | null;
  ci_hr_efs: string | null;
}

export const KM_OUTCOME_SELECT =
  'publication_id, arm_name, num_patients, hr_os, ci_hr_os, hr_pfs, ci_hr_pfs, hr_rfs, ci_hr_rfs, hr_efs, ci_hr_efs';

const HR_COLUMNS = {
  OS: ['hr_os', 'ci_hr_os'],
  PFS: ['hr_pfs', 'ci_hr_pfs'],
  RFS: ['hr_rfs', 'ci_hr_rfs'],
  EFS: ['hr_efs', 'ci_hr_efs'],
} as const;

// Words that join or describe a regimen without naming it.
const FILLER = new Set(['plus', 'and', 'with', 'mg', 'kg', 'group', 'arm', 'alone', 'monotherapy', 'only']);
// "D + T 150/2": the dabrafenib-trametinib papers abbreviate the drugs.
const SHORTHAND: Record<string, string> = { d: 'dabrafenib', t: 'trametinib' };

const words = (arm: string) =>
  new Set(
    arm
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w && !FILLER.has(w))
      .map((w) => SHORTHAND[w] ?? w)
  );

const within = (a: Set<string>, b: Set<string>) => [...a].every((w) => b.has(w));

/** The publication's arm a curve plots: the same words, else the one arm whose words the curve's contain. */
function matchArm(curve: KmCurveRow, outcomes: KmOutcomeRow[]): KmOutcomeRow | null {
  if (isSubgroupArm(curve.arm_name)) return null;
  const arm = words(curve.arm_name);
  const candidates = outcomes.filter((o) => o.publication_id === curve.publication_id);
  const same = candidates.filter((o) => {
    const w = words(o.arm_name);
    return within(w, arm) && within(arm, w);
  });
  if (same.length === 1) return same[0];
  if (same.length > 1) return null;
  const contained = candidates.filter((o) => within(words(o.arm_name), arm));
  return contained.length === 1 ? contained[0] : null;
}

export function withPublicationParams(curves: KmCurveRow[], outcomes: KmOutcomeRow[]): KmCurveRow[] {
  return curves.map((curve) => {
    const row = matchArm(curve, outcomes);
    const columns = HR_COLUMNS[canonicalEndpoint(curve.endpoint) as keyof typeof HR_COLUMNS];
    return {
      ...curve,
      num_patients: row?.num_patients ?? null,
      hr: row && columns ? row[columns[0]] : null,
      hr_ci: row && columns ? row[columns[1]] : null,
    };
  });
}
