// Mirrors the full_name column of melanoma/resources/ash/indications.csv (the db cancer_type values).
const LABELS: readonly (readonly [label: string, family: string])[] = [
  ['Multiple Myeloma', 'Myeloma & plasma cell'],
  ['AL Amyloidosis', 'Myeloma & plasma cell'],
  ['Smoldering Myeloma', 'Myeloma & plasma cell'],
  ['Waldenström Macroglobulinemia', 'Myeloma & plasma cell'],
  ['Acute Myeloid Leukemia', 'Leukemias'],
  ['Acute Promyelocytic Leukemia', 'Leukemias'],
  ['Acute Lymphoblastic Leukemia', 'Leukemias'],
  ['Chronic Lymphocytic Leukemia', 'Leukemias'],
  ['Diffuse Large B-Cell Lymphoma', 'Lymphomas'],
  ['Follicular Lymphoma', 'Lymphomas'],
  ['Mantle Cell Lymphoma', 'Lymphomas'],
  ['Marginal Zone Lymphoma', 'Lymphomas'],
  ['Hodgkin Lymphoma', 'Lymphomas'],
  ['T-Cell Lymphoma', 'Lymphomas'],
  ['Chronic Myeloid Leukemia', 'Myeloid neoplasms'],
  ['Myelodysplastic Syndromes', 'Myeloid neoplasms'],
  ['Chronic Myelomonocytic Leukemia', 'Myeloid neoplasms'],
  ['Myelofibrosis', 'Myeloid neoplasms'],
  ['Polycythemia Vera / Essential Thrombocythemia', 'Myeloid neoplasms'],
  ['Allogeneic Transplant / GVHD', 'Across diseases'],
];

const toSlug = (label: string) =>
  label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Family names in display order; LABELS is already grouped by family. */
export const HEME_FAMILIES: readonly string[] = [...new Set(LABELS.map(([, family]) => family))];

export const HEME_CANCERS: readonly { slug: string; label: string; family: string }[] = LABELS.map(([label, family]) => ({
  slug: toSlug(label),
  label,
  family,
}));

const HEME_LABELS = new Set(LABELS.map(([label]) => label));

export const HEME_SLUG_TO_DB: Record<string, string> = Object.fromEntries(HEME_CANCERS.map((c) => [c.slug, c.label]));

/** A dashboard slug that names a heme cancer. */
export function isHemeSlug(slug: string): boolean {
  return Object.hasOwn(HEME_SLUG_TO_DB, slug);
}

export function isHemeCancerType(dbCancerType: string): boolean {
  return HEME_LABELS.has(dbCancerType);
}
