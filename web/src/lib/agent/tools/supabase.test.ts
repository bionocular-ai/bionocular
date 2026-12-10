import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createFakeSupabase, type FakeSupabase, type TableFixture } from './fake-supabase';
import {
  AGENT_TABLES,
  AGENT_TABLE_NAMES,
  applyNamedFilter,
  applyTrialKeys,
  classSiblings,
  companions,
  describeTables,
  embedFor,
  projectionColumns,
  projectionFor,
  viaFilters,
  type AgentTable,
  explainUnknownColumn,
} from './schema';
import { collectIdentifiers, createTurnState } from './turn';

let fake: FakeSupabase;

vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => fake,
}));

const { buildSupabaseTools, dropEmpty, fitToBudget, FINDING_TYPES, MAX_RESULT_CHARS, missingTrialKeys } =
  await import('./supabase');

/** Rows whose JSON serialises to exactly `chars` characters. */
function rowsOfSize(chars: number, count = 1) {
  const rows = Array.from({ length: count }, () => ({ t: '' }));
  const each = Math.floor((chars - JSON.stringify(rows).length) / count);
  for (const row of rows) row.t = 'x'.repeat(each);
  // Integer division leaves a remainder; put it on the first row so the total
  // lands on `chars` exactly, which is what makes the boundary test meaningful.
  rows[0].t += 'x'.repeat(chars - JSON.stringify(rows).length);
  return rows;
}

const REQUEST = {
  userId: 'user-1',
  cancerSlug: 'cutaneous-melanoma',
  traceId: 'trace-1',
};

/** A fresh turn per test: the duplicate-call guard is per turn. */
const CONTEXT = () => ({ ...REQUEST, turn: createTurnState() });

function toolsWith(fixtures: Record<string, TableFixture> = {}) {
  fake = createFakeSupabase(fixtures);
  return buildSupabaseTools(CONTEXT());
}

// The SDK passes execute a second argument none of these tools read.
const RUN_OPTIONS = { toolCallId: 'test-call', messages: [] };

const TRIAL_ROW = { nct_id: 'NCT00006368', brief_title: 'A melanoma trial' };

