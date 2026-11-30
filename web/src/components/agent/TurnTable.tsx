'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { ArrowUpRight, Check, ChevronDown, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  ABSENT,
  capSections,
  columnTooltip,
  defaultPicks,
  filterRows,
  reportsAny,
  toFacets,
  toSections,
} from '@/lib/agent/result-table';
import type { Facet, ResultParameter, ResultSummary, ResultTable } from '@/lib/agent/result-table';
import type { EfficacyLink } from '@/lib/agent/efficacy-link';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TRIAL_OUTCOMES_ENDPOINTS } from '@/lib/agent/tools/schema';
import { toTurnChart } from '@/lib/agent/turn-chart';
import { NCT_ID_PATTERN, trialHref } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { TurnCharts } from './TurnCharts';

/** Anchor treatment matched to the one `createMarkdownComponents` gives an in-app link. */
const NCT_LINK_CLASSES = cn(
  'font-mono text-[12px] font-medium text-(--brand-primary)',
  'border-b border-(--brand-border) pb-px no-underline',
  'hover:border-(--brand-primary)'
);

/** An NCT number: the trial page in the app, or the registry for a heme trial (new tab). */
function NctLink({ nctId, cancerType }: { nctId: string; cancerType?: string }) {
  const { href, external } = trialHref(nctId, cancerType);
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={NCT_LINK_CLASSES}>
      {nctId}
    </a>
  ) : (
    <Link href={href} className={NCT_LINK_CLASSES}>
      {nctId}
    </Link>
  );
}

/**
 * A web-scraped readout's only reference is its page. The cell shows the site
 * rather than a 120-character URL, and opens it in a new tab so the answer
 * stays where it was.
 */
function SourceLink({ url }: { url: string }) {
  let site = url;
  try {
    site = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // Not a parseable URL after all; the raw text is still the reference.
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      className={cn(
        'inline-flex items-center gap-0.5 text-[12px] font-medium text-(--brand-primary)',
        'border-b border-(--brand-border) pb-px no-underline hover:border-(--brand-primary)'
      )}
    >
      {site}
      <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden />
    </a>
  );
}

/**
 * The two columns a reader scans rather than reads: is it open, and who is
 * paying for it. Both are closed sets of a handful of values, which is what
 * makes them worth shaping - a pill on a free-text column would only be a box
 * around a sentence.
 *
 * Tone is an emphasis, never the message: every pill states its value in
 * words, so the colour is redundant to a reader who cannot see it.
 */
const PILL_TONES: Record<string, string> = {
  recruiting: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'not yet recruiting': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'enrolling by invitation': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'active, not recruiting': 'bg-amber-50 text-amber-800 border-amber-200',
  industry: 'bg-violet-50 text-violet-800 border-violet-200',
};

const PILL_COLUMNS = ['overall_status', 'sponsor_type'];

function Pill({ value }: { value: string }) {
  return (
    <span
      className={cn(
        'inline-block rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        PILL_TONES[value.toLowerCase()] ??
          'border-(--brand-border) bg-(--brand-bg) text-(--brand-text-muted)'
      )}
    >
      {value}
    </span>
  );
}

/**
 * The counts above the table: scope first, then the sponsor split.
 *
 * Each part is dropped when it has nothing to say - no baskets set aside, no
 * sponsor class in the projection - so the strip never pads itself with
 * zeroes. `uncurated` is `trials - curated` because every row either carried a
 * curated regimen or did not; the sponsor split is counted on both sides
 * instead, since a row can belong to neither.
 */
function SummaryStrip({ summary }: { summary: ResultSummary }) {
  const uncurated = summary.trials - summary.curated;
  const scope = [
    `${summary.trials} ${summary.trials === 1 ? 'trial' : 'trials'}`,
    `${summary.curated} curated`,
    ...(uncurated > 0 ? [`${uncurated} not yet curated`] : []),
    ...(summary.setAside > 0 ? [`${summary.setAside} set aside`] : []),
  ];
  const sponsors =
    summary.industry + summary.nonIndustry > 0
      ? [`Industry ${summary.industry}`, `Non-industry ${summary.nonIndustry}`]
      : [];

  return (
    <div
      className={cn(
        'flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-1.5',
        'font-mono text-[10px] tracking-[0.05em] text-(--brand-text-muted)'
      )}
    >
      <span className="text-(--brand-primary)">{scope.join(' · ')}</span>
      {sponsors.length > 0 ? <span>{sponsors.join(' · ')}</span> : null}
    </div>
  );
}

