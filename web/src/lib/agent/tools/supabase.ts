import { tool } from 'ai';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/service';
import { getDbCancerType } from '@/lib/api';
import { NCT_ID_PATTERN } from '@/lib/constants';
import { PHASE_MAP, STATUS_MAP } from '@/lib/clinical-trials-enums';
import { DATA_TOOL_NAMES } from './names';
import { answerCounts } from '../result-table';
import { toTurnTable } from '../turn-table';
import { runTool } from './logging';
import { withTimeoutRetry } from './retry-timeout';
import { MIN_RESULT_CHARS, type TurnState } from './turn';
import {
  AGENT_TABLES,
  ARM_OUTCOME_FAMILIES,
  HEME_TABLE_NAMES,
  applyCancerScope,
  applyNamedFilter,
  applyOrder,
  applyTrialKeys,
  describeTables,
  embedFor,
  projectionColumns,
  projectionFor,
  supportedFilters,
  tablesFor,
  viaFilters,
  FUNDING_VALUES,
  TRIAL_OUTCOMES_ENDPOINTS,
  explainUnknownColumn,
  type AgentColumn,
  type AgentTable,
  type FilterName,
} from './schema';

/** PostgREST code for "column does not exist". */
const UNDEFINED_COLUMN = '42703';

/**
 * A filtered sweep has to come back whole, or the model reports a sample as if
 * it were the population: 184 Phase 3 cutaneous melanoma trials read through a
 * 25-row window looked like 9 active ones when there are 53.
 *
 * Row count alone is the wrong guard, because a row costs anywhere from 370
 * bytes (`news_feed`) to 650 (`clinical_trials`, which carries free text). The
 * size budget is what actually bounds the tool result; the row cap only stops
 * an unfiltered table scan from starting.
 */
const MAX_ROWS = 500;
const DEFAULT_ROWS = 25;
/**
 * Bounds `nctIds`, not the rows a filtered query can return - 1,134 Phase 1
 * cutaneous melanoma trials measured against `clinical_trials` is exactly why
 * a phase-scoped question has to filter `trial_outcomes` directly instead of
 * handing this cap a trial set of that size.
 */
const MAX_TRIAL_KEYS = 100;
/** Matches the five endpoints the answer table draws at once. */
const MAX_ASKED_COLUMNS = 5;
/**
 * ~48k tokens of JSON, measured. The Phase 1 cutaneous melanoma
 * `trial_outcomes` sweep this branch was built for - 189 rows through the
 * `!inner` join, `detailed`, after `dropEmpty` - measures 92,934 chars, 71%
 * of this budget. That is the headline case, not a worst case with room to
 * spare.
 */
export const MAX_RESULT_CHARS = 130_000;

/**
 * Reduce each intervention to the drug and what kind of thing it is.
 *
 * `clinical_trials.interventions` carries the sponsor's prose alongside the
 * name. Measured over the 53 Phase 3 active cutaneous melanoma trials, the
 * column is 15,718 tokens, of which 12,594 are `description`, `otherNames` and
 * `armGroupLabels`. Name and type are what answer "which treatments"; the prose
 * is read once and then re-sent on every later step of the turn. Rows from
 * tables that do not project the column pass through untouched.
 */
function compactInterventions(rows: unknown[]): unknown[] {
  return rows.map((row) => {
    if (typeof row !== 'object' || row === null) return row;
    const { interventions } = row as { interventions?: unknown };
    if (!Array.isArray(interventions)) return row;
    return {
      ...row,
      interventions: interventions.map((entry) => {
        const { name, type } = entry as { name?: unknown; type?: unknown };
        return { name, type };
      }),
    };
  });
}

/**
 * Lift embeds onto the row itself.
 *
 * PostgREST returns an embed as a nested object - `{ clinical_trials: {
 * phases, lead_sponsor_class, trial_landscape: { biomarker } } }` - which
 * `result-table.ts` would otherwise render as `JSON.stringify` output instead
 * of cells. Each level is lifted in turn, so a fact two joins away lands on the
 * row like any other column.
 *
 * The extraction prompt tags a biomarker only when a trial requires one, so a
 * curated landscape row with no tag is an all-comer trial and says so. A trial
 * with no landscape row is uncurated, and gets no biomarker at all - "all
 * comers" is a finding, not a default.
 */