describe('query_proprietary_data', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('scopes approved_therapies by exact cancer type, so cutaneous never pulls in brain-metastasis rows', async () => {
    const tools = toolsWith({ approved_therapies: { rows: [{ treatment_name: 'Nivolumab', sheet_row: 4 }] } });

    await tools.query_proprietary_data.execute!({ table: 'approved_therapies', limit: 10 }, RUN_OPTIONS);

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'eq',
      column: 'cancer_type',
      value: 'Cutaneous Melanoma',
    });
  });

  // MAX_ROWS in supabase.ts; not exported.
  const MAX_ROWS = 500;

  it('reads a wholeRead table in full at the default limit', async () => {
    const tools = toolsWith({ approved_therapies: { rows: [{ treatment_name: 'Nivolumab', sheet_row: 4 }], count: 1 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'approved_therapies', limit: 25 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: true });
    expect(fake.queries[0].limit).toBe(MAX_ROWS);
  });

  it('does not refuse a raised limit on a wholeRead table', async () => {
    const tools = toolsWith({ approved_therapies: { rows: [{ treatment_name: 'Nivolumab', sheet_row: 4 }], count: 1 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'approved_therapies', limit: 500 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: true });
    expect(fake.queries).toHaveLength(1);
  });

  it('still applies named filters on a wholeRead table', async () => {
    const tools = toolsWith({ approved_therapies: { rows: [{ treatment_name: 'Nivolumab', sheet_row: 4 }], count: 1 } });

    await tools.query_proprietary_data.execute!(
      { table: 'approved_therapies', drug: 'nivolumab', limit: 5 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'ilike',
      column: 'treatment_name',
      value: '%nivolumab%',
    });
    expect(fake.queries[0].limit).toBe(MAX_ROWS);
  });

  it('reads km_curves in full at the default limit', async () => {
    const tools = toolsWith({ km_curves: { rows: [{ id: 'k1', nct_id: 'NCT01844505' }], count: 1 } });

    const result = await tools.query_proprietary_data.execute!({ table: 'km_curves', limit: 25 }, RUN_OPTIONS);

    expect(result).toMatchObject({ ok: true });
    expect(fake.queries[0].limit).toBe(MAX_ROWS);
  });

  it('does not refuse an unfiltered km_curves read above 25 rows', async () => {
    const tools = toolsWith({ km_curves: { rows: [{ id: 'k1', nct_id: 'NCT01844505' }], count: 1 } });

    const result = await tools.query_proprietary_data.execute!({ table: 'km_curves', limit: 500 }, RUN_OPTIONS);

    expect(result).toMatchObject({ ok: true });
    expect(result).not.toMatchObject({ reason: 'unfiltered_sweep' });
  });

  it('refuses nctIds on a table with no trial key, before any query', async () => {
    // applyTrialKeys used to return the query unchanged here, so the filter
    // vanished and every approval row came back as if it matched the trial.
    const tools = toolsWith({ approved_therapies: { rows: [{ treatment_name: 'Nivolumab' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'approved_therapies', nctIds: ['NCT00006368'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({
      ok: false,
      reason: 'unsupported_filter',
      table: 'approved_therapies',
      filter: 'nctIds',
    });
    expect(fake.queries).toHaveLength(0);
  });

  it('matches drug on approved_therapies against the regimen name', async () => {
    const tools = toolsWith({ approved_therapies: { rows: [{ treatment_name: 'Nivolumab' }] } });

    await tools.query_proprietary_data.execute!(
      { table: 'approved_therapies', drug: 'nivolumab', limit: 10 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'ilike',
      column: 'treatment_name',
      value: '%nivolumab%',
    });
  });

  it('scopes array cancer_type columns with contains, never eq', async () => {
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW], count: 42 } });

    await tools.query_proprietary_data.execute!({ table: 'clinical_trials', limit: 10 }, RUN_OPTIONS);

    const [query] = fake.queries;
    expect(query.filters).toContainEqual({
      operator: 'contains',
      column: 'cancer_type',
      value: ['Cutaneous Melanoma'],
    });
    // The exact shape of the bug this replaces: `.eq()` on a text[] column,
    // which PostgREST answers with `malformed array literal`.
    expect(query.filters.some((f) => f.column === 'cancer_type' && f.operator === 'eq')).toBe(false);
  });

  it('scopes the one scalar cancer_type column with eq', async () => {
    const tools = toolsWith({ km_curves: { rows: [{ id: 'k1' }] } });

    await tools.query_proprietary_data.execute!({ table: 'km_curves', limit: 10 }, RUN_OPTIONS);

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'eq',
      column: 'cancer_type',
      value: 'Cutaneous Melanoma',
    });
  });

  it('matches a trial through news_feed.nct_ids, which is an array', async () => {
    const tools = toolsWith({ news_feed: { rows: [{ url: 'https://example.test/a' }] } });

    await tools.query_proprietary_data.execute!(
      { table: 'news_feed', nctIds: ['NCT00006368'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'overlaps',
      column: 'nct_ids',
      value: ['NCT00006368'],
    });
  });

  it('projects the interventions column, so treatments need no second table', async () => {
    // The whole reason a phase-3 "which treatments" question used to fan out
    // into an unfiltered trial_landscape scan: this table could filter by phase
    // and status but its projection carried no treatment names.
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW] } });

    await tools.query_proprietary_data.execute!({ table: 'clinical_trials', limit: 10 }, RUN_OPTIONS);

    expect(fake.queries[0].projection).toContain('interventions');
  });

  it('keeps intervention names and types but drops the prose around them', async () => {
    // Measured over the 53 Phase 3 active cutaneous melanoma trials: the column
    // as stored is 15,718 tokens, of which 12,594 are `description` and
    // `otherNames`. "Which treatments" is answered by name and type alone.
    const tools = toolsWith({
      clinical_trials: {
        rows: [
          {
            nct_id: 'NCT03470922',
            interventions: [
              {
                name: 'Relatlimab',
                type: 'BIOLOGICAL',
                description: 'Specified dose on specified day',
                otherNames: ['BMS-986016'],
                armGroupLabels: ['Arm A: Relatlimab + Nivolumab'],
              },
            ],
          },
        ],
      },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', phase: 'PHASE3', limit: 500 },
      RUN_OPTIONS,
    );

    const [row] = (result as { rows: Array<{ interventions: unknown[] }> }).rows;
    expect(row.interventions).toEqual([{ name: 'Relatlimab', type: 'BIOLOGICAL' }]);
  });

  it('leaves rows from other tables untouched', async () => {
    const tools = toolsWith({
      trial_landscape: { rows: [{ nct_id: 'NCT03470922', treatment_name: 'Relatlimab + Nivolumab' }] },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', nctIds: ['NCT03470922'], limit: 10 },
      RUN_OPTIONS,
    );

    expect((result as { rows: unknown[] }).rows).toEqual([
      { nct_id: 'NCT03470922', treatment_name: 'Relatlimab + Nivolumab' },
    ]);
  });

  it('matches several trials in one query rather than one call per NCT', async () => {
    const tools = toolsWith({ trial_landscape: { rows: [{ nct_id: 'NCT00006368' }], count: 2 } });

    await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', nctIds: ['NCT00006368', 'NCT00084656'], limit: 500 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'in',
      column: 'nct_id',
      value: ['NCT00006368', 'NCT00084656'],
    });
  });

  it('matches several trials on news_feed, whose trial key is an array column', async () => {
    // `.in()` on a text[] column compares whole arrays; membership needs overlaps.
    const tools = toolsWith({ news_feed: { rows: [{ url: 'https://example.test/a' }] } });

    await tools.query_proprietary_data.execute!(
      { table: 'news_feed', nctIds: ['NCT00006368', 'NCT00084656'], limit: 500 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'overlaps',
      column: 'nct_ids',
      value: ['NCT00006368', 'NCT00084656'],
    });
  });

  it('reads an unfiltered large limit as the default window, saying so', async () => {
    // 500 unfiltered trial_landscape rows measured 48k tokens, of which 3 rows
    // were relevant. Refused instead, the model split the read across filters.
    const tools = toolsWith({ trial_landscape: { rows: [{ nct_id: 'NCT00006368' }], count: 2163 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', limit: 500 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].limit).toBe(25);
    expect(result).toMatchObject({ ok: true, coverage: { complete: false, truncatedBy: 'unfiltered' } });
    expect((result as { coverage: { hint: string } }).coverage.hint).toMatch(/first 25 rows whatever the limit/);
  });

  it('counts trial_outcomes columns as a filter: rows reporting one, not reached or "<" included', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ id: 'o1', nct_id: 'NCT00000001' }], count: 54 } });

    await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', columns: ['median_dor', 'orr'], limit: 500 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].limit).toBe(500);
    expect(fake.queries[0].filters).toContainEqual({
      operator: 'or',
      column: '',
      value:
        'median_dor.not.is.null,is_nr.cs.{median_dor},is_lt.cs.{median_dor},' +
        'orr.not.is.null,is_nr.cs.{orr},is_lt.cs.{orr}',
    });
  });

  it('allows a large limit once a filter narrows the query', async () => {
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW], count: 53 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', phase: 'PHASE3', limit: 500 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: true });
  });

  it('allows an unfiltered browse at the default limit, so "what exists" still works', async () => {
    const tools = toolsWith({ trial_landscape: { rows: [{ nct_id: 'NCT00006368' }], count: 2163 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', limit: 25 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: true });
  });

  it('selects an explicit projection, never *', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ id: 'o1' }] } });

    await tools.query_proprietary_data.execute!({ table: 'trial_outcomes', limit: 10 }, RUN_OPTIONS);

    const { projection } = fake.queries[0];
    expect(projection).not.toBe('*');
    expect(projection).toContain('nct_id');
    expect(projection.split(',').length).toBeLessThan(40);
  });

  it('returns the condition strings each cancer_type bucket was derived from', async () => {
    // cancer_type is derived from the trial's own conditions, so the evidence is
    // the sponsor's wording. Without it the model can only assert our tag. It
    // costs 8.3% of a 53-row sweep, so it moved behind `detailed` rather than
    // being dropped - a question about our tagging asks for it explicitly.
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW] } });

    await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', detail: 'detailed', limit: 10 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].projection).toContain('cancer_type_evidence');
  });

  it('projects only the columns an answer is built from unless asked for more', async () => {
    // 16 columns on every call measured 15,492 tokens over 53 trials via
    // `count_tokens` (compact JSON, interventions trimmed); the seven an answer is
    // actually made of measure 7,743. The difference was re-sent on every later
    // step of the turn.
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW] } });

    await tools.query_proprietary_data.execute!({ table: 'clinical_trials', limit: 10 }, RUN_OPTIONS);

    const columns = fake.queries[0].projection.split(',').map((c) => c.trim());
    expect(columns).toEqual([
      'nct_id',
      'acronym',
      'brief_title',
      'overall_status',
      'phases',
      'lead_sponsor_name',
      'lead_sponsor_class',
      'enrollment_count',
      'primary_completion_date',
      'primary_purpose',
      'is_basket',
      'interventions',
      // The curated facts every answer states, joined rather than projected.
      'trial_landscape(biomarker',
      'line_of_therapy)',
    ]);
  });

  it('keeps the filter columns that still vary in the result', async () => {
    // `phases` and `overall_status` are filters, but neither predicate is an
    // equality: 10 of 53 Phase 3 trials are PHASE2/PHASE3, and the status filter
    // admits four values. `cancer_type` is pinned to one value, so it goes.
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW] } });

    await tools.query_proprietary_data.execute!({ table: 'clinical_trials', limit: 10 }, RUN_OPTIONS);

    const { projection } = fake.queries[0];
    expect(projection).toContain('phases');
    expect(projection).toContain('overall_status');
    expect(projection).not.toContain('cancer_type');
    expect(projection).not.toContain('study_type');
  });

  it('falls back to the full projection for a table with no concise form', async () => {
    const tools = toolsWith({ km_curves: { rows: [{ id: 'k1' }] } });

    await tools.query_proprietary_data.execute!({ table: 'km_curves', limit: 10 }, RUN_OPTIONS);
    await tools.query_proprietary_data.execute!(
      { table: 'km_curves', detail: 'detailed', limit: 10 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].projection).toBe(fake.queries[1].projection);
  });

  it('reports rows with a coverage count of everything that matched', async () => {
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW], count: 3701 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({
      ok: true,
      coverage: { returned: 1, matched: 3701, cancerType: 'Cutaneous Melanoma' },
    });
  });

  it('marks a result incomplete when the limit cut it short', async () => {
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW], count: 184 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', phase: 'PHASE3', limit: 1 },
      RUN_OPTIONS,
    );

    const { coverage } = result as { coverage: { complete: boolean; truncatedBy: string; hint: string } };
    expect(coverage.complete).toBe(false);
    expect(coverage.truncatedBy).toBe('limit');
    expect(coverage.hint).toMatch(/higher limit/i);
  });

  it('marks a result complete when every matching row came back', async () => {
    const rows = Array.from({ length: 53 }, (_, i) => ({ ...TRIAL_ROW, nct_id: `NCT0000000${i}` }));
    const tools = toolsWith({ clinical_trials: { rows, count: 53 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', phase: 'PHASE3', limit: 500 },
      RUN_OPTIONS,
    );

    const { coverage } = result as { coverage: { complete: boolean; truncatedBy?: string } };
    expect(coverage).toMatchObject({ returned: 53, matched: 53, complete: true });
    expect(coverage.truncatedBy).toBeUndefined();
  });

  it('reports which requested trials had no row, so an absence is not read as completeness', async () => {
    // 53 Phase 3 trials asked of `trial_landscape` came back as 48 rows and
    // `complete: true` - true of the table, false of the question. The five
    // uncurated trials were silently dropped from the answer.
    const tools = toolsWith({
      trial_landscape: { rows: [{ nct_id: 'NCT00006368' }, { nct_id: 'NCT00084656' }], count: 2 },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', nctIds: ['NCT00006368', 'NCT00084656', 'NCT00096083'], limit: 500 },
      RUN_OPTIONS,
    );

    const { coverage } = result as {
      coverage: { complete: boolean; requested: number; missing: string[]; hint: string };
    };
    expect(coverage.complete).toBe(true);
    expect(coverage.requested).toBe(3);
    expect(coverage.missing).toEqual(['NCT00096083']);
    expect(coverage.hint).toMatch(/no row/i);
  });

  it('says nothing about missing trials when the result was cut short', async () => {
    // Under truncation "absent from the table" and "not returned yet" are the
    // same shape, so naming one as missing would be a guess.
    const tools = toolsWith({ trial_landscape: { rows: [{ nct_id: 'NCT00006368' }], count: 2 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', nctIds: ['NCT00006368', 'NCT00084656'], limit: 1 },
      RUN_OPTIONS,
    );

    const { coverage } = result as { coverage: { complete: boolean; missing?: string[] } };
    expect(coverage.complete).toBe(false);
    expect(coverage.missing).toBeUndefined();
  });

  it('finds requested trials inside an array trial key', async () => {
    // `news_feed.nct_ids` holds several trials per row, so a key is present if
    // any row's array contains it.
    const tools = toolsWith({
      news_feed: { rows: [{ nct_ids: ['NCT00006368', 'NCT00084656'] }], count: 1 },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'news_feed', nctIds: ['NCT00006368', 'NCT00084656', 'NCT00096083'], limit: 500 },
      RUN_OPTIONS,
    );

    const { coverage } = result as { coverage: { missing: string[] } };
    expect(coverage.missing).toEqual(['NCT00096083']);
  });

  it('blames the size budget, not the limit, when a result is trimmed for size', async () => {
    // The trimming itself belongs to `fitToBudget` below. What only the tool can
    // get wrong is the story it tells about the trim: a result cut for size but
    // reported as cut by `limit` sends the model back for a higher limit that
    // cannot help. `phase` is here only to clear the unfiltered-sweep guard -
    // the fake drives row count from its fixture, not from `limit`.
    const rows = Array.from({ length: 500 }, (_, i) => ({
      nct_id: `NCT1000${String(i).padStart(4, '0')}`,
      brief_title: 'x'.repeat(2000),
    }));
    const tools = toolsWith({ clinical_trials: { rows, count: 500 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', phase: 'PHASE3', limit: 500 },
      RUN_OPTIONS,
    );

    const { coverage, rows: kept } = result as {
      coverage: { returned: number; complete: boolean; truncatedBy: string; hint: string };
      rows: unknown[];
    };
    expect(coverage.complete).toBe(false);
    expect(coverage.truncatedBy).toBe('size');
    expect(coverage.hint).toMatch(/narrow the filters/i);
    // The coverage report must describe the payload actually sent, not the
    // row set before trimming.
    expect(coverage.returned).toBe(kept.length);
  });

  it('matches several recruitment statuses in one query rather than one at a time', async () => {
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW], count: 53 } });

    await tools.query_proprietary_data.execute!(
      {
        table: 'clinical_trials',
        phase: 'PHASE3',
        status: ['RECRUITING', 'ACTIVE_NOT_RECRUITING', 'NOT_YET_RECRUITING'],
        limit: 500,
      },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'in',
      column: 'overall_status',
      value: ['RECRUITING', 'ACTIVE_NOT_RECRUITING', 'NOT_YET_RECRUITING'],
    });
  });

  it('matches a single status with eq, so ACTIVE_NOT_RECRUITING cannot catch NOT_YET_RECRUITING', async () => {
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW], count: 27 } });

    await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', status: ['ACTIVE_NOT_RECRUITING'], limit: 500 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'eq',
      column: 'overall_status',
      value: 'ACTIVE_NOT_RECRUITING',
    });
    expect(fake.queries[0].filters.some((f) => f.operator === 'ilike')).toBe(false);
  });

  it('refuses a status filter on tables with no status, direct or via a join', async () => {
    // trial_landscape resolves status through clinical_trials now; news_feed has
    // no nct_id at all, so it gets no `via` and still refuses outright.
    const tools = toolsWith({ news_feed: { rows: [{ url: 'https://example.test/a' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'news_feed', status: ['RECRUITING'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'unsupported_filter', filter: 'status' });
  });

  it('carries the linkage caveat on trial_outcomes results', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ id: 'o1' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', limit: 10 },
      RUN_OPTIONS,
    );

    expect((result as { coverage: { caveat?: string } }).coverage.caveat).toMatch(/no nct_id/i);
  });

  it('reports an empty result as a fact rather than an empty success', async () => {
    const tools = toolsWith({ trial_landscape: { rows: [] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', nctIds: ['NCT99999999'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({
      ok: false,
      reason: 'no_rows',
      appliedFilters: { nctIds: ['NCT99999999'] },
    });
    // Observational trials are excluded from this table by design, so an
    // absence here is not an absence from the registry.
    expect((result as { coverage: { caveat?: string } }).coverage.caveat).toMatch(/observational/i);
  });

  it('refuses a filter the table does not have, directly or via a join, instead of ignoring it', async () => {
    // news_feed has no nct_id column at all, so it gets no `via` and stays the
    // one table that still refuses phase outright.
    const tools = toolsWith({ news_feed: { rows: [{ url: 'https://example.test/a' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'news_feed', phase: 'PHASE3', limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'unsupported_filter', filter: 'phase' });
    expect((result as { supportedFilters: string[] }).supportedFilters).toEqual(['drug']);
  });

  it('matches news headlines and curated biomarkers as substrings', async () => {
    // Both filters exist because the evals showed the models asking for them
    // and being refused: "news about nivolumab" and "every BRAF trial".
    const news = toolsWith({ news_feed: { rows: [{ url: 'https://example.test/a' }] } });
    await news.query_proprietary_data.execute!({ table: 'news_feed', drug: 'nivolumab', limit: 10 }, RUN_OPTIONS);
    expect(fake.queries[0].filters).toContainEqual({ operator: 'ilike', column: 'title', value: '%nivolumab%' });

    const landscape = toolsWith({ trial_landscape: { rows: [{ nct_id: 'NCT1' }] } });
    await landscape.query_proprietary_data.execute!({ table: 'trial_landscape', biomarker: 'BRAF', limit: 500 }, RUN_OPTIONS);
    expect(fake.queries[0].filters).toContainEqual({ operator: 'ilike', column: 'biomarker', value: '%BRAF%' });
  });

  it('reports a via-resolved filter as supported in a refusal, not just the columns this table owns', async () => {
    // trial_landscape has no `sponsor` column, direct or via - a genuine
    // refusal - but it does resolve phase/status through the registry join. A
    // refusal that named only `drug` here would hide the one path that
    // actually answers a phase- or status-scoped question and point the model
    // at the NCT handoff this branch exists to replace.
    const tools = toolsWith({ trial_landscape: { rows: [{ nct_id: 'NCT00006368' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_landscape', sponsor: 'Bristol', limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'unsupported_filter', filter: 'sponsor' });
    expect((result as { supportedFilters: string[] }).supportedFilters).toEqual(
      expect.arrayContaining(['drug', 'phase', 'status']),
    );
  });

  it('turns an unknown column into a structured outcome, not a throw', async () => {
    const tools = toolsWith({
      clinical_trials: { error: { code: '42703', message: 'column does not exist' } },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'unknown_column' });
  });

  it('selects the asked columns and their classes at concise detail, and echoes them on the result', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ nct_id: 'NCT1', median_pfs: 10.1 }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', columns: ['median_pfs', 'grade_3_plus_teae_pct'], limit: 10 },
      RUN_OPTIONS,
    );

    // The registry embed follows with no space, so split on the comma alone.
    const selected = fake.queries[0].projection.split(/,\s*/);
    for (const column of ['grade_3_plus_ae_pct', 'grade_3_plus_teae_pct', 'grade_3_plus_trae_pct']) {
      expect(selected).toContain(column);
    }
    expect(selected).toContain('pfs_followup_months');
    expect(selected).toContain('p_value_pfs');
    expect(result).toMatchObject({ ok: true, askedColumns: ['median_pfs', 'grade_3_plus_teae_pct'] });
  });

  it('carries the count the table will draw, so the answer never tallies the rows itself', async () => {
    const tools = toolsWith({
      trial_outcomes: {
        rows: [
          { nct_id: 'NCT1', arm_name: 'Drug A', abstract_id: 'ASCO_2025_1', orr: 30 },
          { nct_id: 'NCT1', arm_name: 'Drug A', abstract_id: 'ASCO_2023_1', orr: 25 },
          { nct_id: 'NCT2', arm_name: 'Drug B', abstract_id: 'ASCO_2024_TPS2' },
        ],
      },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', columns: ['orr', 'cr'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({
      ok: true,
      coverage: {
        returned: 3,
        answered: {
          columns: ['orr', 'cr'],
          arms: 2,
          treatments: 2,
          trials: 2,
          reporting: { arms: 1, treatments: 1, trials: 1 },
          none: { arms: 1, treatments: 1, trials: 1 },
        },
      },
    });
  });

  it('refuses an asked column trial_outcomes does not have, before querying', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ nct_id: 'NCT1' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', columns: ['grade_3_teae'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'unknown_column', unknownColumns: ['grade_3_teae'] });
    expect((result as { hint: string }).hint).toMatch(/closest: grade_3_teae_pct/);
    expect(fake.queries).toHaveLength(0);
  });

  it('reads the known columns when only some are guessed, and explains the rest', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ nct_id: 'NCT1', orr: 40 }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', columns: ['orr', 'grade_3_plus_trae_myocarditis'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: true, askedColumns: ['orr'], unreadColumns: ['grade_3_plus_trae_myocarditis'] });
    expect((result as { unreadHint: string }).unreadHint).toMatch(/does not track it/);
    expect(fake.queries[0].projection).not.toContain('myocarditis');    expect(fake.queries[0].filters).toContainEqual({
      operator: 'or',
      column: '',
      value: 'orr.not.is.null,is_nr.cs.{orr},is_lt.cs.{orr}',
    });
  });
});

describe('explainUnknownColumn', () => {
  it('points a spelled-out name at the abbreviated columns', () => {
    expect(explainUnknownColumn('duration_of_response')).toMatch(/closest: dor_rate, median_dor/);
    expect(explainUnknownColumn('overall_survival_rate_12m')).toMatch(/closest: os_rate_12m/);
  });

  it('says an identity column is already returned', () => {
    expect(explainUnknownColumn('nct_id')).toMatch(/in every row already/);
  });

  it('says untracked only when no column contains the word, separators ignored', () => {
    expect(explainUnknownColumn('grade_3_plus_trae_myocarditis')).toMatch(/does not track it/);
    expect(explainUnknownColumn('grade3_colitis')).toMatch(/closest: grade_3_plus_ae_colitis/);
  });
});

describe('classSiblings', () => {
  it('finds the same measure under AE, TEAE and TRAE, in that order', () => {
    expect(classSiblings('grade_3_plus_teae_pct')).toEqual([
      'grade_3_plus_ae_pct',
      'grade_3_plus_teae_pct',
      'grade_3_plus_trae_pct',
    ]);
    expect(classSiblings('grade_3_plus_trae_colitis')).toEqual([
      'grade_3_plus_ae_colitis',
      'grade_3_plus_teae_colitis',
      'grade_3_plus_trae_colitis',
    ]);
  });

  it('pairs the any-cause discontinuation column despite its different spelling', () => {
    const siblings = ['ae_leading_to_discontinuation_pct', 'teae_discontinuation_pct', 'trae_discontinuation_pct'];

    for (const key of siblings) expect(classSiblings(key)).toEqual(siblings);
  });

  it('keeps only the classes that have the column, and gives a classless or one-class measure none', () => {
    expect(classSiblings('trae_ir_ae_pct')).toEqual(['teae_ir_ae_pct', 'trae_ir_ae_pct']);
    expect(classSiblings('serious_ir_ae_pct')).toEqual([]);
    expect(classSiblings('median_pfs')).toEqual([]);
  });
});

describe('companions', () => {
  it('names the follow-up and p-value that qualify a survival endpoint, only where the table has them', () => {
    expect(companions('median_pfs')).toEqual(['pfs_followup_months', 'p_value_pfs']);
    expect(companions('median_os')).toEqual(['os_followup_months', 'p_value_os']);
    expect(companions('rfs')).toEqual(['rfs_followup_months', 'p_value_rfs']);
    expect(companions('mfs')).toEqual(['mfs_followup_months']);
    expect(companions('orr')).toEqual([]);
  });
});

describe('clinical_trials projection', () => {
  it('carries the acronym, so a trial has a label shorter than its title', () => {
    // brief_title runs to a median of 116 characters and a max of 272 across
    // the Phase 3 melanoma set. acronym is null on 30 of those 53, so it is a
    // second label rather than a replacement.
    expect(projectionFor('clinical_trials', 'concise')).toContain('acronym');
    expect(projectionFor('clinical_trials', 'detailed')).toContain('acronym');
  });

  it('carries the columns the landscape derives its setting, sponsor split and follow-up flag from', () => {
    // Session 809e7692 could not say which of 48 trials were industry-sponsored
    // or which had finished enrolling: the rows never carried the columns.
    const concise = projectionFor('clinical_trials', 'concise').split(', ');
    for (const column of ['lead_sponsor_class', 'enrollment_count', 'primary_completion_date', 'primary_purpose', 'is_basket']) {
      expect(concise).toContain(column);
    }
    expect(projectionFor('clinical_trials', 'detailed').split(', ')).toContain('primary_completion_date');
  });
});

describe('trial_outcomes projection', () => {
  // The 202 columns melanoma/data/backups/trial_outcomes_rows.csv carries as of
  // 2026-08-27 - the authoritative source the wide `detailed` projection is
  // built against. That backup is gitignored (melanoma/.gitignore excludes
  // data/backups/), so CI has no copy to read live; the header is pinned here
  // instead. `is_lt` postdates this backup (added by migration
  // 20260805000000_trial_outcomes_validation_columns.sql) and is added to the
  // known set by hand below rather than appearing in this list.
  const CSV_HEADER_COLUMNS = [
    'id', 'source_type', 'source_name', 'abstract_id', 'publication_id', 'source_url',
    'nct_id', 'arm_id', 'arm_name', 'cancer_type', 'sponsors', 'line_of_treatment',
    'generic_name', 'brand_name', 'dosage', 'type_of_dosing', 'mechanism_of_action',
    'target_protein', 'type_of_therapy', 'sub_therapy', 'median_age', 'num_patients',
    'median_pfs', 'pfs_followup_months', 'p_value_pfs', 'hr_pfs', 'pfs_rate_6m',
    'pfs_rate_9m', 'pfs_rate_12m', 'pfs_rate_18m', 'pfs_rate_24m', 'pfs_rate_36m',
    'pfs_rate_48m', 'median_os', 'os_followup_months', 'p_value_os', 'hr_os', 'os_rate_6m',
    'os_rate_9m', 'os_rate_12m', 'os_rate_18m', 'os_rate_24m', 'os_rate_36m', 'os_rate_48m',
    'efs', 'p_value_efs', 'hr_efs', 'rfs', 'p_value_rfs', 'rfs_followup_months', 'hr_rfs',
    'mfs', 'mfs_followup_months', 'hr_mfs', 'orr', 'cr', 'pcr', 'cmr', 'dcr', 'cbr',
    'median_dor', 'dor_rate', 'ttr', 'ttp', 'ttnt', 'ttf', 'ae_pct', 'grade_3_plus_ae_pct',
    'ae_leading_to_discontinuation_pct', 'serious_ae_pct', 'immune_related_ae_pct',
    'serious_ir_ae_pct', 'ae_death_pct', 'trae_pct', 'grade_3_plus_trae_pct',
    'grade_3_trae_pct', 'grade_4_trae_pct', 'grade_5_trae_pct', 'trae_discontinuation_pct',
    'trae_death_pct', 'trae_ir_ae_pct', 'serious_trae_pct', 'teae_pct',
    'grade_3_plus_teae_pct', 'grade_3_teae_pct', 'grade_4_teae_pct', 'grade_5_teae_pct',
    'teae_discontinuation_pct', 'teae_death_pct', 'teae_ir_ae_pct', 'serious_teae_pct',
    'crs_pct', 'wbc_decreased_pct', 'grade_3_plus_ae_ir_ae', 'grade_3_plus_ae_crs',
    'grade_3_plus_ae_thrombocytopenia', 'grade_3_plus_ae_neutropenia',
    'grade_3_plus_ae_leukopenia', 'grade_3_plus_ae_nausea', 'grade_3_plus_ae_anemia',
    'grade_3_plus_ae_diarrhea', 'grade_3_plus_ae_colitis', 'grade_3_plus_ae_hyperglycemia',
    'grade_3_plus_ae_neutrophil_count_decreased', 'grade_3_plus_ae_dyspnea',
    'grade_3_plus_ae_pyrexia', 'grade_3_plus_ae_bleeding', 'grade_3_plus_ae_pruritus',
    'grade_3_plus_ae_rash', 'grade_3_plus_ae_pneumonia', 'grade_3_plus_ae_thyroiditis',
    'grade_3_plus_ae_hypophysitis', 'grade_3_plus_ae_hepatitis',
    'grade_3_plus_ae_pneumonitis', 'grade_3_plus_ae_alt_increased',
    'grade_3_plus_ae_wbc_decreased', 'grade_3_plus_trae_ir_ae', 'grade_3_plus_trae_crs',
    'grade_3_plus_trae_thrombocytopenia', 'grade_3_plus_trae_neutropenia',
    'grade_3_plus_trae_leukopenia', 'grade_3_plus_trae_nausea', 'grade_3_plus_trae_anemia',
    'grade_3_plus_trae_diarrhea', 'grade_3_plus_trae_colitis',
    'grade_3_plus_trae_hyperglycemia', 'grade_3_plus_trae_neutrophil_count_decreased',
    'grade_3_plus_trae_dyspnea', 'grade_3_plus_trae_pyrexia', 'grade_3_plus_trae_bleeding',
    'grade_3_plus_trae_pruritus', 'grade_3_plus_trae_rash', 'grade_3_plus_trae_pneumonia',
    'grade_3_plus_trae_thyroiditis', 'grade_3_plus_trae_hypophysitis',
    'grade_3_plus_trae_hepatitis', 'grade_3_plus_trae_pneumonitis',
    'grade_3_plus_trae_alt_increased', 'grade_3_plus_trae_wbc_decreased',
    'grade_3_plus_teae_ir_ae', 'grade_3_plus_teae_crs', 'grade_3_plus_teae_thrombocytopenia',
    'grade_3_plus_teae_neutropenia', 'grade_3_plus_teae_leukopenia',
    'grade_3_plus_teae_nausea', 'grade_3_plus_teae_anemia', 'grade_3_plus_teae_diarrhea',
    'grade_3_plus_teae_colitis', 'grade_3_plus_teae_hyperglycemia',
    'grade_3_plus_teae_neutrophil_count_decreased', 'grade_3_plus_teae_dyspnea',
    'grade_3_plus_teae_pyrexia', 'grade_3_plus_teae_bleeding', 'grade_3_plus_teae_pruritus',
    'grade_3_plus_teae_rash', 'grade_3_plus_teae_pneumonia', 'grade_3_plus_teae_thyroiditis',
    'grade_3_plus_teae_hypophysitis', 'grade_3_plus_teae_hepatitis',
    'grade_3_plus_teae_pneumonitis', 'grade_3_plus_teae_alt_increased',
    'grade_3_plus_teae_wbc_decreased', 'confidence', 'is_nr', 'all_attributes', 'created_at',
    'ci_hr_pfs', 'ci_hr_os', 'ci_hr_efs', 'ci_hr_rfs', 'ci_hr_mfs', 'ci_hr_ttp', 'hr_ttp',
    'ae_dose_interruption_pct', 'ae_dose_reduction_pct', 'ae_hospitalization_pct',
    'teae_dose_interruption_pct', 'teae_dose_reduction_pct', 'teae_hospitalization_pct',
    'trae_dose_interruption_pct', 'trae_dose_reduction_pct', 'trae_hospitalization_pct',
    'irr_pct', 'grade_3_plus_ae_ast_increased', 'grade_3_plus_ae_fatigue',
    'grade_3_plus_ae_hyperthyroidism', 'grade_3_plus_ae_hypothyroidism',
    'grade_3_plus_ae_irr', 'grade_3_plus_ae_vomiting', 'grade_3_plus_teae_ast_increased',
    'grade_3_plus_teae_fatigue', 'grade_3_plus_teae_hyperthyroidism',
    'grade_3_plus_teae_hypothyroidism', 'grade_3_plus_teae_irr', 'grade_3_plus_teae_vomiting',
    'grade_3_plus_trae_ast_increased', 'grade_3_plus_trae_fatigue',
    'grade_3_plus_trae_hyperthyroidism', 'grade_3_plus_trae_hypothyroidism',
    'grade_3_plus_trae_irr', 'grade_3_plus_trae_vomiting', 'modality',
  ];

  // `expert_review` likewise, from 20260928000000_trial_outcomes_expert_review.sql.
  const KNOWN_COLUMNS = new Set([...CSV_HEADER_COLUMNS, 'is_lt', 'expert_review']);
  const EXCLUDED_COLUMNS = ['all_attributes', 'created_at', 'cancer_type', 'confidence'];

  function columns(detail: 'concise' | 'detailed'): string[] {
    return projectionFor('trial_outcomes', detail)
      .split(',')
      .map((c) => c.trim());
  }

  it('widens the detailed projection well past the concise browse level', () => {
    const concise = columns('concise');
    const detailed = columns('detailed');

    expect(detailed.length).toBeGreaterThan(concise.length * 5);
    expect(concise).toContain('is_nr');
    expect(concise).toContain('is_lt');
    expect(detailed).toContain('is_nr');
    expect(detailed).toContain('is_lt');
  });

  it('never selects a column absent from the loader\'s own column list', () => {
    for (const column of columns('detailed')) {
      expect(KNOWN_COLUMNS.has(column)).toBe(true);
    }
  });

  it('excludes the shadow copy, scope-pinned, and metadata columns', () => {
    const detailed = columns('detailed');
    for (const excluded of EXCLUDED_COLUMNS) {
      expect(detailed).not.toContain(excluded);
    }
  });

  it('selects source_url at both levels, the one reference a web-scraped readout has', () => {
    expect(columns('concise')).toContain('source_url');
    expect(columns('detailed')).toContain('source_url');
  });

  it('never selects source_name, a loader batch label the model cited as a reference', () => {
    expect(columns('concise')).not.toContain('source_name');
    expect(columns('detailed')).not.toContain('source_name');
  });

  it('drops the other family when the question is about only one', () => {
    const efficacy = projectionFor('trial_outcomes', 'detailed', 'efficacy').split(', ');
    const safety = projectionFor('trial_outcomes', 'detailed', 'safety').split(', ');

    expect(efficacy).toContain('median_os');
    expect(efficacy).not.toContain('grade_3_plus_trae_pct');
    expect(safety).toContain('grade_3_plus_trae_pct');
    expect(safety).not.toContain('median_os');

    // Whose arm the numbers belong to survives either way - a column of
    // adverse-event rates with no arm or drug name is not an answer.
    for (const identity of ['nct_id', 'arm_name', 'generic_name', 'num_patients', 'is_nr']) {
      expect(efficacy).toContain(identity);
      expect(safety).toContain(identity);
    }
  });

  it('narrows the concise projection by the same families', () => {
    const safety = projectionFor('trial_outcomes', 'concise', 'safety').split(', ');

    expect(safety).toContain('serious_ae_pct');
    expect(safety).not.toContain('orr');
  });
});

describe('tool description text', () => {
  // Generated from main before heme sessions existed: a melanoma session must
  // send the model exactly what it sent then - description, table enum and
  // every parameter.
  it('melanoma tool description is byte-identical to main', () => {
    const tools = toolsWith();

    expect(tools.query_proprietary_data.description).toMatchSnapshot();
    expect(z.toJSONSchema(tools.query_proprietary_data.inputSchema as unknown as z.ZodType)).toMatchSnapshot();
  });

  it('tells the model a via-filter joins through the registry and what that excludes', () => {
    const tools = toolsWith();

    expect(tools.query_proprietary_data.description).toMatch(/via clinical_trials/);
    expect(tools.query_proprietary_data.description).toMatch(/excludes rows with no nct_id/);
    expect(tools.query_proprietary_data.description).toMatch(/coverage\.viaJoin/);
  });

  it('describes `detailed` as the full endpoint set on trial_outcomes, not a clinical_trials-only column list', () => {
    const tools = toolsWith();
    // The SDK types `inputSchema` as its own `FlexibleSchema`, which erases the
    // zod object's `.shape` - the schema passed in is still a real ZodObject at
    // runtime, so this reaches back through that type to read field descriptions.
    const { detail, phase, status } = (
      tools.query_proprietary_data.inputSchema as unknown as { shape: Record<string, { description?: string }> }
    ).shape;

    expect(detail.description).toMatch(/trial_outcomes/);
    expect(detail.description).toMatch(/efficacy and safety endpoint/);
    // The old wording justified `detailed` only in clinical_trials terms, which
    // steered the model away from the one table where `detailed` holds the
    // endpoints the reference question asks for.
    expect(detail.description).not.toMatch(/only when the question is about those columns/);

    // phase/status used to claim "clinical_trials only", which is now false:
    // both are resolved through the via-join on the other four tables.
    expect(phase.description).not.toMatch(/clinical_trials only\.?$/);
    expect(status.description).not.toMatch(/^clinical_trials only\./);
    expect(phase.description).toMatch(/via the join/);
    expect(status.description).toMatch(/via the join/);
  });
});

describe('via joins', () => {
  it('resolves phase and status through the via table, and nothing else requested', () => {
    expect(viaFilters('trial_outcomes', ['sponsor', 'phase', 'status', 'drug'])).toEqual([
      'phase',
      'status',
    ]);
    expect(viaFilters('trial_landscape', ['phase'])).toEqual(['phase']);
    expect(viaFilters('km_curves', ['status'])).toEqual(['status']);
  });

  it('resolves nothing for a table with no via', () => {
    expect(viaFilters('news_feed', ['phase', 'status'])).toEqual([]);
    // clinical_trials holds phase/status directly, not through a join.
    expect(viaFilters('clinical_trials', ['phase', 'status'])).toEqual([]);
  });

  it('makes the join inner only when a via-filter is active', () => {
    expect(embedFor('trial_outcomes', ['phase'])).toBe(',clinical_trials!inner(phases,lead_sponsor_class,trial_landscape(biomarker,line_of_therapy))');
  });

  it("always embeds the trial's sponsor class, biomarker and line, which every answer states", () => {
    // Left joins: the 44% of outcome rows with no nct_id keep their place and
    // simply carry no facts.
    expect(embedFor('trial_outcomes', [])).toBe(',clinical_trials(lead_sponsor_class,trial_landscape(biomarker,line_of_therapy))');
    expect(embedFor('km_curves', [])).toBe(',clinical_trials(lead_sponsor_class,trial_landscape(biomarker,line_of_therapy))');
    expect(embedFor('trial_landscape', [])).toBe(',clinical_trials(lead_sponsor_class)');
    expect(embedFor('clinical_trials', [])).toBe(',trial_landscape(biomarker,line_of_therapy)');
  });

  it('embeds only the columns the active filters need, not a fixed list', () => {
    // `flattenViaEmbed` lifts every embedded column onto the row, where
    // `result-table` turns it into a table column. A funding-scoped question
    // has no business growing a `phases` column it never asked about.
    expect(embedFor('trial_outcomes', ['funding'])).toBe(
      ',clinical_trials!inner(lead_sponsor_class,trial_landscape(biomarker,line_of_therapy))',
    );
    expect(embedFor('trial_outcomes', ['phase', 'status', 'funding'])).toBe(
      ',clinical_trials!inner(phases,overall_status,lead_sponsor_class,trial_landscape(biomarker,line_of_therapy))',
    );
  });

  it('splits funding on the sponsor class, matching the Efficacy Hub, without an `in` over the enum', () => {
    // `.in()` over the eight non-INDUSTRY classes would drop a null-class row
    // out of both halves instead of one. There are none today; the operator is
    // what keeps that true if one appears.
    const fake = createFakeSupabase();
    const industry = fake.from('trial_outcomes').select('id');
    applyNamedFilter(industry, 'trial_outcomes', 'funding', 'industry');
    expect(fake.queries[0].filters).toContainEqual({
      operator: 'eq',
      column: 'clinical_trials.lead_sponsor_class',
      value: 'INDUSTRY',
    });

    const other = fake.from('trial_outcomes').select('id');
    applyNamedFilter(other, 'trial_outcomes', 'funding', 'non-industry');
    expect(fake.queries[1].filters).toContainEqual({
      operator: 'neq',
      column: 'clinical_trials.lead_sponsor_class',
      value: 'INDUSTRY',
    });
  });

  it('applies funding directly on clinical_trials, with no dotted path', () => {
    const fake = createFakeSupabase();
    const query = fake.from('clinical_trials').select('nct_id');

    applyNamedFilter(query, 'clinical_trials', 'funding', 'industry');

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'eq',
      column: 'lead_sponsor_class',
      value: 'INDUSTRY',
    });
  });

  it('never makes the join inner without a via-filter - an `!inner` join would drop unlinked rows', () => {
    expect(embedFor('trial_outcomes', [])).not.toContain('!inner');
  });

  it('never embeds for a table with no trial facts to fetch, even if asked', () => {
    expect(embedFor('news_feed', ['phase'])).toBe('');
    expect(embedFor('clinical_trials', ['phase'])).not.toContain('!inner');
  });

  it('applies a via array filter to the dotted clinical_trials path', () => {
    const fake = createFakeSupabase();
    const query = fake.from('trial_outcomes').select('id');

    applyNamedFilter(query, 'trial_outcomes', 'phase', 'PHASE1');

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'contains',
      column: 'clinical_trials.phases',
      value: ['PHASE1'],
    });
  });

  it('applies a via exact filter with eq for one value, in for several', () => {
    const fake = createFakeSupabase();
    const single = fake.from('km_curves').select('id');
    applyNamedFilter(single, 'km_curves', 'status', ['ACTIVE_NOT_RECRUITING']);
    expect(fake.queries[0].filters).toContainEqual({
      operator: 'eq',
      column: 'clinical_trials.overall_status',
      value: 'ACTIVE_NOT_RECRUITING',
    });

    const several = fake.from('km_curves').select('id');
    applyNamedFilter(several, 'km_curves', 'status', ['RECRUITING', 'ACTIVE_NOT_RECRUITING']);
    expect(fake.queries[1].filters).toContainEqual({
      operator: 'in',
      column: 'clinical_trials.overall_status',
      value: ['RECRUITING', 'ACTIVE_NOT_RECRUITING'],
    });
  });

  it('still returns null when neither the table nor its via-table has the filter', () => {
    const fake = createFakeSupabase();
    const query = fake.from('trial_landscape').select('id');

    expect(applyNamedFilter(query, 'trial_landscape', 'sponsor', 'Bristol')).toBeNull();
  });

  it('names via-filters distinctly from a table\'s own filters in the tool description', () => {
    const text = describeTables(AGENT_TABLE_NAMES);

    expect(text).toContain('filters: sponsor, drug (phase, status, funding via clinical_trials)');
    expect(text).toContain('filters: drug (phase, status, funding via clinical_trials)');
    // clinical_trials holds all four itself, so none of them read as "via".
    expect(text).toContain('filters: sponsor, phase, status, funding');
    // news_feed has no via at all - the description must not invent one.
    expect(text).not.toMatch(/news_feed.*via clinical_trials/);
  });
});

