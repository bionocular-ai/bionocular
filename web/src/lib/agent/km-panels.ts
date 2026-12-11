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
  /** The subgroup every arm of the figure shares ("LAG-3 expression <1%"); null for the overall population. */
  population: string | null;
  /** What the figure shows, for its chart's caption: the population, "Overall", or the figure label when arms mix qualifiers. */
  title: string;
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

/** "Nivolumab, LAG-3 expression <1%" -> ["Nivolumab", "LAG-3 expression <1%"]; no qualifier -> [name, null]. */
export function splitArm(armName: string): [string, string | null] {
  const at = armName.indexOf(', ');
  return at === -1 ? [armName, null] : [armName.slice(0, at), armName.slice(at + 2)];
}

/** The qualifier every curve shares, so the figure is one subgroup; null when overall or mixed. */
function sharedPopulation(curves: KmCurveRow[]): string | null {
  const qualifiers = new Set(curves.map((c) => splitArm(c.arm_name)[1]));
  return qualifiers.size === 1 ? [...qualifiers][0] : null;
}

/** Months the panel's longest curve runs: the latest readout of a figure runs furthest. */
const followUp = (panel: KmPanel) => Math.max(0, ...panel.curves.flatMap((c) => c.twin_coords.map((p) => p.time)));

const endpointRank = (endpoint: string) => {
  const rank = ENDPOINT_ORDER.indexOf(endpoint);
  return rank === -1 ? ENDPOINT_ORDER.length : rank;
};

/**
 * Curves grouped by figure: trials in NCT order (no NCT last), OS before PFS,
 * the overall population before its subgroups (LAG-3 expression, BRAF status),
 * and the longest follow-up first. A figure is labelled by its population, not
 * its figure number; a figure whose arms mix qualifiers keeps the figure label.
 */
export function toKmPanels(rows: KmCurveRow[]): KmPanel[] {
  const byFigure = new Map<string, KmCurveRow[]>();
  for (const row of rows) {
    const key = `${row.publication_id}||${row.comparison_label ?? ''}||${canonicalEndpoint(row.endpoint)}`;
    byFigure.set(key, [...(byFigure.get(key) ?? []), row]);
  }
  const panels = [...byFigure].map(([key, curves]): KmPanel => {
    const [first] = curves;
    const endpoint = canonicalEndpoint(first.endpoint);
    const population = sharedPopulation(curves);
    const mixed = population === null && curves.some((c) => isSubgroupArm(c.arm_name));
    const title = population ?? (mixed ? (first.comparison_label ?? 'Subgroups') : 'Overall');
    const figure = [first.nct_id ?? 'No NCT', endpoint, title, first.reference ?? first.publication_id];
    return { key, nctId: first.nct_id, endpoint, population, title, label: figure.filter(Boolean).join(' · '), curves };
  });
  return panels.sort(
    (a, b) =>
      (a.nctId === null ? 1 : 0) - (b.nctId === null ? 1 : 0) ||
      (a.nctId ?? '').localeCompare(b.nctId ?? '') ||
      endpointRank(a.endpoint) - endpointRank(b.endpoint) ||
      (a.population === null ? 0 : 1) - (b.population === null ? 0 : 1) ||
      followUp(b) - followUp(a),
  );
}

/** The figures that open with the chart: the first one and the other populations of its trial and endpoint. */
export function openingPanels(panels: KmPanel[], max: number): string[] {
  const [first] = panels;
  if (!first) return [];
  return panels
    .filter((p) => p.nctId === first.nctId && p.endpoint === first.endpoint)
    .slice(0, max)
    .map((p) => p.key);
}

/** NCT ids on the answer's `Curves:` line: the trials whose curves it asks to draw, read this turn or not. */
export function curvesLineNcts(answer: string): string[] {
  const line = answer.split('\n').find((l) => /^\W*Curves:/.test(l.trim()));
  return [...new Set(line?.match(/NCT\d{8}/g) ?? [])];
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