const EMBEDS = ['clinical_trials', 'trial_landscape'] as const;
export const ALL_COMERS = 'All comers';

function flattenRow(row: Record<string, unknown>, curated: boolean): Record<string, unknown> {
  let next: Record<string, unknown> = { ...row };
  if (curated && 'biomarker' in next && next.biomarker == null) next.biomarker = ALL_COMERS;
  for (const name of EMBEDS) {
    if (!(name in next)) continue;
    const { [name]: embedded, ...rest } = next;
    next = rest;
    if (typeof embedded === 'object' && embedded !== null && !Array.isArray(embedded)) {
      next = { ...next, ...flattenRow(embedded as Record<string, unknown>, name === 'trial_landscape') };
    }
  }
  return next;
}

function flattenEmbeds(rows: unknown[], table: AgentTable): unknown[] {
  return rows.map((row) =>
    typeof row === 'object' && row !== null
      ? flattenRow(row as Record<string, unknown>, table === 'trial_landscape')
      : row,
  );
}

/**
 * Put each narrowed family back under `values`. PostgREST returns a
 * `values->family` path as a top-level key, so without this a narrowed row
 * would have a different shape from an un-narrowed one. A family the row never
 * reported comes back null and is left out, as it is from a whole `values`.
 */
function nestFamilies(rows: unknown[], families: readonly string[]): unknown[] {
  return rows.map((row) => {
    const rest = { ...(row as Record<string, unknown>) };
    const values: Record<string, unknown> = {};
    for (const family of families) {
      if (rest[family] != null) values[family] = rest[family];
      delete rest[family];
    }
    return { ...rest, values };
  });
}

/**
 * Drop keys that carry no information, so a wide projection sends only the
 * columns a row actually populated. `trial_outcomes`' 198-column `detailed`
 * projection measures ~15.7 populated keys per row once this runs - what
 * makes that width affordable within `MAX_RESULT_CHARS`.
 *
 * `0` and `false` are real findings, not absence, so only the loader's own
 * not-found spellings are treated as empty.
 *
 * A null named by the row's own `is_nr` is the exception: that column is not
 * empty, it is *not reached*, and the null is the only place the marker has to
 * land. Dropping it left both the model and the rendered table reading "no DoR
 * data" where the truth was "DoR not reached" - the opposite clinical claim.
 */
const EMPTY_STRINGS = new Set(['', 'N/A', 'Not found']);

/** Column names this row marks as censored rather than missing. */
function censoredColumns(row: Record<string, unknown>): readonly unknown[] {
  const notReached = row.is_nr;
  return Array.isArray(notReached) ? notReached : [];
}

export function dropEmpty(rows: unknown[]): unknown[] {
  return rows.map((row) => {
    if (typeof row !== 'object' || row === null) return row;
    const censored = censoredColumns(row as Record<string, unknown>);
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row as Record<string, unknown>)) {
      if ((value === null || value === undefined) && censored.includes(key)) {
        out[key] = null;
        continue;
      }
      if (value === null || value === undefined) continue;
      if (typeof value === 'string' && EMPTY_STRINGS.has(value)) continue;
      if (Array.isArray(value) && value.length === 0) continue;
      out[key] = value;
    }
    return out;
  });
}

/**
 * Drop rows from the tail until the payload fits the budget. Returns the kept
 * rows and whether anything was dropped, so the caller can say so out loud.
 *
 * The tail is deterministic because every query is ordered (`applyOrder`), so
 * two identical calls trim the same rows. Never below one row: an empty result
 * would read as "no rows matched", a claim about the database rather than
 * about the size of a row.
 */