describe('via joins through the real tool entry point', () => {
  // Task 1's review flagged that the via accept-path was tested only by
  // calling schema.ts's exports directly, never through
  // tools.query_proprietary_data.execute - the crux of this task is the
  // ordering trap where the select has to be built before the filter loop
  // runs, and only a call through the real tool can catch a regression there.

  it('embeds the join and filters on it when a via-filter is active', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ id: 'o1', nct_id: 'NCT00006368' }] } });

    await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', phase: 'PHASE1', limit: 10 },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].projection).toContain('clinical_trials!inner(');
    expect(fake.queries[0].filters).toContainEqual({
      operator: 'contains',
      column: 'clinical_trials.phases',
      value: ['PHASE1'],
    });
  });

  it('never embeds the join without an active via-filter, or 44% of the table silently vanishes', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ id: 'o1', nct_id: 'NCT00006368' }] } });

    await tools.query_proprietary_data.execute!({ table: 'trial_outcomes', limit: 10 }, RUN_OPTIONS);

    expect(fake.queries[0].projection).not.toContain('!inner');
  });

  it('flattens the clinical_trials embed onto the row', async () => {
    const tools = toolsWith({
      trial_outcomes: {
        rows: [
          {
            id: 'o1',
            nct_id: 'NCT00006368',
            clinical_trials: { phases: ['PHASE1'], overall_status: 'RECRUITING' },
          },
        ],
      },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', phase: 'PHASE1', limit: 10 },
      RUN_OPTIONS,
    );

    const [row] = (result as { rows: Array<Record<string, unknown>> }).rows;
    expect(row).toMatchObject({ phases: ['PHASE1'], overall_status: 'RECRUITING' });
    expect(row).not.toHaveProperty('clinical_trials');
  });

  it('flattens the nested landscape facts, and reads an untagged curated trial as all comers', async () => {
    // The extraction prompt tags a biomarker only when the trial requires one,
    // so a curated row with no tag is an all-comer trial. A trial with no
    // landscape row at all is uncurated, and says nothing.
    const tools = toolsWith({
      trial_outcomes: {
        rows: [
          {
            id: 'o1',
            nct_id: 'NCT01989585',
            clinical_trials: {
              lead_sponsor_class: 'NIH',
              trial_landscape: { biomarker: 'BRAF (V600)', line_of_therapy: 'R/R' },
            },
          },
          {
            id: 'o2',
            nct_id: 'NCT02817633',
            clinical_trials: {
              lead_sponsor_class: 'INDUSTRY',
              trial_landscape: { biomarker: null, line_of_therapy: null },
            },
          },
          { id: 'o3', nct_id: 'NCT04875728', clinical_trials: { lead_sponsor_class: 'OTHER', trial_landscape: null } },
          { id: 'o4', nct_id: null, clinical_trials: null },
        ],
      },
    });

    const result = await tools.query_proprietary_data.execute!({ table: 'trial_outcomes', limit: 10 }, RUN_OPTIONS);

    const rows = (result as { rows: Array<Record<string, unknown>> }).rows;
    expect(rows[0]).toMatchObject({ lead_sponsor_class: 'NIH', biomarker: 'BRAF (V600)', line_of_therapy: 'R/R' });
    expect(rows[1]).toMatchObject({ lead_sponsor_class: 'INDUSTRY', biomarker: 'All comers' });
    expect(rows[2]).toMatchObject({ lead_sponsor_class: 'OTHER' });
    expect(rows[2]).not.toHaveProperty('biomarker');
    expect(rows[3]).toEqual({ id: 'o4' });
    for (const row of rows) {
      expect(row).not.toHaveProperty('clinical_trials');
      expect(row).not.toHaveProperty('trial_landscape');
    }
  });

  it('reads an untagged row of trial_landscape itself as all comers too', async () => {
    const tools = toolsWith({
      trial_landscape: { rows: [{ nct_id: 'NCT1', treatment_name: 'X', biomarker: null, clinical_trials: null }] },
    });

    const result = await tools.query_proprietary_data.execute!({ table: 'trial_landscape', limit: 10 }, RUN_OPTIONS);

    expect((result as { rows: Array<Record<string, unknown>> }).rows[0]).toMatchObject({ biomarker: 'All comers' });
  });

  it('adds coverage.viaJoin with the unlinked count only when a via-filter fired', async () => {
    const tools = toolsWith({
      trial_outcomes: {
        rows: [{ id: 'o1', nct_id: 'NCT00006368' }],
        count: 189,
        unlinkedCount: 713,
      },
    });

    const withVia = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', phase: 'PHASE1', limit: 10 },
      RUN_OPTIONS,
    );
    const { coverage: viaCoverage } = withVia as {
      coverage: { viaJoin?: { table: string; unlinked?: number; hint: string } };
    };
    expect(viaCoverage.viaJoin).toMatchObject({ table: 'clinical_trials', unlinked: 713 });
    expect(viaCoverage.viaJoin?.hint).toMatch(/no nct_id/i);
    // The count-only check runs against the same table, scoped the same way,
    // filtering for a null trial key - not a second read of clinical_trials.
    const countQuery = fake.queries[1];
    expect(countQuery.table).toBe('trial_outcomes');
    expect(countQuery.head).toBe(true);
    expect(countQuery.filters).toContainEqual({ operator: 'is', column: 'nct_id', value: null });

    const withoutVia = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', limit: 10 },
      RUN_OPTIONS,
    );
    const { coverage: plainCoverage } = withoutVia as { coverage: { viaJoin?: unknown } };
    expect(plainCoverage.viaJoin).toBeUndefined();
  });

  it('omits the unlinked number, but keeps the caveat, when the count query fails', async () => {
    const fake1 = createFakeSupabase({ trial_outcomes: { rows: [{ id: 'o1', nct_id: 'NCT00006368' }] } });
    let call = 0;
    const original = fake1.from;
    fake1.from = (table: string) => {
      call += 1;
      if (call === 2) {
        return createFakeSupabase({
          [table]: { error: { code: '500', message: 'boom' } },
        }).from(table);
      }
      return original(table);
    };
    fake = fake1;
    const tools = buildSupabaseTools(CONTEXT());

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', phase: 'PHASE1', limit: 10 },
      RUN_OPTIONS,
    );

    const { coverage } = result as { coverage: { viaJoin?: { unlinked?: number; hint: string } } };
    expect(coverage.viaJoin?.unlinked).toBeUndefined();
    expect(coverage.viaJoin?.hint).toMatch(/no nct_id/i);
  });
});

