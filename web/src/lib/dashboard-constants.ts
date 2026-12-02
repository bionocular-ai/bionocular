import type { ComponentType, SVGProps } from 'react';
import {
  ClipboardList,
  Newspaper,
  Target,
  TrendingUp,
  ShieldCheck,
  Scale,
  Workflow,
  Landmark,
  Database,
  ChartColumn,
} from 'lucide-react';
import { HEME_SLUG_TO_DB, isHemeSlug } from '@/lib/heme-cancers';
import { SurvivalCurveIcon } from '@/components/icons/SurvivalCurveIcon';
import { AgentAnswerIcon } from '@/components/icons/AgentAnswerIcon';

type NavIcon = ComponentType<SVGProps<SVGSVGElement>>;

/** Cancer type options for dashboard dropdown (slug + display label). */
export const DASHBOARD_CANCER_TYPES = [
  { value: 'cutaneous-melanoma', label: 'Cutaneous / Metastatic Melanoma' },
  { value: 'acral-melanoma', label: 'Acral Melanoma' },
  { value: 'mucosal-melanoma', label: 'Mucosal Melanoma' },
  { value: 'uveal-melanoma', label: 'Uveal Melanoma' },
  { value: 'cutaneous-melanoma-with-brain-cns-metastasis', label: 'Cutaneous Melanoma with Brain/CNS Metastases' },
  { value: 'cutaneous-squamous-cell-carcinoma', label: 'Cutaneous Squamous Cell Carcinoma' },
  { value: 'merkel-cell-carcinoma', label: 'Merkel Cell Carcinoma' },
  { value: 'basal-cell-carcinoma', label: 'Basal Cell Carcinoma' },
] as const;

/** Slug → display-name map, derived from DASHBOARD_CANCER_TYPES (single source of truth). */
export const CATEGORY_SLUG_MAP: Record<string, string> = Object.fromEntries(
  DASHBOARD_CANCER_TYPES.map((t) => [t.value, t.label]),
);

export function slugToCategory(slug: string): string {
  return CATEGORY_SLUG_MAP[slug] || HEME_SLUG_TO_DB[slug] || slug
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Skin or heme dashboard slug. */
export function isKnownCategorySlug(slug: string): boolean {
  return Object.hasOwn(CATEGORY_SLUG_MAP, slug) || Object.hasOwn(HEME_SLUG_TO_DB, slug);
}

export type DashboardNavStatus = 'live' | 'upcoming';

export interface DashboardNavItem {
  key: string;
  label: string;
  icon: NavIcon;
  section?: string;
  query?: Record<string, string>;
  status: DashboardNavStatus;
  /** Optional submenu items, rendered nested below this item. */
  children?: DashboardNavItem[];
}

/**
 * Nav items in rail order, split into the groups the sidebar separates with a
 * hairline rule. The rail is sized so no label wraps or truncates. An item with
 * children and no section is a collapsible group, not a link.
 */
export const DASHBOARD_NAV_GROUPS: DashboardNavItem[][] = [
  [
    { key: 'trial-updates', label: 'Trial Updates',    icon: ClipboardList, section: 'trial-updates', status: 'live' },
    { key: 'live-news',     label: 'Live News',        icon: Newspaper,     section: 'live-ticker',   status: 'live' },
    { key: 'landscape',     label: 'Trial Landscape',  icon: Target,        section: 'landscape',     status: 'live' },
  ],
  [
    { key: 'intelligence-hub', label: 'Outcome Intelligence Hub', icon: Database, section: 'intelligence-hub', status: 'live' },
    {
      key: 'analytics', label: 'Analytics Hub', icon: ChartColumn, status: 'live',
      children: [
        { key: 'efficacy', label: 'Efficacy',           icon: TrendingUp,  section: 'analytics', query: { mode: 'efficacy' }, status: 'live' },
        { key: 'safety',   label: 'Safety',             icon: ShieldCheck, section: 'analytics', query: { mode: 'safety' },   status: 'live' },
        { key: 'index',    label: 'Efficacy vs Safety', icon: Scale,       section: 'analytics', query: { mode: 'all' },      status: 'live' },
      ],
    },
  ],
  [
    { key: 'survival', label: 'KM Curves Intelligence', icon: SurvivalCurveIcon, section: 'head-to-head-survival', status: 'live' },
  ],
  [
    { key: 'ai-agent',            label: 'AI Agent',            icon: AgentAnswerIcon, section: 'agent', status: 'live' },
    { key: 'treatment-algorithm', label: 'Treatment Algorithm', icon: Workflow,  status: 'upcoming' },
    { key: 'regulatory',          label: 'Regulatory Timeline', icon: Landmark,  status: 'upcoming' },
  ],
];

/** Heme cancers are agent-first: every section but the AI Agent shows as "Soon". */
export function navGroupsFor(slug: string): DashboardNavItem[][] {
  if (!isHemeSlug(slug)) return DASHBOARD_NAV_GROUPS;
  return DASHBOARD_NAV_GROUPS.map((group) =>
    group.map((item) =>
      item.key === 'ai-agent'
        ? item
        : { ...item, status: 'upcoming' as const, section: undefined, children: undefined },
    ),
  );
}

export const DEFAULT_CANCER_TYPE_SLUG = 'cutaneous-melanoma';

/**
 * Modality vocabulary, in display order. Mirrors `MODALITY_VALUES` in
 * melanoma/src/domain/trials_extraction_prompts.py, which is the source of
 * truth: extraction filters its output through that list, so a value missing
 * here is a value the dashboard cannot show or filter on.
 *
 * Every frontend surface must derive from this constant. It was copied by hand
 * into the landscape headers and the analytics filter, and the analytics copy
 * silently fell eleven values behind - `Radiotherapy` alone covers 187 trials
 * that the filter made unreachable.
 *
 * `Other` is last by convention; surfaces that treat it separately filter it
 * out rather than re-declaring the list.
 */
export const MODALITY_VALUES = [
  'Monoclonal Antibody',
  'Vaccine',
  'Immunostimulant/Cytokine',
  'Bispecific',
  'CAR-T',
  'NK or Myeloid Cell Therapy',
  'TIL Therapy',
  'Cell Therapy',
  'Gene Therapy',
  'Small Molecule',
  'Antibody-Drug Conjugate',
  'Oncolytic Virus',
  'Chemotherapy',
  'Radiotherapy',
  'Radiopharmaceutical',
  'Imaging/Diagnostic Agent',
  'Photodynamic Therapy',
  'Surgery/Procedure',
  'Device',
  'Protein/Peptide Therapeutic',
  'Dietary/Microbiome',
  'Behavioral/Digital Health',
  'Other',
] as const;

export const MODALITY_OTHER = 'Other';

/** Phase options for filter (display names). */
export const PHASE_OPTIONS = [
  'Early Phase 1',
  'Phase 1',
  'Phase 2',
  'Phase 3',
  'Phase 4',
  'Not applicable',
] as const;

/** Status options for filter (match study_status on trial cards). */
export const STATUS_OPTIONS = [
  'Open',
  'Closed',
  'Suspended',
  'Enrolling by invitation',
  'Unknown',
] as const;