export function fitToBudget<T>(
  rows: T[],
  limitChars: number = MAX_RESULT_CHARS,
): { kept: T[]; droppedForSize: boolean } {
  if (JSON.stringify(rows).length <= limitChars) {
    return { kept: rows, droppedForSize: false };
  }
  let kept = rows;
  while (kept.length > 1 && JSON.stringify(kept).length > limitChars) {
    kept = kept.slice(0, Math.floor(kept.length * 0.8));
  }
  return { kept, droppedForSize: true };
}

/**
 * Which of the requested trials no row carried.
 *
 * `coverage` measured the table, not the request: 53 NCT numbers asked of
 * `trial_landscape` came back as 48 rows and `complete: true`, which is true of
 * the table and false of the question. The model then answered for 48 without
 * knowing five had been asked about. Since `trial_landscape` is curated by hand
 * and lags the daily trial sync, that gap widens on its own.
 *
 * The array-keyed table (`news_feed.nct_ids`) carries several trials per row,
 * so a key counts as present if any row's array holds it.
 */
export function missingTrialKeys(
  rows: readonly unknown[],
  key: AgentColumn,
  requested: readonly string[],
): string[] {
  const present = new Set<string>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue;
    const value = (row as Record<string, unknown>)[key.column];
    if (key.kind === 'array') {
      if (Array.isArray(value)) for (const entry of value) if (typeof entry === 'string') present.add(entry);
    } else if (typeof value === 'string') {
      present.add(value);
    }
  }
  return requested.filter((id) => !present.has(id));
}

/** The two PostgREST filters `families` narrows rows with. */
interface FamilyFilterable<Q> {
  not(column: string, operator: string, value: unknown): Q;
  or(filters: string): Q;
}

export interface AgentToolContext {
  userId: string;
  /** Dashboard slug, e.g. `cutaneous-melanoma`. Validated by the caller. */
  cancerSlug: string;
  /** Present only once a chat has been persisted. */
  sessionId?: string;
  /** Per-request ID tying every tool log line to one chat session row. */
  traceId: string;
  /** Budget and evidence shared by every tool call in this turn. */
  turn: TurnState;
}

const PHASE_VALUES = Object.keys(PHASE_MAP) as [string, ...string[]];

/** What a saved finding is about: one value per kind of row the data tools return. */
export const FINDING_TYPES = ['trial', 'outcome', 'landscape', 'news', 'other'] as const;
const STATUS_VALUES = Object.keys(STATUS_MAP) as [string, ...string[]];

/** Heme sessions only, so a melanoma session's tool schema stays exactly as it was. */
const FAMILIES_INPUT = {
  families: z
    .array(z.enum(ARM_OUTCOME_FAMILIES))
    .min(1)
    .optional()
    .describe(
      'arm_outcomes: the value families the question is about; the others are left out of ' +
        '`values`. Defaults to every family. outcome_fields: only the definitions of fields in these families.',
    ),
};