describe('heme sessions', () => {
  // MAX_ROWS in supabase.ts; not exported.
  const MAX_ROWS = 500;

  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  function hemeTools(fixtures: Record<string, TableFixture> = {}) {
    fake = createFakeSupabase(fixtures);
    return buildSupabaseTools({ ...REQUEST, cancerSlug: 'multiple-myeloma', turn: createTurnState() });
  }

  const schemaOf = (tools: ReturnType<typeof hemeTools>) =>
    tools.query_proprietary_data.inputSchema as unknown as z.ZodType;

  it('tool enum rejects trial_outcomes in a heme session', () => {
    const schema = schemaOf(hemeTools());

    expect(schema.safeParse({ table: 'trial_outcomes' }).success).toBe(false);
    expect(schema.safeParse({ table: 'km_curves' }).success).toBe(false);
    for (const table of ['trial_landscape', 'news_feed', 'approved_therapies']) {
      expect(schema.safeParse({ table }).success, table).toBe(false);
    }
    expect(schema.safeParse({ table: 'arm_outcomes' }).success).toBe(true);
    expect(schema.safeParse({ table: 'arm_outcomes', families: ['response_rates', 'registry'] }).success).toBe(true);
  });

  it('describes arm_outcomes and outcome_fields, not the melanoma outcome tables', () => {
    const { description } = hemeTools().query_proprietary_data;

    expect(description).toContain('`arm_outcomes`');
    expect(description).toContain('`outcome_fields`');
    expect(description).not.toContain('`trial_outcomes`');
    expect(description).not.toContain('`km_curves`');
  });

  it('scopes arm_outcomes to the cancer type and resolves phase through the registry join', async () => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1', nct_id: 'NCT00006368' }] } });

    await tools.query_proprietary_data.execute!({ table: 'arm_outcomes', phase: 'PHASE3', limit: 10 }, RUN_OPTIONS);

    const query = fake.queries[0];
    expect(query.table).toBe('arm_outcomes');
    expect(query.filters).toContainEqual({ operator: 'contains', column: 'cancer_type', value: ['Multiple Myeloma'] });
    expect(query.filters).toContainEqual({ operator: 'contains', column: 'clinical_trials.phases', value: ['PHASE3'] });
    expect(query.projection).toContain(',clinical_trials!inner(phases)');
    expect(query.order.map((o) => o.column)).toEqual(['source_id', 'id']);
  });

  it('filters arm_outcomes by drug on every drug the abstract names', async () => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1' }] } });

    await tools.query_proprietary_data.execute!({ table: 'arm_outcomes', drug: 'teclistamab', limit: 10 }, RUN_OPTIONS);

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'ilike',
      column: 'abstract_drugs',
      value: '%teclistamab%',
    });
  });

  it('families narrows the select', async () => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1' }] } });

    await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', families: ['response_rates'], limit: 10 },
      RUN_OPTIONS,
    );

    const columns = fake.queries[0].projection.split(',').map((c) => c.trim());
    expect(columns).toContain('values->response_rates');
    expect(columns).not.toContain('values');
    expect(columns).toContain('trial');
  });

  it('re-nests narrowed families under values, the shape an un-narrowed read has', async () => {
    // PostgREST returns each `values->family` path as a top-level key.
    const response = [{ field: 'ORR', value: '63' }];
    const tools = hemeTools({
      arm_outcomes: {
        rows: [
          { id: 'a1', arm_name: 'Arm A', response_rates: response, safety_overall: null },
          { id: 'a2', arm_name: 'Arm B', response_rates: null, safety_overall: null },
        ],
      },
    });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', families: ['response_rates', 'safety_overall'], limit: 10 },
      RUN_OPTIONS,
    );

    expect((result as { rows: unknown[] }).rows).toEqual([
      { id: 'a1', arm_name: 'Arm A', values: { response_rates: response } },
      { id: 'a2', arm_name: 'Arm B', values: {} },
    ]);
  });

  it('arm_outcomes partial read reports coverage', async () => {
    const rows = rowsOfSize(MAX_RESULT_CHARS * 2, 401);
    const tools = hemeTools({ arm_outcomes: { rows, count: 401 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', drug: 'teclistamab', limit: MAX_ROWS },
      RUN_OPTIONS,
    );

    const { coverage } = result as { coverage: { complete: boolean; matched: number; returned: number; truncatedBy: string; hint: string } };
    expect(coverage.complete).toBe(false);
    expect(coverage.matched).toBe(401);
    expect(coverage.truncatedBy).toBe('size');
    expect(coverage.hint).toBe(
      `Only ${coverage.returned} of 401 rows fit in one result. Narrow the filters - do not present this as the full set. ` +
        'On arm_outcomes, pass `families` (or fewer of them) to keep only the rows and values the question needs.',
    );
  });

  it('reads a whole cancer type narrowed by one family, keeping only rows that report it', async () => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1', response_rates: [{ field: 'ORR', value: '63' }] }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', families: ['response_rates'], limit: MAX_ROWS },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: true });
    const query = fake.queries[0];
    expect(query.limit).toBe(MAX_ROWS);
    expect(query.filters).toContainEqual({ operator: 'not', column: 'values->response_rates', value: 'is.null' });
  });

  it('counts unlinked rows over the same family-reporting rows', async () => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1', nct_id: 'NCT00006368' }] } });

    await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', families: ['response_rates'], phase: 'PHASE3', limit: MAX_ROWS },
      RUN_OPTIONS,
    );

    const unlinked = fake.queries.find((q) => q.head)!;
    expect(unlinked.filters).toContainEqual({ operator: 'not', column: 'values->response_rates', value: 'is.null' });
  });

  it('keeps rows that report any of several families', async () => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1' }] } });

    await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', families: ['response_rates', 'survival_pfs_os'], limit: MAX_ROWS },
      RUN_OPTIONS,
    );

    expect(fake.queries[0].filters).toContainEqual({
      operator: 'or',
      column: '',
      value: 'values->response_rates.not.is.null,values->survival_pfs_os.not.is.null',
    });
  });

  it('reports a whole-cancer families read that still overflows as partial, pointing at families', async () => {
    const rows = rowsOfSize(MAX_RESULT_CHARS * 2, 401);
    const tools = hemeTools({ arm_outcomes: { rows, count: 401 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', families: ['regimen_drug'], limit: MAX_ROWS },
      RUN_OPTIONS,
    );

    const { coverage } = result as { coverage: { complete: boolean; truncatedBy: string; hint: string } };
    expect(coverage.complete).toBe(false);
    expect(coverage.truncatedBy).toBe('size');
    expect(coverage.hint).toMatch(/families/);
  });

  it('points an unfiltered arm_outcomes read at families', async () => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1' }], count: 900 } });

    const result = await tools.query_proprietary_data.execute!({ table: 'arm_outcomes', limit: MAX_ROWS }, RUN_OPTIONS);

    expect(result).toMatchObject({ ok: true, coverage: { truncatedBy: 'unfiltered' } });
    expect((result as { coverage: { hint: string } }).coverage.hint).toMatch(/families/);
  });

  it('reads outcome_fields whole, with no cancer scope', async () => {
    const tools = hemeTools({ outcome_fields: { rows: [{ label: 'ORR', family: 'response_rates' }], count: 1 } });

    const result = await tools.query_proprietary_data.execute!({ table: 'outcome_fields', limit: MAX_ROWS }, RUN_OPTIONS);

    expect(result).toMatchObject({ ok: true });
    const query = fake.queries[0];
    expect(query.filters).toEqual([]);
    expect(query.limit).toBe(MAX_ROWS);
    expect(query.projection).toBe('label, family, value_type, definition');
  });

  it('narrows outcome_fields to the asked families, rows left as they are', async () => {
    const row = { label: 'CRS grade 3+', family: 'dose_events_special', value_type: 'percent', definition: 'd' };
    const tools = hemeTools({ outcome_fields: { rows: [row], count: 1 } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'outcome_fields', families: ['dose_events_special', 'safety_overall'], limit: MAX_ROWS },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: true, rows: [row] });
    expect(fake.queries[0].filters).toEqual([
      { operator: 'in', column: 'family', value: ['dose_events_special', 'safety_overall'] },
    ]);
  });

  it('families on trial_outcomes is refused', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ id: 't1' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', families: ['response_rates'], limit: 10 },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'unsupported_filter', filter: 'families' });
    expect((result as { hint: string }).hint).toMatch(/arm_outcomes/);
    expect(fake.queries).toHaveLength(0);
  });

  it('offers endpoints and columns in a melanoma session only', () => {
    const properties = (tools: ReturnType<typeof toolsWith>) =>
      Object.keys(
        (z.toJSONSchema(tools.query_proprietary_data.inputSchema as unknown as z.ZodType) as {
          properties: Record<string, unknown>;
        }).properties,
      );

    expect(properties(toolsWith())).toEqual(expect.arrayContaining(['endpoints', 'columns']));
    expect(properties(hemeTools())).not.toContain('endpoints');
    expect(properties(hemeTools())).not.toContain('columns');
    expect(properties(hemeTools())).toContain('families');
  });

  it.each([
    ['columns', { columns: ['median_pfs'] }],
    ['endpoints', { endpoints: 'safety' as const }],
  ])('refuses %s on arm_outcomes', async (filter, extra) => {
    const tools = hemeTools({ arm_outcomes: { rows: [{ id: 'a1' }] } });

    const result = await tools.query_proprietary_data.execute!(
      { table: 'arm_outcomes', limit: 10, ...extra },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'unsupported_filter', filter });
    expect((result as { hint: string }).hint).toMatch(/families/);
    expect(fake.queries).toHaveLength(0);
  });
});

