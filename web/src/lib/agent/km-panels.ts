/**
 * A turn's KM curves, as the figure panels the answer can draw.
 *
 * The tool sends the model curve rows without their points; the chart fetches
 * the points by id. A panel is one figure of one paper (publication + figure
 * label + endpoint): what the paper compared, so arms are never mixed across
 * figures - an overlay of different trials would read as a comparison the
 * source never made.
 */

import type { KmCurveRow } from '@/lib/api';
import { canonicalEndpoint, ENDPOINT_ORDER } from '@/lib/km-endpoints';

export interface KmPanel {
  key: string;
  nctId: string | null;
  endpoint: string;
  label: string;
  curves: KmCurveRow[];
}

/** Ids of every curve the turn read, first seen first. Failed reads and other tables are not curves. */
export function kmCurveIds(outputs: unknown[]): string[] {
  const ids = new Set<string>();
  for (const output of outputs) {
    if (typeof output !== 'object' || output === null) continue;
    const { ok, table, rows } = output as { ok?: unknown; table?: unknown; rows?: unknown };
    if (ok !== true || table !== 'km_curves' || !Array.isArray(rows)) continue;
    for (const row of rows) {
      const id = (row as { id?: unknown } | null)?.id;
      if (typeof id === 'string') ids.add(id);
    }
  }
  return [...ids];
}

/**
 * "Dabrafenib, BRAF V600E mutation": the qualifier after the comma names a
 * subgroup of the arm, not a treatment.
 * ponytail: comma heuristic; also catches cohort labels ("Group A: ..., previous
 * ICI"). Upgrade to a curated is_subgroup column if it misfires.
 */
export function isSubgroupArm(armName: string): boolean {
  return armName.includes(', ');
}

/** Months the panel's longest curve runs: the latest readout of a figure runs furthest. */
const followUp = (panel: KmPanel) => Math.max(0, ...panel.curves.flatMap((c) => c.twin_coords.map((p) => p.time)));

const endpointRank = (endpoint: string) => {
  const rank = ENDPOINT_ORDER.indexOf(endpoint);
  return rank === -1 ? ENDPOINT_ORDER.length : rank;
};

/**
 * Curves grouped by figure: trials in NCT order (no NCT last), OS before PFS,
 * and the longest follow-up of an endpoint first. A trial's subgroup curves are
 * left out when it has an overall-population curve; a trial digitised only by
 * subgroup (one figure per LDH level, say) keeps them, or it would get no chart.
 */
export function toKmPanels(rows: KmCurveRow[]): KmPanel[] {
  const withOverall = new Set(rows.filter((row) => !isSubgroupArm(row.arm_name)).map((row) => row.nct_id));
  const panels = new Map<string, KmPanel>();
  for (const row of rows) {
    if (isSubgroupArm(row.arm_name) && withOverall.has(row.nct_id)) continue;
    const endpoint = canonicalEndpoint(row.endpoint);
    const key = `${row.publication_id}||${row.comparison_label ?? ''}||${endpoint}`;
    let panel = panels.get(key);
    if (!panel) {
      const figure = [row.nct_id ?? 'No NCT', endpoint, row.comparison_label, row.reference ?? row.publication_id];
      panel = { key, nctId: row.nct_id, endpoint, label: figure.filter(Boolean).join(' · '), curves: [] };
      panels.set(key, panel);
    }
    panel.curves.push(row);
  }
  return [...panels.values()].sort(
    (a, b) =>
      (a.nctId === null ? 1 : 0) - (b.nctId === null ? 1 : 0) ||
      (a.nctId ?? '').localeCompare(b.nctId ?? '') ||
      endpointRank(a.endpoint) - endpointRank(b.endpoint) ||
      followUp(b) - followUp(a),
  );
}

/**
 * The panels of the trials the answer names, in the order it first names them,
 * so an "approved treatments only" answer does not offer every curve the turn
 * read. An answer that names trials without a curve gets no chart; one naming
 * no trial at all is a general one, and every panel stays.
 */
export function panelsNamedIn(panels: KmPanel[], answer: string): KmPanel[] {
  const named = [...new Set(answer.match(/NCT\d{8}/g) ?? [])];
  const kept = named.flatMap((nct) => panels.filter((panel) => panel.nctId === nct));
  return named.length > 0 ? kept : panels;
}