const MORE_CLASSES = cn(
  'font-mono text-[10.5px] font-medium text-(--brand-primary) underline underline-offset-[3px]',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--brand-primary)'
);

/**
 * Rows drawn before the reader asks for more. A turn's table is read under the
 * prose that introduces it; a hundred rows push that prose off the top and the
 * reader never scrolls back. The rest are one click away, in place.
 */
const PAGE_ROWS = 20;

/**
 * Endpoints on screen at once. Five fit beside the arm, its trial facts and its
 * source without the table becoming a spreadsheet the reader has to scroll.
 */
const MAX_PARAMETERS = 5;

const FAMILY_LABELS: Record<ResultParameter['family'], string> = {
  efficacy: 'Efficacy',
  safety: 'Safety',
};

const TRIGGER_CLASSES = cn(
  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px]',
  'whitespace-nowrap transition-colors focus-visible:outline-none',
  'focus-visible:ring-2 focus-visible:ring-(--brand-primary)',
  'text-(--brand-text-muted)'
);

const OPTION_CLASSES = cn(
  'group flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2',
  'text-[13px] text-(--brand-text) outline-none select-none',
  'focus:bg-(--brand-bg) data-[state=checked]:bg-(--brand-accent-light)/70',
  'data-[state=checked]:font-semibold data-[disabled]:cursor-default data-[disabled]:opacity-45'
);

/**
 * Which endpoints the table draws. A multi-select, unlike the filters: the
 * reader is choosing columns to read side by side, not one group of rows.
 * Capped at five and never empty - at the cap the rest are disabled rather than
 * silently swapped, so the reader always knows why a tick did not take.
 */
function ParameterPicker({
  parameters,
  picked,
  onToggle,
}: {
  parameters: ResultParameter[];
  picked: string[];
  onToggle: (key: string) => void;
}) {
  const labels = parameters.filter((p) => picked.includes(p.key)).map((p) => p.label);
  const summary =
    labels.length > 3
      ? `${labels.slice(0, 3).join(', ')} +${labels.length - 3}`
      : labels.join(', ');
  const families = (['efficacy', 'safety'] as const).filter((family) =>
    parameters.some((p) => p.family === family)
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            TRIGGER_CLASSES,
            // Asked endpoints have long names; the label truncates rather than
            // pushing the page wider than a phone.
            'max-w-full border-(--brand-primary)/60 bg-(--brand-accent-light)/60'
          )}
        >
          Parameters:
          <span className="truncate font-semibold text-(--brand-text)">{summary}</span>
          <ChevronDown className="h-3 w-3" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[22rem] min-w-[15rem] overflow-y-auto rounded-xl border-(--brand-border) p-1.5"
      >
        {families.map((family) => (
          <div key={family}>
            <DropdownMenuLabel className="px-2.5 pt-2 pb-1 font-mono text-[10px] font-medium tracking-[0.08em] text-(--brand-text-muted) uppercase">
              {FAMILY_LABELS[family]} · up to {MAX_PARAMETERS}
            </DropdownMenuLabel>
            {parameters
              .filter((p) => p.family === family)
              .map((parameter) => {
                const checked = picked.includes(parameter.key);
                const disabled = checked ? picked.length === 1 : picked.length >= MAX_PARAMETERS;
                return (
                  <DropdownMenuPrimitive.CheckboxItem
                    key={parameter.key}
                    checked={checked}
                    disabled={disabled}
                    // The menu stays open: picking five is one visit, not five.
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={() => onToggle(parameter.key)}
                    className={OPTION_CLASSES}
                  >
                    <Check
                      aria-hidden
                      className="hidden h-4 w-4 shrink-0 text-emerald-600 group-data-[state=checked]:block"
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'm-px h-3.5 w-3.5 shrink-0 rounded-[3px] border-[1.5px] border-(--brand-text-muted)/60',
                        'group-data-[state=checked]:hidden'
                      )}
                    />
                    <span className="flex-1">{parameter.label}</span>
                    {/* How many arms report it: a column of dashes is not worth a slot. */}
                    <span
                      className="min-w-[2.25rem] rounded-full bg-(--brand-text-muted)/15 px-2 py-0.5 text-center text-[11px] font-medium"
                      aria-label={`${parameter.arms} treatments report it`}
                    >
                      {parameter.arms}
                    </span>
                  </DropdownMenuPrimitive.CheckboxItem>
                );
              })}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Only the rows a pharmacology expert checked against the source. A toggle
 * rather than a facet: the question a reader has is "which of these can I
 * trust as checked", a yes or no, and the button says it in words.
 */
function ReviewedToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      title="This output has been reviewed and validated by a qualified biopharma expert (MD or PhD) for clinical and scientific accuracy."
      className={cn(
        TRIGGER_CLASSES,
        on
          ? 'border-emerald-600/60 bg-emerald-50 text-emerald-900'
          : 'border-(--brand-border) bg-(--brand-surface) hover:border-(--brand-primary)'
      )}
    >
      <ShieldCheck className={cn('h-3.5 w-3.5', on ? 'text-emerald-700' : '')} aria-hidden />
      Reviewed by a biopharma expert (MD or PhD)
    </button>
  );
}