describe('dropEmpty', () => {
  it('removes null, empty-string, N/A, Not found and empty-array values', () => {
    const rows = [
      {
        a: null,
        b: undefined,
        c: '',
        d: 'N/A',
        e: 'Not found',
        f: [],
        g: 'kept',
        h: ['kept'],
      },
    ];

    expect(dropEmpty(rows)).toEqual([{ g: 'kept', h: ['kept'] }]);
  });

  it('keeps 0 and false - a real measurement, not an absence', () => {
    const rows = [{ pct: 0, flag: false }];

    expect(dropEmpty(rows)).toEqual([{ pct: 0, flag: false }]);
  });

  it('leaves non-object rows untouched', () => {
    expect(dropEmpty(['x', 1, null])).toEqual(['x', 1, null]);
  });

  it('keeps a null the row\'s own is_nr names, because it means "not reached"', () => {
    // A not-reached median stores NULL in the endpoint column and the column
    // name in is_nr. Stripping the null deletes the only place the marker had
    // to land, so both the model and the table read "no DoR data" when the
    // truth is "DoR not reached" - the opposite clinical claim.
    const rows = dropEmpty([{ nct_id: 'NCT03470922', median_dor: null, is_nr: ['median_dor'] }]);

    expect(rows[0]).toEqual({ nct_id: 'NCT03470922', median_dor: null, is_nr: ['median_dor'] });
  });

  it('still drops a null no marker names, on a row that carries markers for other columns', () => {
    const rows = dropEmpty([{ median_dor: null, median_os: null, is_nr: ['median_dor'] }]);

    expect(rows[0]).toHaveProperty('median_dor');
    expect(rows[0]).not.toHaveProperty('median_os');
  });
});

