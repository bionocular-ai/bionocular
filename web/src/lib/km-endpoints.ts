/**
 * Survival endpoint names, one code per endpoint however a source spells it.
 * Shared by the Head-to-Head Survival page and the agent's KM chart.
 */

const ENDPOINT_LABELS: Record<string, string> = {
  PFS: 'Progression-free survival',
  OS: 'Overall survival',
  DFS: 'Disease-free survival',
  RFS: 'Recurrence-free survival',
  EFS: 'Event-free survival',
  DOR: 'Duration of response',
  MSS: 'Melanoma-specific survival',
};

// Source publications label the same endpoint inconsistently (e.g. "PFS",
// "PROGRESSION-FREE SURVIVAL", "PROGRESSION-FREE SURVIVAL PER BICR ASSESSMENT").
// Collapse known variants to one canonical code so the filter doesn't fragment
// a single endpoint into several duplicate-looking options.
const ENDPOINT_CANONICAL_RULES: Array<{ code: string; test: RegExp }> = [
  { code: 'OS', test: /overall survival|^os$/i },
  { code: 'PFS', test: /progression.?free|overall pfs|^pfs$/i },
  { code: 'RFS', test: /recurrence.?free|relapse.?free|^rfs$/i },
  { code: 'DFS', test: /disease.?free|^dfs$/i },
  { code: 'EFS', test: /event.?free|^efs$/i },
  { code: 'DOR', test: /duration of response|^dor$/i },
  { code: 'MSS', test: /melanoma.?specific survival|^mss$/i },
];
export const ENDPOINT_ORDER = ['OS', 'PFS', 'RFS', 'DFS', 'EFS', 'DOR', 'MSS'];

export function canonicalEndpoint(raw: string): string {
  const trimmed = raw.trim();
  const rule = ENDPOINT_CANONICAL_RULES.find(({ test }) => test.test(trimmed));
  return rule ? rule.code : trimmed.toUpperCase();
}

function toTitleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase());
}

export const endpointLabel = (e: string) => ENDPOINT_LABELS[e] ?? toTitleCase(e);