/**
 * A readout's expert review, on its own treatment cell. Review is per readout,
 * so the NCT a trial's arms share cannot carry it, and a column spent its
 * width on em dashes to say "Good" on a few rows. The same shield as the
 * toggle above, so the two read as one thing. Amber rather than red for
 * issues: the readout stands, and the reviewer flagged something to check.
 * The shape and the label say which, not the colour.
 */
function ReviewMark({ value }: { value: string }) {
  const good = value === 'Good';
  const label = `Reviewed by a biopharma expert (MD or PhD)${good ? '' : `: ${value.toLowerCase()}`}`;
  const Icon = good ? ShieldCheck : ShieldAlert;
  return (
    <span role="img" aria-label={label} title={label} className="ml-1.5 inline-block align-[-2px]">
      <Icon className={cn('h-3.5 w-3.5', good ? 'text-emerald-700' : 'text-amber-600')} aria-hidden />
    </span>
  );
}

/**
 * Narrowing the rows already on screen - no second query, no new turn.
 *
 * A landscape answer is a set the reader works through, not a number: having
 * asked for every active Phase 3 trial, the next thing they do is look at the
 * industry ones, or the adjuvant ones, or the one drug they came for. Asking
 * the agent again costs a round trip and re-derives a set it has already sent.
 *
 * One menu per column rather than a row of chips: three chip rows and the
 * search wrapped to two lines in the chat column, while a menu button stays
 * one line and reads as a sentence ("Sponsor: Industry"). One value per
 * column keeps the count beside each option unambiguous - it is how many rows
 * that choice would leave, given every other filter already set.
 */