describe('missingTrialKeys after dropEmpty removes a null key entirely', () => {
  it('still treats the trial as absent when its nct_id key is gone rather than null', () => {
    // dropEmpty strips a null nct_id from the row instead of leaving it null,
    // so row[key.column] reads as `undefined`. missingTrialKeys must treat
    // that the same as an explicit null - both mean "not a string", so the
    // trial counts as not covered by this row.
    const rows = dropEmpty([{ id: 'o1', nct_id: null, abstract_id: 'A1' }]);
    expect(rows[0]).not.toHaveProperty('nct_id');

    const key = { column: 'nct_id', kind: 'scalar' as const };
    expect(missingTrialKeys(rows, key, ['NCT00006368'])).toEqual(['NCT00006368']);
  });
});

describe('fitToBudget', () => {
  it('passes a payload under the budget through untouched', () => {
    const rows = rowsOfSize(MAX_RESULT_CHARS - 1_000, 10);

    expect(fitToBudget(rows)).toEqual({ kept: rows, droppedForSize: false });
  });

  it('keeps a payload sitting exactly on the budget', () => {
    // The boundary is `<=`. One character either side of it decides whether a
    // whole result gets trimmed, and nothing else pins which way it falls.
    const rows = rowsOfSize(MAX_RESULT_CHARS, 4);
    expect(JSON.stringify(rows)).toHaveLength(MAX_RESULT_CHARS);

    expect(fitToBudget(rows)).toEqual({ kept: rows, droppedForSize: false });
  });

  it('trims from the tail until the payload fits, and says it did', () => {
    const rows = rowsOfSize(MAX_RESULT_CHARS * 3, 60);

    const { kept, droppedForSize } = fitToBudget(rows);

    expect(droppedForSize).toBe(true);
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(MAX_RESULT_CHARS);
    expect(kept.length).toBeLessThan(rows.length);
    // Tail-trimmed, so what survives is a prefix of the original order.
    expect(kept).toEqual(rows.slice(0, kept.length));
  });

  it('never trims below one row, even when that row alone is over budget', () => {
    // An empty result would read as "no rows matched" - a factual claim about
    // the database rather than about the size of one row.
    const rows = rowsOfSize(MAX_RESULT_CHARS * 2, 1);

    expect(fitToBudget(rows).kept).toEqual(rows);
  });
});