export function buildSupabaseTools({ userId, cancerSlug, sessionId, traceId, turn }: AgentToolContext) {
  const dbCancerType = getDbCancerType(cancerSlug);
  const tables = tablesFor(dbCancerType);
  const heme = tables.includes('arm_outcomes');

  return {
    query_proprietary_data: tool({
      description:
        "Query Bionocular's own oncology database. This is the only source of data available - " +
        'there is no live registry or literature lookup. Every query is automatically restricted ' +
        `to the dashboard's cancer type, so do not ask for one.\n\nTables:\n${describeTables(tables)}\n` +
        'This list is the answer to "what data do you have": give it without querying each table, ' +
        'or with one query if the user wants an example.\n\n' +
        'Filters are named parameters, not column expressions; one marked "via clinical_trials" ' +
          'above joins through the trial registry instead of reading a column on that table, so it ' +
          'excludes rows with no nct_id - `coverage.viaJoin` reports how many that excluded.\n\n' +
        `Returns at most ${MAX_ROWS} rows, and every result carries a coverage report: ` +
        '`matched` is how many rows exist in total, `returned` is how many you got, and ' +
        '`complete` says whether you are looking at all of them. When `complete` is false, ' +
        'either re-run with a higher `limit` or narrow the filters - and never describe a ' +
        'partial result as if it were the full set. To sweep a whole filtered set in one ' +
        `call, ask for limit ${MAX_ROWS} with at least one filter: unfiltered, a read returns ` +
        `the first ${DEFAULT_ROWS} rows whatever the limit. The whole turn shares one ` +
        'result budget; once it is spent, further calls return coverage counts but no rows.',
      inputSchema: z.object({
        table: z.enum(tables),
        nctIds: z
          .array(z.string().regex(NCT_ID_PATTERN, 'must be an NCT number, e.g. NCT00006368'))
          .min(1)
          .max(MAX_TRIAL_KEYS)
          .optional()
          .describe(
            'Restrict to these trials. Pass the whole set at once - this is how you enrich a ' +
              'result from another table (e.g. the NCT numbers of every Phase 3 trial) without ' +
              'reading a table end to end.',
          ),
        sponsor: z.string().min(2).optional().describe('Substring match on the sponsor name.'),
        phase: z
          .enum(PHASE_VALUES)
          .optional()
          .describe('Direct on clinical_trials; resolved via the join named above on the other tables that support it.'),
        status: z
          .array(z.enum(STATUS_VALUES))
          .min(1)
          .optional()
          .describe(
            'Direct on clinical_trials; resolved via the join named above on the other tables ' +
              'that support it. Recruitment status; several values match any of them. Trials ' +
              'still under way are RECRUITING, ACTIVE_NOT_RECRUITING, NOT_YET_RECRUITING and ' +
              'ENROLLING_BY_INVITATION.',
          ),
        drug: z
          .string()
          .min(2)
          .optional()
          .describe('Substring match on the treatment or arm name for this table (on news_feed, the headline).'),
        biomarker: z
          .string()
          .min(2)
          .optional()
          .describe('Substring match on the curated biomarker label, e.g. BRAF, PD-L1.'),
        funding: z
          .enum(FUNDING_VALUES)
          .optional()
          .describe(
            'Who sponsors the trial, as the registry classes it. Not the same as `sponsor`, ' +
              'which matches the sponsor\'s name as a substring - asking for sponsor "industry" ' +
              'matches nothing. `industry` is lead_sponsor_class INDUSTRY; `non-industry` is ' +
              'every other class (NIH, NETWORK, OTHER_GOV, FED, OTHER). Direct on ' +
              'clinical_trials; resolved via the join named above on the other tables.',
          ),
        detail: z
          .enum(['concise', 'detailed'])
          .optional()
          .describe(
            '`concise` (default) carries the columns an answer is usually built from; ' +
              "`detailed` is the table's full column set - on trial_outcomes, every efficacy " +
              'and safety endpoint.',
          ),
        endpoints: z
          .enum(['efficacy', 'safety', 'both'])
          .optional()
          .describe(
            'Which half of trial_outcomes the question is about; the other half is left out. ' +
              'Defaults to `both`. No effect on the other tables.',
          ),
        columns: z
          .array(z.string())
          .min(1)
          .max(MAX_ASKED_COLUMNS)
          .optional()
          .describe(
            'trial_outcomes only: the endpoint columns the question names, in the order it names ' +
              'them (e.g. `median_pfs`, `grade_3_plus_teae_pct`). The interface draws these first, ' +
              'and draws the same adverse-event measures under AE, TEAE and TRAE when the named ' +
              'class is missing on most arms. Always selected, whatever `detail` says.',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_ROWS)
          .default(DEFAULT_ROWS)
          .describe(`Raise toward ${MAX_ROWS} when the user asks for a complete set.`),
        // Typed as always present: a melanoma session's schema has no
        // `families`, so the field is simply undefined there.
      })
        // Not offered in a heme session: they narrow trial_outcomes only, and
        // the model reached for them on arm_outcomes and was refused. Typed as
        // always present, like `families`.
        .omit(heme ? ({ endpoints: true, columns: true } as Record<never, true>) : {})
        .extend(heme ? FAMILIES_INPUT : ({} as typeof FAMILIES_INPUT)),
      execute: async (args) =>
        runTool('query_proprietary_data', { traceId, turn }, args, async () => {
        const {
          table, nctIds, sponsor, phase, status, drug, funding, biomarker, detail, endpoints, columns, families, limit,
        } = args;
        const spec = AGENT_TABLES[table];

        if (nctIds && !spec.trialKey) {
          return {
            ok: false as const,
            reason: 'unsupported_filter' as const,
            table,
            filter: 'nctIds',
            supportedFilters: supportedFilters(table),
            hint: `\`${table}\` is not keyed by trial, so it cannot be filtered by NCT number. Query it without \`nctIds\`.`,
          };
        }

        // Each narrows one outcome shape; on another table it would narrow
        // nothing and read as if it had.
        const misplaced =
          families !== undefined && table !== 'arm_outcomes' && table !== 'outcome_fields'
            ? 'families'
            : HEME_TABLE_NAMES.includes(table)
              ? columns !== undefined
                ? 'columns'
                : endpoints !== undefined
                  ? 'endpoints'
                  : null
              : null;
        if (misplaced) {
          return {
            ok: false as const,
            reason: 'unsupported_filter' as const,
            table,
            filter: misplaced,
            supportedFilters: supportedFilters(table),
            hint:
              misplaced === 'families'
                ? `\`families\` narrows arm_outcomes and outcome_fields only. Query \`${table}\` without it.`
                : `\`${misplaced}\` applies to trial_outcomes only. On arm_outcomes, narrow \`values\` with \`families\` instead.`,
          };
        }

        // Checked here rather than as a schema enum: the enum is ~250 names,
        // re-sent with the tool definition on every step of every turn.
        // One guessed name does not sink the read: the known columns are read
        // and each guess comes back explained. Only an all-guess list refuses.
        const unknownColumns = (columns ?? []).filter((key) => !TRIAL_OUTCOMES_ENDPOINTS.has(key));
        const readColumns = columns?.filter((key) => TRIAL_OUTCOMES_ENDPOINTS.has(key));
        if (unknownColumns.length > 0 && !readColumns?.length) {
          return {
            ok: false as const,
            reason: 'unknown_column' as const,
            table,
            unknownColumns,
            hint: unknownColumns.map(explainUnknownColumn).join(' '),
          };
        }
        const unreadColumns =
          unknownColumns.length > 0
            ? { unreadColumns: unknownColumns, unreadHint: `Not read: ${unknownColumns.map(explainUnknownColumn).join(' ')}` }
            : {};

        // Cancer scope is applied to every query, so on its own it narrows
        // nothing the caller chose. Without a second predicate a raised limit is
        // a table read: 500 unfiltered `trial_landscape` rows measured 48k
        // tokens and carried 3 that mattered. `families` and trial_outcomes
        // `columns` narrow rows too: only rows reporting what was asked are read
        // (see below), which is what fits a whole-cancer read.
        const reportedColumns = table === 'trial_outcomes' ? readColumns : undefined;
        const narrowed = [nctIds, sponsor, phase, status, drug, funding, biomarker, families, reportedColumns].some(
          (f) => f !== undefined,
        );
        const familiesHint =
          table === 'arm_outcomes'
            ? ' On arm_outcomes, pass `families` (or fewer of them) to keep only the rows and values the question needs.'
            : '';
        // An unfiltered read gets the default window whatever limit was asked:
        // refused, the model split the same read across phases or funding and
        // spent more calls on it.
        const clamped = !narrowed && limit > DEFAULT_ROWS && !spec.wholeRead;
        // A small reference table is always read whole (see `wholeRead`).
        const rowLimit = spec.wholeRead ? MAX_ROWS : clamped ? DEFAULT_ROWS : limit;

        const supabase = createServiceClient();

        // Resolved before the select is built, not during the filter loop
        // below: the `!inner` embed lives in the select string, and by the
        // time the loop runs which filters are active it is already too late
        // to change what was asked for.
        const requested = (
          [
            ['sponsor', sponsor],
            ['phase', phase],
            ['status', status],
            ['drug', drug],
            ['funding', funding],
            ['biomarker', biomarker],
          ] as const
        )
          .filter(([, v]) => v !== undefined)
          .map(([name]) => name);
        const activeVia = viaFilters(table, requested);
        const select =
          projectionFor(table, detail ?? 'concise', endpoints ?? 'both', readColumns, families) +
          embedFor(table, activeVia);

        let query = supabase.from(table).select(select, { count: 'exact' }).limit(rowLimit);

        query = applyOrder(query, table);
        query = applyCancerScope(query, table, dbCancerType);
        if (nctIds) query = applyTrialKeys(query, table, nctIds);
        // A row reporting none of the selected families would come back as
        // identity columns alone - across a whole cancer type that is most of
        // the result budget, measured.
        const reportingFamilies = <Q extends FamilyFilterable<Q>>(q: Q): Q =>
          !families
            ? q
            : families.length === 1
              ? q.not(`values->${families[0]}`, 'is', null)
              : q.or(families.map((f) => `values->${f}.not.is.null`).join(','));
        // The field dictionary carries its family as a plain column.
        query = table === 'outcome_fields' && families ? query.in('family', families) : reportingFamilies(query);
        // A not-reached or "<" value is stored as null and named in `is_nr` /
        // `is_lt`, so those rows report the column too.
        if (reportedColumns) {
          query = query.or(
            reportedColumns.flatMap((c) => [`${c}.not.is.null`, `is_nr.cs.{${c}}`, `is_lt.cs.{${c}}`]).join(','),
          );
        }

        const named: Array<[FilterName, string | readonly string[] | undefined]> = [
          ['sponsor', sponsor],
          ['phase', phase],
          ['status', status],
          ['drug', drug],
          ['funding', funding],
          ['biomarker', biomarker],
        ];
        const applied: Record<string, string | readonly string[]> = {};
        for (const [name, value] of named) {
          if (value === undefined) continue;
          const next = applyNamedFilter(query, table, name, value);
          if (!next) {
            return {
              ok: false as const,
              reason: 'unsupported_filter' as const,
              table,
              filter: name,
              supportedFilters: supportedFilters(table),
              hint: `\`${table}\` has no ${name} column. Try a table that does, or drop the filter.`,
            };
          }
          query = next;
          applied[name] = value;
        }

        const { data, error, count } = await withTimeoutRetry(() => query);

        if (error) {
          console.error('query_proprietary_data failed', { table, code: error.code, message: error.message });
          return {
            ok: false as const,
            reason: error.code === UNDEFINED_COLUMN ? ('unknown_column' as const) : ('query_failed' as const),
            table,
            message: error.message,
            availableColumns: projectionColumns(table),
          };
        }

        // One extra HEAD request, issued only when a via-filter fired: how
        // many in-scope rows the `!inner` join above silently dropped for
        // having no nct_id, so the result can say so instead of reading as a
        // clean phase/status match. A failed count is logged and swallowed -
        // a missing caveat number is better than failing the whole call.
        let viaJoin: { table: 'clinical_trials'; unlinked?: number; hint: string } | undefined;
        if (activeVia.length > 0 && spec.trialKey) {
          const trialKeyColumn = spec.trialKey.column;
          let unlinkedQuery = supabase
            .from(table)
            .select(trialKeyColumn, { count: 'exact', head: true });
          unlinkedQuery = applyCancerScope(unlinkedQuery, table, dbCancerType);
          // Counted over the same rows the result was drawn from.
          unlinkedQuery = reportingFamilies(unlinkedQuery);
          const { count: unlinkedCount, error: unlinkedError } = await unlinkedQuery.is(trialKeyColumn, null);
          if (unlinkedError) {
            console.error('query_proprietary_data via-join count failed', {
              table,
              code: unlinkedError.code,
              message: unlinkedError.message,
            });
          }
          const unlinked = unlinkedError ? undefined : (unlinkedCount ?? undefined);
          // Names the filters that actually fired rather than a fixed
          // "phase or status": a funding-scoped result would otherwise claim
          // the exclusion was about a filter the caller never asked for.
          const byName =
            activeVia.length === 1
              ? activeVia[0]
              : `${activeVia.slice(0, -1).join(', ')} or ${activeVia[activeVia.length - 1]}`;
          viaJoin = {
            table: 'clinical_trials',
            ...(unlinked !== undefined ? { unlinked } : {}),
            hint:
              'Every row returned here carries an nct_id - the registry join requires one. ' +
              'Separately, ' +
              (unlinked !== undefined ? `${unlinked} rows in scope` : 'other rows in scope') +
              ` have no nct_id at all and cannot be filtered by ${byName}, so they are ` +
              'excluded from this result: that is a linkage gap, not evidence that they fail the ' +
              'filter.',
          };
        }

        // Trimmed before the size budget runs, so the budget measures what the
        // model will actually be sent. The per-call cap and what is left of the
        // turn's budget both apply; whichever is tighter names the truncation.
        const nested = families && table === 'arm_outcomes' ? nestFamilies(data ?? [], families) : (data ?? []);
        const fetched = dropEmpty(compactInterventions(flattenEmbeds(nested, table)));
        const matched = count ?? fetched.length;
        const remaining = turn.remainingChars();

        // The turn has spent its budget: the counts still go back so the
        // model can report what matched, but no rows do.
        if (remaining < MIN_RESULT_CHARS && fetched.length > 0) {
          return {
            ok: false as const,
            reason: 'turn_budget_exhausted' as const,
            table,
            appliedFilters: { ...applied, ...(nctIds ? { nctIds } : {}) },
            coverage: {
              returned: 0,
              matched,
              complete: false,
              cancerType: dbCancerType,
              truncatedBy: 'turn_budget' as const,
            },
            hint:
              `${matched} rows matched but this turn's result budget is spent, so none were returned. ` +
              'Answer from the results already in this conversation and say this query could not be read.',
          };
        }

        const limitChars = Math.min(MAX_RESULT_CHARS, remaining);
        const { kept: rows, droppedForSize } = fitToBudget(fetched, limitChars);
        const truncatedBy = !droppedForSize
          ? clamped
            ? ('unfiltered' as const)
            : ('limit' as const)
          : remaining < MAX_RESULT_CHARS
            ? ('turn_budget' as const)
            : ('size' as const);
        const complete = rows.length === matched;
        const coverage = {
          returned: rows.length,
          matched,
          complete,
          cancerType: dbCancerType,
          ...(viaJoin ? { viaJoin } : {}),
          ...(complete
            ? {}
            : {
                truncatedBy,
                hint:
                  truncatedBy === 'turn_budget'
                    ? `Only ${rows.length} of ${matched} rows fit in what remains of this turn's result budget. Answer from what you have and say the result is partial; a narrower query may fit.`
                    : truncatedBy === 'size'
                      ? `Only ${rows.length} of ${matched} rows fit in one result. Narrow the filters - do not present this as the full set.${familiesHint}`
                      : truncatedBy === 'unfiltered'
                        ? `With no filter, a read returns the first ${DEFAULT_ROWS} rows whatever the limit. Answer from this sample and the matched count, saying it is a sample; for a whole set, filter by ${supportedFilters(table).join(', ') || 'nctIds'}.${familiesHint}`
                      : `You asked for ${rowLimit} of ${matched} matching rows. Re-run with a higher limit (up to ${MAX_ROWS}) if the user wants all of them, and until then say the result is a sample.`,
              }),
          ...(nctIds ? { trialKeyColumn: spec.trialKey?.column } : {}),
          // Only once the result is whole: under truncation "absent from the
          // table" and "not returned yet" are the same shape, so naming one as
          // missing would be a guess.
          ...(nctIds && complete && spec.trialKey
            ? (() => {
                const missing = missingTrialKeys(rows, spec.trialKey, nctIds);
                return {
                  requested: nctIds.length,
                  ...(missing.length
                    ? {
                        missing,
                        hint:
                          `${missing.length} of the ${nctIds.length} trials you asked about have no row in ` +
                          `\`${table}\`. Report them as present but uncovered by this table - do not drop ` +
                          'them from the answer, and do not fill the gap from memory.',
                      }
                    : {}),
                };
              })()
            : {}),
          // The static caveat describes an ordinary query, where a returned row
          // may itself lack an nct_id. Under an active via-join that is no
          // longer possible - every returned row passed the `!inner` join - so
          // the caveat would be false about this result set, not merely
          // redundant with `viaJoin.hint`. Suppressed here rather than merged.
          ...(spec.caveat && !viaJoin ? { caveat: spec.caveat } : {}),
        };

        if (rows.length === 0) {
          return {
            ok: false as const,
            reason: 'no_rows' as const,
            table,
            appliedFilters: { ...applied, ...(nctIds ? { nctIds } : {}) },
            coverage,
            ...unreadColumns,
            hint: 'Report this absence to the user. Do not substitute knowledge from outside these results.',
          };
        }

        // Echoed so the table drawn from this result knows which columns were
        // asked for without pairing outputs back to their inputs.
        const askedColumns = readColumns && table === 'trial_outcomes' ? { askedColumns: readColumns } : {};
        // The answer's count sentence, counted from the table the reader will
        // see: the model's own tally of the rows drifted between runs.
        const drawn = table === 'trial_outcomes' ? toTurnTable([{ ok: true, table, ...askedColumns, rows }]) : null;
        const answered = drawn ? answerCounts(drawn) : null;
        const result = {
          ok: true as const,
          table,
          coverage: answered ? { ...coverage, answered } : coverage,
          ...askedColumns,
          ...unreadColumns,
          rows,
        };
        turn.spend(JSON.stringify(result).length);
        turn.recordEvidence(rows);
        return result;
        }),
    }),

    store_finding: tool({
      description:
        'Persist a research finding for the user. Call only when the user explicitly asks to ' +
        'save, bookmark, or remember something. Provide a concise title, a 1-3 sentence summary, ' +
        'the tool the finding came from, and the identifiers it rests on (NCT numbers, ' +
        'abstract or publication IDs) exactly as they appeared in that tool result - a ' +
        'citation no result in this conversation carried is refused.',
      inputSchema: z.object({
        // One value per kind of row the data tools can return; the old
        // `literature`/`compound`/`target` values named tools deleted long ago.
        findingType: z.enum(FINDING_TYPES),
        title: z.string().min(3).max(200),
        summary: z.string().min(10).max(2000),
        sourceTool: z.enum(DATA_TOOL_NAMES),
        citations: z.array(z.string().min(1)).max(50).default([]),
      }),
      execute: async (args) =>
        runTool('store_finding', { traceId, turn }, args, async () => {
        const { findingType, title, summary, sourceTool, citations } = args;
        // A finding is only as good as what it cites, so every citation has to
        // be an identifier a tool result actually carried this conversation.
        const uncited = citations.filter((c) => !turn.evidence.has(c));
        if (uncited.length > 0) {
          return {
            ok: false as const,
            reason: 'uncited_evidence' as const,
            uncited,
            hint: 'These identifiers appeared in no tool result. Cite only identifiers from results in this conversation, or save without them.',
          };
        }
        const supabase = createServiceClient();
        const { data, error } = await supabase
          .from('agent_findings')
          .insert({
            user_id: userId,
            session_id: sessionId ?? null,
            finding_type: findingType,
            title,
            summary,
            source_tool: sourceTool,
            citations,
          })
          .select('id')
          .single();

        if (error) {
          console.error('store_finding failed', { code: error.code, message: error.message });
          return { ok: false as const, reason: 'insert_failed' as const, message: error.message };
        }
        return { ok: true as const, id: data.id };
        }),
    }),
  };
}

export type SupabaseAgentTools = ReturnType<typeof buildSupabaseTools>;
export type { AgentTable };