function FilterBar({
  picker,
  toggle,
  facets,
  rows,
  selected,
  onSelect,
  onClear,
  query,
  onQuery,
  shown,
}: {
  /** Drawn first: which columns come before which rows. */
  picker?: ReactNode;
  /** Drawn after the facets: narrows to rows an expert has checked. */
  toggle?: ReactNode;
  facets: Facet[];
  rows: string[][];
  selected: Record<number, string>;
  onSelect: (index: number, value: string) => void;
  onClear: () => void;
  query: string;
  onQuery: (query: string) => void;
  shown: number;
}) {
  const optionCount = (facet: Facet, value: string) => {
    const others = { ...selected };
    delete others[facet.index];
    return filterRows(rows, others, query).filter(
      (row) => value === '' || row[facet.index] === value
    ).length;
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pb-2.5">
      {picker}
      {facets.map((facet) => {
        const value = selected[facet.index] ?? '';
        // An absent value is a group like any other - the trials with no
        // curated regimen - but "—" in a menu reads as a broken label.
        const label = (option: string) =>
          option === '' ? 'All' : option === ABSENT ? 'None' : option;
        return (
          <DropdownMenu key={facet.index}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  TRIGGER_CLASSES,
                  value
                    ? 'border-(--brand-primary)/60 bg-(--brand-accent-light)/60'
                    : 'border-(--brand-border) bg-(--brand-surface) hover:border-(--brand-primary)'
                )}
              >
                {facet.label}:
                <span className="font-semibold text-(--brand-text)">{label(value)}</span>
                <ChevronDown className="h-3 w-3" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="min-w-[14rem] rounded-xl border-(--brand-border) p-1.5"
            >
              <DropdownMenuRadioGroup
                value={value}
                onValueChange={(next) => onSelect(facet.index, next)}
              >
                {/* "All" closes the list: the groups are what a reader came
                    to pick from, and the total is the way back out. */}
                {[...facet.values, ''].map((option) => (
                  // The primitive rather than the shared `DropdownMenuRadioItem`,
                  // which draws a dot only on the checked row. Here every row
                  // shows its state - a check or an empty ring - so the choice
                  // reads as a choice before anything is picked.
                  <DropdownMenuPrimitive.RadioItem
                    key={option}
                    value={option}
                    className={OPTION_CLASSES}
                  >
                    <Check
                      aria-hidden
                      className="hidden h-4 w-4 shrink-0 text-emerald-600 group-data-[state=checked]:block"
                    />
                    <span
                      aria-hidden
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 rounded-full border-[1.5px] border-(--brand-text-muted)/60',
                        'm-px group-data-[state=checked]:hidden'
                      )}
                    />
                    <span className="flex-1">{label(option)}</span>
                    <span
                      className={cn(
                        'min-w-[2.25rem] rounded-full px-2 py-0.5 text-center text-[11px] font-medium',
                        'text-(--brand-text)',
                        option === '' || option === value
                          ? 'bg-(--brand-accent)/30'
                          : 'bg-(--brand-text-muted)/15'
                      )}
                    >
                      {optionCount(facet, option)}
                    </span>
                  </DropdownMenuPrimitive.RadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
      {toggle}
      <input
        type="search"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder="drug, sponsor, NCT id…"
        aria-label="Search rows"
        className={cn(
          'h-8 min-w-[18ch] flex-1 rounded-full border border-(--brand-border)',
          'bg-(--brand-surface) px-3.5 text-[12px] text-(--brand-text)',
          'placeholder:text-(--brand-text-muted) focus-visible:border-(--brand-primary)',
          'focus-visible:outline-none'
        )}
      />
      {Object.keys(selected).length > 0 ? (
        <button
          type="button"
          onClick={onClear}
          className={cn(
            'font-mono text-[11px] font-medium text-(--brand-primary) underline',
            'underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2',
            'focus-visible:ring-(--brand-primary)'
          )}
        >
          Clear
        </button>
      ) : null}
      <span
        className={cn(
          'shrink-0 font-mono text-[10px] tracking-[0.05em] whitespace-nowrap',
          'text-(--brand-text-muted)'
        )}
      >
        {shown} of {rows.length}
      </span>
    </div>
  );
}

/**
 * The turn's rows, drawn by the app rather than transcribed by the model.
 *
 * Open by default and unclamped: `ToolStep` keeps a per-query disclosure for
 * checking one call's raw result, but this is the answer itself.
 *
 * Nine columns are wider than the chat column, so the table scrolls sideways
 * inside its own box. Nothing in the default rendering says so - the clipped
 * edge looks like the end of the row - hence the fade, shown only while there
 * is something past the right edge to reach.
 *
 * A landscape turn is read by group, not row by row, so rows carrying a
 * `setting` are drawn in sections under it and the column itself goes: the
 * section heading already says what it said, on one line instead of every
 * line. `modality` moves under the regimen for the same reason - it qualifies
 * the treatment rather than standing beside it. Any other table renders flat,
 * exactly as before.
 *
 * Dropping the trial-name column (see `turn-table.ts`) leans on `nct_id`
 * being the row's one navigable identifier, so that cell is linked here
 * rather than left as the plain text every other cell renders as. It sits
 * second, behind the treatment: the question is about a drug, and the NCT is
 * how a reader follows one up afterwards. Any cell
 * that does not look like a real NCT number - `ABSENT` included - fails the
 * pattern check and falls through to plain text instead of a link to a
 * nonsense route.
 */
export function TurnTable({
  table,
  cancerType,
  efficacyLink,
  marker = true,
}: {
  table: ResultTable;
  cancerType: string;
  /** Present only when this turn's filters are ones the hub can reproduce. */
  efficacyLink?: EfficacyLink | null;
  /** The turn's timeline dot; a table drawn inside another one has none. */
  marker?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [query, setQuery] = useState('');
  // Null until the reader picks, so a table that grows while the turn streams
  // keeps offering its current most-reported endpoints.
  const [picks, setPicks] = useState<string[] | null>(null);
  const [limit, setLimit] = useState(PAGE_ROWS);
  const [reviewedOnly, setReviewedOnly] = useState(false);
  // Each treatment's earlier readouts, looked up by the row itself: filtering
  // and sectioning keep the row arrays, so the lookup survives both.
  const earlierOf = useMemo(
    () => new Map(table.rows.map((row, index) => [row, table.readouts?.[index] ?? []])),
    [table.rows, table.readouts]
  );
  const [expanded, setExpanded] = useState<Set<string[]>>(() => new Set());
  const toggleExpanded = useCallback(
    (row: string[]) =>
      setExpanded((previous) => {
        const next = new Set(previous);
        if (next.has(row)) next.delete(row);
        else next.add(row);
        return next;
      }),
    []
  );

  const indexOf = (key: string) => table.columns.findIndex((column) => column.key === key);
  const settingIndex = indexOf('setting');
  const basketIndex = indexOf('is_basket');
  const treatmentIndex = indexOf('treatment_name');
  // Only folded when there is a regimen to fold it under. On a table with a
  // modality and no treatment name it is the treatment column there is.
  const modalityIndex = treatmentIndex === -1 ? -1 : indexOf('modality');
  // `sponsor_type` is `lead_sponsor_class` collapsed to the only distinction a
  // landscape draws, so the two rendered side by side say INDUSTRY twice.
  const sponsorClassIndex = indexOf('sponsor_type') === -1 ? -1 : indexOf('lead_sponsor_class');
  // `follow_up_only` qualifies the status rather than standing beside it: it
  // says an "active, not recruiting" trial is past its primary completion and
  // has stopped being an option. Alone in a column it read "yes" or an em
  // dash, a whole column of width for one word about five rows.
  const statusIndex = indexOf('overall_status');
  const followUpIndex = statusIndex === -1 ? -1 : indexOf('follow_up_only');
  // The column exists only when some row was reviewed, so neither does the
  // toggle. Drawn as a mark on the treatment cell, not as a column of its own.
  const reviewIndex = indexOf('expert_review');
  // What tells a folded readout apart from its treatment's other readouts,
  // since every one of them repeats the arm name.
  const sourceIndex = indexOf('source');
  // A trial fact a readout shares with its treatment row is not new
  // information; only what differs between readouts earns a cell.
  const suppressIndices = new Set(
    ['nct_id', 'sponsor_type', 'biomarker', 'phases', 'overall_status']
      .map((key) => indexOf(key))
      .filter((index) => index !== -1)
  );

  const parameters = table.parameters;
  const picked = useMemo(() => {
    if (!parameters) return [];
    const known = (keys: string[]) => keys.filter((key) => parameters.some((p) => p.key === key));
    const kept = known(picks ?? []);
    // The same pick the agent's count is taken from, so the two agree.
    return kept.length > 0 ? kept : defaultPicks(table);
  }, [parameters, picks, table]);
  const togglePick = useCallback(
    (key: string) =>
      setPicks(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]),
    [picked]
  );
  // Indices of the endpoint columns on screen; the rest are hidden, not dropped,
  // so a reader's pick needs no second pass over the rows.
  const pickedIndices = useMemo(
    () =>
      picked
        .map((key) => table.columns.findIndex((column) => column.key === key))
        .filter((index) => index !== -1),
    [picked, table.columns]
  );

  const hidden = useMemo(
    () =>
      new Set(
        [
          settingIndex,
          modalityIndex,
          sponsorClassIndex,
          basketIndex,
          followUpIndex,
          reviewIndex,
          ...(parameters ?? [])
            .filter((p) => !picked.includes(p.key))
            .flatMap((p) => [p.key, ...(p.companions ?? [])])
            .map((key) => table.columns.findIndex((column) => column.key === key)),
        ].filter((index) => index !== -1)
      ),
    [
      settingIndex,
      modalityIndex,
      sponsorClassIndex,
      basketIndex,
      followUpIndex,
      reviewIndex,
      parameters,
      picked,
      table.columns,
    ]
  );
  const columns = table.columns.filter((_, index) => !hidden.has(index));
  // Every endpoint rather than the parameters: companion columns - follow-up,
  // p-value - are endpoints that are not parameters.
  const numeric = useMemo(
    () =>
      new Set([
        'num_patients',
        ...table.columns.map((column) => column.key).filter((key) => TRIAL_OUTCOMES_ENDPOINTS.has(key)),
      ]),
    [table.columns]
  );

  const cellClasses = (cellIndex: number) =>
    cn(
      // A floor as well as a ceiling. The table lays out automatically and is
      // already wider than its box, so a column of short repeated values
      // ("Stage II; Stage III; Stage IV") could be squeezed to 47px and wrap
      // to seven lines, making the whole row that tall.
      'min-w-[11ch] max-w-[34ch] px-3 py-2.5 align-top',
      'text-(--brand-text-muted)',
      // The lead column carries the longest values and is the one the
      // question was about, so it gets the wider floor rather than wrapping a
      // three-drug regimen over three lines.
      cellIndex === treatmentIndex && 'min-w-[30ch] max-w-[40ch] font-medium text-(--brand-text)',
      // An outcomes table spends its width on endpoints, and an arm name
      // wraps to two lines at 30ch as at 24ch.
      cellIndex === treatmentIndex && parameters && 'min-w-[24ch]',
      // A count or an endpoint is a few characters ("26.5", "NR"); the 11ch
      // floor made each of them as wide as a label column and pushed Source
      // and Status off-screen.
      numeric.has(table.columns[cellIndex].key) && 'min-w-[5ch] whitespace-nowrap'
    );

  // `mainRow` is passed only for a folded readout's own row: it is what its
  // treatment cell names the readout by, and what a suppressed cell compares
  // against.
  const cellContent = (row: string[], cell: string, cellIndex: number, mainRow?: string[]) => {
    const key = table.columns[cellIndex].key;
    const namesReadout = mainRow !== undefined && cellIndex === treatmentIndex && sourceIndex !== -1;
    const value = namesReadout
      ? row[sourceIndex]
      : mainRow && suppressIndices.has(cellIndex) && cell === mainRow[cellIndex]
        ? ''
        : cell;
    const isUrl = /^https?:\/\//.test(value);
    const review = cellIndex === treatmentIndex && reviewIndex !== -1 ? row[reviewIndex] : ABSENT;
    const mark = review === ABSENT ? null : <ReviewMark value={review} />;
    // Held to the last word, or the shield wraps onto a line of its own.
    const lastSpace = value.lastIndexOf(' ');
    return (
      <>
        {value === '' ? null : key === 'nct_id' && NCT_ID_PATTERN.test(value) ? (
          <NctLink nctId={value} cancerType={cancerType} />
        ) : (key === 'source' || namesReadout) && isUrl ? (
          <>
            <SourceLink url={value} />
            {mark}
          </>
        ) : namesReadout ? (
          // A citation wraps between its words, never at the hyphen of its
          // page range ("J Clin Oncol 2023;41:186-" / "197.").
          value.split(/(\s+)/).map((part, index, parts) =>
            /^\s+$/.test(part) ? (
              part
            ) : (
              <span key={index} className="whitespace-nowrap">
                {part}
                {index === parts.length - 1 ? mark : null}
              </span>
            )
          )
        ) : PILL_COLUMNS.includes(key) && value !== ABSENT ? (
          <Pill value={value} />
        ) : mark ? (
          <>
            {value.slice(0, lastSpace + 1)}
            <span className="whitespace-nowrap">
              {value.slice(lastSpace + 1)}
              {mark}
            </span>
          </>
        ) : (
          value
        )}
        {/* Under the status it qualifies, on the rows that have it, rather than
          as a column of em dashes. */}
        {cellIndex === statusIndex && followUpIndex !== -1 && row[followUpIndex] !== ABSENT ? (
          <span className="mt-1 block font-mono text-[10px] text-(--brand-text-muted)">
            follow-up only
          </span>
        ) : null}
        {/* An uncurated row has no modality, and the cell above already ends in
          "· registry" to say why. A line holding only an em dash adds height
          and no fact. */}
        {cellIndex === treatmentIndex && modalityIndex !== -1 && row[modalityIndex] !== ABSENT ? (
          // Set apart by size, not by fading the colour: at 70% opacity this
          // measured 3.06:1 on the surface, under the 4.5:1 floor for text
          // this size.
          <span className="block text-[10px] text-(--brand-text-muted)">{row[modalityIndex]}</span>
        ) : null}
      </>
    );
  };
  const facets = useMemo(() => toFacets(table), [table]);
  // Applied under the facets, so their counts say what each choice leaves
  // among the reviewed rows.
  const base = useMemo(
    () =>
      reviewedOnly && reviewIndex !== -1
        ? table.rows.filter((row) => row[reviewIndex] !== ABSENT)
        : table.rows,
    [table.rows, reviewedOnly, reviewIndex]
  );
  const rows = useMemo(() => filterRows(base, selected, query), [base, selected, query]);
  // A treatment reporting none of the picked endpoints - a trial-in-progress
  // readout, or one that reported the other family - answers nothing that was asked.
  // It is left out and counted, so the numbers on screen still add up.
  const [drawn, silent] = useMemo(() => {
    if (!parameters) return [rows, 0];
    const reporting = rows.filter((row) => reportsAny([row, ...(earlierOf.get(row) ?? [])], pickedIndices));
    return [reporting, rows.length - reporting.length];
  }, [rows, parameters, pickedIndices, earlierOf]);
  const sections = useMemo(
    () => capSections(toSections(drawn, settingIndex, basketIndex), limit),
    [drawn, settingIndex, basketIndex, limit]
  );
  const shownCount = Math.min(limit, drawn.length);
  // The rows on screen, in reading order: the charts follow every filter, pick
  // and "show more" the reader has set on the table rather than keeping their own.
  const chart = useMemo(
    () =>
      toTurnChart(
        table,
        sections.flatMap((section) => section.rows),
        picked,
        (row) => earlierOf.get(row) ?? []
      ),
    [table, sections, picked, earlierOf]
  );

  const select = useCallback((index: number, value: string) => {
    setSelected((previous) => {
      const next = { ...previous };
      // No entry rather than an empty one, so "All" leaves nothing to match on.
      if (value) next[index] = value;
      else delete next[index];
      return next;
    });
  }, []);

  const measure = useCallback(() => {
    const node = scroller.current;
    if (node) setClipped(node.scrollLeft + node.clientWidth < node.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure, sections, columns.length]);

  return (
    <div className="relative mb-1.5">
      {marker ? (
        <span
          aria-hidden
          className={cn(
            'absolute top-[9px] -left-[25px] h-[7px] w-[7px] rounded-full',
            'border border-(--brand-border) bg-(--brand-bg)'
          )}
        />
      ) : null}
      {table.summary ? <SummaryStrip summary={table.summary} /> : null}
      {/* Above the table, because it says what the columns stand for: the class
          the question named was missing, and the header names the one shown. */}
      {table.caveat ? (
        <p
          role="note"
          className="mb-2 border-l-2 border-amber-600 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900"
        >
          {table.caveat}
        </p>
      ) : null}
      {facets.length > 0 || (parameters && parameters.length > 1) || reviewIndex !== -1 ? (
        <FilterBar
          picker={
            parameters && parameters.length > 1 ? (
              <ParameterPicker parameters={parameters} picked={picked} onToggle={togglePick} />
            ) : null
          }
          toggle={
            reviewIndex !== -1 ? (
              <ReviewedToggle on={reviewedOnly} onToggle={() => setReviewedOnly(!reviewedOnly)} />
            ) : null
          }
          facets={facets}
          rows={base}
          selected={selected}
          onSelect={select}
          onClear={() => setSelected({})}
          query={query}
          onQuery={setQuery}
          shown={drawn.length}
        />
      ) : null}
      {/* Its own positioned box, so the fade below spans the table and not the
          filter bar above it, whose row count it used to cover. */}
      <div className="relative">
        <div
          ref={scroller}
          onScroll={measure}
          className="overflow-x-auto rounded-[3px] border border-(--brand-border) bg-(--brand-surface)"
        >
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    className={cn(
                      'border-b border-(--brand-border) bg-(--brand-accent-light)',
                      'px-3 py-2 text-left font-mono font-medium whitespace-nowrap',
                      'text-(--brand-primary)'
                    )}
                    scope="col"
                    title={columnTooltip(column.key)}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            {sections.map((section) => (
              // One tbody per section so the heading row belongs to the rows it
              // introduces rather than floating among them.
              <tbody key={section.label ?? 'all'}>
                {section.label ? (
                  <tr>
                    <th
                      scope="colgroup"
                      colSpan={columns.length}
                      className={cn(
                        'border-b border-(--brand-border) bg-(--brand-accent-light)/40',
                        'px-3 py-1.5 text-left font-mono text-[10px] font-medium',
                        'tracking-[0.05em] whitespace-nowrap text-(--brand-primary)'
                      )}
                    >
                      {section.label}{' '}
                      <span className="text-(--brand-text-muted)">({section.total})</span>
                    </th>
                  </tr>
                ) : null}
                {section.rows.map((row, rowIndex) => {
                  // Keyed by position, not by the first cell. That cell used to be
                  // a unique `id`; `orderColumns` now leads with the treatment
                  // and puts `nct_id` second, and
                  // `trial_outcomes` is one row per treatment arm - two arms of one
                  // trial share an nct_id by design, which React reads as duplicate
                  // keys and is free to drop rows over. Rows are positional and the
                  // whole table re-renders per turn, so the index is the identity.
                  const earlier = earlierOf.get(row) ?? [];
                  const open = expanded.has(row);
                  return (
                    <Fragment key={rowIndex}>
                      <tr className="border-b border-(--brand-border)/50 last:border-b-0">
                        {row.map((cell, cellIndex) =>
                          hidden.has(cellIndex) ? null : (
                            <td key={table.columns[cellIndex].key} className={cellClasses(cellIndex)}>
                              {cellContent(row, cell, cellIndex)}
                              {cellIndex === treatmentIndex && earlier.length > 0 ? (
                                <button
                                  type="button"
                                  aria-expanded={open}
                                  onClick={() => toggleExpanded(row)}
                                  className={cn(MORE_CLASSES, 'mt-1 block')}
                                >
                                  {open ? '▾' : '▸'} {earlier.length} earlier{' '}
                                  {earlier.length === 1 ? 'readout' : 'readouts'}
                                </button>
                              ) : null}
                            </td>
                          )
                        )}
                      </tr>
                      {/* Muted and indented under the treatment they belong to, in
                          the same columns, so a reader compares data cuts down a column. */}
                      {open
                        ? earlier.map((readout, readoutIndex) => (
                            <tr
                              key={readoutIndex}
                              className="border-b border-(--brand-border)/50 bg-(--brand-bg)"
                            >
                              {readout.map((cell, cellIndex) =>
                                hidden.has(cellIndex) ? null : (
                                  <td
                                    key={table.columns[cellIndex].key}
                                    className={cn(
                                      cellClasses(cellIndex),
                                      'py-1.5 text-[11px] font-normal text-(--brand-text-muted)',
                                      cellIndex === treatmentIndex && 'pl-6'
                                    )}
                                  >
                                    {cellContent(readout, cell, cellIndex, row)}
                                  </td>
                                )
                              )}
                            </tr>
                          ))
                        : null}
                    </Fragment>
                  );
                })}
              </tbody>
            ))}
            {/* A header row over nothing reads as a failed query rather than as
              a filter the reader set a moment ago. */}
            {drawn.length === 0 ? (
              <tbody>
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-3 py-4 text-center text-(--brand-text-muted)"
                  >
                    {rows.length === 0
                      ? 'No rows match these filters.'
                      : 'No treatment reports the selected parameters.'}
                  </td>
                </tr>
              </tbody>
            ) : null}
          </table>
        </div>
        {clipped ? (
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute inset-y-px right-px w-10 rounded-r-[3px]',
              'bg-gradient-to-l from-(--brand-surface) to-transparent'
            )}
          />
        ) : null}
      </div>
      {drawn.length > PAGE_ROWS || silent > 0 ? (
        <div
          className={cn(
            'flex flex-wrap items-center gap-x-3 gap-y-1 pt-2',
            'font-mono text-[10.5px] tracking-[0.04em] text-(--brand-text-muted)'
          )}
        >
          {drawn.length > PAGE_ROWS ? (
            <span>
              {shownCount} of {drawn.length} {parameters ? 'treatments' : 'rows'}
            </span>
          ) : null}
          {shownCount < drawn.length ? (
            <>
              <button
                type="button"
                className={MORE_CLASSES}
                onClick={() => setLimit(limit + PAGE_ROWS)}
              >
                Show {Math.min(PAGE_ROWS, drawn.length - shownCount)} more
              </button>
              <button type="button" className={MORE_CLASSES} onClick={() => setLimit(drawn.length)}>
                Show all
              </button>
            </>
          ) : null}
          {limit > PAGE_ROWS && drawn.length > PAGE_ROWS ? (
            <button type="button" className={MORE_CLASSES} onClick={() => setLimit(PAGE_ROWS)}>
              Show fewer
            </button>
          ) : null}
          {silent > 0 ? (
            <span>
              {silent} more {silent === 1 ? 'treatment reports' : 'treatments report'} none of the selected
              parameters, not shown
            </span>
          ) : null}
        </div>
      ) : null}
      {/* Subset cuts under the arms they belong to, closed until asked for:
          open, they outnumbered the main values the question was about. */}
      {table.subgroups ? (
        <details className="pt-2">
          <summary className={cn(MORE_CLASSES, 'mb-2 w-fit cursor-pointer')}>
            Subgroups ({table.subgroups.columns.filter((c) => !table.columns.some((m) => m.key === c.key)).length})
          </summary>
          <TurnTable table={table.subgroups} cancerType={cancerType} marker={false} />
        </details>
      ) : null}
      {chart ? <TurnCharts chart={chart} /> : null}
      {efficacyLink ? (
        <div className="flex items-baseline gap-2 pt-1.5">
          <Link
            href={efficacyLink.href}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'inline-flex items-center gap-1 font-mono text-[10px] tracking-[0.05em]',
              'text-(--brand-text-muted) no-underline transition hover:text-(--brand-primary)'
            )}
          >
            Open in {efficacyLink.title}
            <ArrowUpRight className="h-3 w-3" />
          </Link>
          {/* The hub applies no size budget, so it legitimately shows rows this
              result was capped before reaching. Said out loud rather than left
              for the reader to discover as a discrepancy. */}
          {efficacyLink.showsMore ? (
            <span className="font-mono text-[10px] text-(--brand-text-muted)">
              shows the full set
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