describe('deterministic ordering', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  it('orders every table by a total key, never relying on heap order', async () => {
    for (const table of AGENT_TABLE_NAMES) {
      const tools = toolsWith({ [table]: { rows: [{ id: 'x' }] } });
      await tools.query_proprietary_data.execute!({ table, limit: 10 }, RUN_OPTIONS);
      const [query] = fake.queries;
      expect(query.order.length, table).toBeGreaterThan(0);
      // Nulls last on every term: a missing date must never lead the window.
      expect(query.order.every((o) => o.nullsFirst === false), table).toBe(true);
      // Every order term is a projected or key column of that table, so the
      // ORDER BY can never name a column the select does not know.
      const known = new Set([
        ...projectionColumns(table),
        AGENT_TABLES[table].trialKey?.column ?? '',
      ]);
      for (const { column } of query.order) expect(known.has(column), `${table}.${column}`).toBe(true);
    }
  });

  it('ends every order on the table\'s unique key so the order is total', () => {
    const lastTerm = (table: AgentTable) => AGENT_TABLES[table].order.at(-1)!.column;
    expect(lastTerm('clinical_trials')).toBe('nct_id');
    expect(lastTerm('trial_landscape')).toBe('nct_id');
    expect(lastTerm('trial_outcomes')).toBe('id');
    expect(lastTerm('km_curves')).toBe('id');
    expect(lastTerm('news_feed')).toBe('url');
    expect(lastTerm('approved_therapies')).toBe('sheet_row');
  });

  it('puts the newest registry update first on clinical_trials', async () => {
    const tools = toolsWith({ clinical_trials: { rows: [TRIAL_ROW] } });
    await tools.query_proprietary_data.execute!({ table: 'clinical_trials', limit: 10 }, RUN_OPTIONS);
    expect(fake.queries[0].order).toEqual([
      { column: 'last_update_posted_date', ascending: false, nullsFirst: false },
      { column: 'nct_id', ascending: true, nullsFirst: false },
    ]);
  });

  it('applies the same order to a via-joined query, so a filtered window is reproducible', async () => {
    const tools = toolsWith({ trial_outcomes: { rows: [{ id: 'o1', nct_id: 'NCT00000001' }] } });
    await tools.query_proprietary_data.execute!(
      { table: 'trial_outcomes', phase: 'PHASE1', limit: 500 },
      RUN_OPTIONS,
    );
    expect(fake.queries[0].order.map((o) => o.column)).toEqual(['nct_id', 'id']);
  });
});

describe('per-turn result budget', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  function toolsWithTurn(fixtures: Record<string, TableFixture>, limitChars: number) {
    fake = createFakeSupabase(fixtures);
    return buildSupabaseTools({ ...REQUEST, turn: createTurnState({ limitChars }) });
  }

  it('charges every successful result against one budget shared across calls', async () => {
    // Two calls of ~30k each against a 50k turn: the first is whole, the
    // second is trimmed to what is left and says why.
    const rows = rowsOfSize(30_000, 30);
    const tools = toolsWithTurn({ clinical_trials: { rows, count: 30 } }, 50_000);

    const first = (await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', sponsor: 'BMS', limit: 100 },
      RUN_OPTIONS,
    )) as { ok: boolean; coverage: { complete: boolean; truncatedBy?: string } };
    expect(first.ok).toBe(true);
    expect(first.coverage.complete).toBe(true);

    const second = (await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', sponsor: 'Merck', limit: 100 },
      RUN_OPTIONS,
    )) as { ok: boolean; rows: unknown[]; coverage: { complete: boolean; truncatedBy?: string; hint?: string } };
    expect(second.ok).toBe(true);
    expect(second.rows.length).toBeLessThan(30);
    expect(second.coverage.complete).toBe(false);
    expect(second.coverage.truncatedBy).toBe('turn_budget');
    expect(second.coverage.hint).toMatch(/turn's result budget/);
  });

  it('returns counts but no rows once the budget is spent, rather than a one-row sample', async () => {
    const rows = rowsOfSize(30_000, 30);
    const tools = toolsWithTurn({ clinical_trials: { rows, count: 30 } }, 31_000);

    await tools.query_proprietary_data.execute!({ table: 'clinical_trials', sponsor: 'BMS', limit: 100 }, RUN_OPTIONS);
    const result = (await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', sponsor: 'Merck', limit: 100 },
      RUN_OPTIONS,
    )) as { ok: boolean; reason: string; coverage: { matched: number; returned: number; truncatedBy: string }; hint: string };

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('turn_budget_exhausted');
    // The count is still a fact the model can report.
    expect(result.coverage).toMatchObject({ matched: 30, returned: 0, truncatedBy: 'turn_budget' });
    expect(result.hint).toMatch(/30 rows matched/);
  });

  it('blames the per-call cap, not the turn, when the turn still has room', async () => {
    const rows = rowsOfSize(MAX_RESULT_CHARS * 2, 40);
    const tools = toolsWithTurn({ clinical_trials: { rows, count: 40 } }, MAX_RESULT_CHARS * 10);

    const result = (await tools.query_proprietary_data.execute!(
      { table: 'clinical_trials', sponsor: 'BMS', limit: 100 },
      RUN_OPTIONS,
    )) as { coverage: { truncatedBy: string } };

    expect(result.coverage.truncatedBy).toBe('size');
  });

  it('records every identifier a result carried as evidence', async () => {
    const turn = createTurnState();
    fake = createFakeSupabase({
      trial_outcomes: {
        rows: [
          { id: 'o1', nct_id: 'NCT00006368', abstract_id: 'ASCO2026_9500', arm_name: 'A' },
          { id: 'o2', publication_id: 'PUB-7', arm_name: 'see NCT01234567' },
        ],
      },
    });
    const tools = buildSupabaseTools({ ...REQUEST, turn });

    await tools.query_proprietary_data.execute!({ table: 'trial_outcomes', drug: 'nivo', limit: 10 }, RUN_OPTIONS);

    for (const id of ['o1', 'NCT00006368', 'ASCO2026_9500', 'PUB-7', 'NCT01234567']) {
      expect(turn.evidence.has(id), id).toBe(true);
    }
    expect(turn.evidence.has('A')).toBe(false);
  });
});

describe('store_finding', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  it('refuses a citation no result in this turn carried', async () => {
    const turn = createTurnState({ retainedEvidence: ['NCT00006368'] });
    fake = createFakeSupabase({ agent_findings: { rows: [{ id: 'f1' }] } });
    const tools = buildSupabaseTools({ ...REQUEST, turn });

    const result = await tools.store_finding.execute!(
      {
        findingType: 'trial',
        title: 'A finding',
        summary: 'Something the user asked to keep.',
        sourceTool: 'lookup_trial',
        citations: ['NCT00006368', 'NCT99999999'],
      },
      RUN_OPTIONS,
    );

    expect(result).toMatchObject({ ok: false, reason: 'uncited_evidence', uncited: ['NCT99999999'] });
    expect(fake.upserts).toHaveLength(0);
  });

  it('counts an approval row\'s NCCN source as a citable identifier, as the skill tells the model to cite it', () => {
    // store_finding refuses any citation not in this set; approval rows carry
    // no NCT number, so their `source` is the only thing they can be cited by.
    const found = collectIdentifiers([{ treatment_name: 'Nivolumab', us_status: 'Off label', source: 'NCCN v3.2026' }]);
    expect(found.has('NCCN v3.2026')).toBe(true);
    expect(found.has('Off label')).toBe(false);
  });

  it('counts an arm_outcomes source_id as citable, as the heme skill tells the model to cite it', () => {
    const found = collectIdentifiers([{ id: 'abstract_ASH_2025_256_arm_1', source_id: 'ASH_2025_256', arm_name: 'Tec' }]);
    expect(found.has('ASH_2025_256')).toBe(true);
  });

  it('only offers finding types the data tools can produce', () => {
    expect(FINDING_TYPES).not.toContain('literature');
    expect(FINDING_TYPES).not.toContain('compound');
    expect(FINDING_TYPES).not.toContain('target');
  });
});

describe('duplicate call guard', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  it('refuses an exact repeat of an earlier call this turn without touching the database', async () => {
    const turn = createTurnState();
    fake = createFakeSupabase({ clinical_trials: { rows: [TRIAL_ROW] } });
    const tools = buildSupabaseTools({ ...REQUEST, turn });
    const args = { table: 'clinical_trials' as const, phase: 'PHASE3', limit: 10 };

    const first = await tools.query_proprietary_data.execute!(args, RUN_OPTIONS);
    const second = await tools.query_proprietary_data.execute!({ ...args }, RUN_OPTIONS);

    expect(first).toMatchObject({ ok: true });
    expect(second).toMatchObject({ ok: false, reason: 'duplicate_call' });
    expect(fake.queries.filter((q) => q.table === 'clinical_trials')).toHaveLength(1);
    expect(turn.toolCalls.map((c) => c.outcome)).toEqual(['ok', 'duplicate_call']);
  });

  it('lets a call with different arguments through', async () => {
    const turn = createTurnState();
    fake = createFakeSupabase({ clinical_trials: { rows: [TRIAL_ROW] } });
    const tools = buildSupabaseTools({ ...REQUEST, turn });

    await tools.query_proprietary_data.execute!({ table: 'clinical_trials', phase: 'PHASE3', limit: 10 }, RUN_OPTIONS);
    const second = await tools.query_proprietary_data.execute!({ table: 'clinical_trials', phase: 'PHASE3', limit: 500 }, RUN_OPTIONS);

    expect(second).toMatchObject({ ok: true });
  });
});

describe('applyTrialKeys', () => {
  it('throws rather than silently dropping nctIds on a table with no trial key', () => {
    const query = createFakeSupabase().from('approved_therapies').select('treatment_name');
    expect(() => applyTrialKeys(query, 'approved_therapies', ['NCT00006368'])).toThrow(/no trial key/);
  });
});
