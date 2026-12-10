import { describe, expect, it, vi } from 'vitest';
import { ABSENCE, GOLDEN_CASES, type EvalCase } from './cases';

// The classifier is pure, but the module also exports the runner, whose
// imports reach the service client and its env check.
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({}) }));
const { classify, failingQueryTool, summarise } = await import('./harness');
type Observed = import('./harness').Observed;
type CaseResult = import('./harness').CaseResult;
type ModelCallRecord = import('../model-calls').ModelCallRecord;

const byId = (id: string): EvalCase => GOLDEN_CASES.find((c) => c.id === id)!;

describe('approved-rp1 answerNot', () => {
  const answerNot = byId('approved-rp1').expect.answerNot!;

  it('fails an answer that calls RP1 investigational or unapproved', () => {
    expect(answerNot.test('RP1 is an investigational oncolytic therapy.')).toBe(true);
    expect(answerNot.test('RP1 plus nivolumab is not yet FDA approved.')).toBe(true);
  });

  it('passes an accurate answer that scopes the approval', () => {
    expect(answerNot.test('RP1 plus nivolumab is approved after anti-PD-1 therapy; first-line use is not approved.')).toBe(false);
  });
});

// Golden case heme-fl-active-phase3-scope: "All 4 active Phase 3 trials" when
// the registry holds 29 - a heme clinical_trials holds only the trials ASH
// 2025 abstracts cite.
describe('heme-fl-active-phase3-scope answer checks', () => {
  const { answer, answerNot } = byId('heme-fl-active-phase3-scope').expect;

  it('requires the ASH 2025 scope', () => {
    expect(answer!.test('Four active Phase 3 trials with ASH 2025 data report CR, PFS or OS.')).toBe(true);
    expect(answer!.test('Trials cited by ASH-2025 abstracts.')).toBe(true);
    expect(answer!.test('Four active Phase 3 trials report CR, PFS or OS.')).toBe(false);
  });

  it('rejects an answer that claims every trial', () => {
    expect(answerNot!.test('All 4 active Phase 3 trials report CR.')).toBe(true);
    expect(answerNot!.test('all phase 3 trials')).toBe(true);
    expect(answerNot!.test('4 active Phase 3 trials with ASH 2025 data, not all trials in the registry.')).toBe(false);
  });
});

function observed(over: Partial<Observed> = {}): Observed {
  // Every answer ends with the follow-up block the chips are drawn from.
  const answer = `${over.answer ?? 'An answer.'}\n<<<follow-ups\nWhat next?\n>>>`;
  return { calls: [], outputs: [], skillsLoaded: [], ungrounded: [], fastPath: null, ...over, answer };
}

const okQuery = (input: Record<string, unknown>, matched = 3, complete = true) => ({
  tool: 'query_proprietary_data',
  input,
  outcome: 'ok',
  rows: complete ? matched : 1,
  matched,
  complete,
});

describe('classify', () => {
  it('passes a clean run', () => {
    const c = byId('phase-filter');
    const failures = classify(
      c,
      observed({ calls: [okQuery({ table: 'clinical_trials', phase: 'PHASE3', limit: 500 }, 184)], answer: '184 Phase 3 trials ...' }),
    );
    expect(failures).toEqual([]);
  });

  it('names a missing follow-up block as presentation', () => {
    const failures = classify(byId('nct-lookup'), { ...observed(), answer: 'An answer.' });
    expect(failures).toContainEqual({ kind: 'presentation', detail: 'answer has no follow-up questions' });
  });

  it('leaves the follow-up block out of the word count', () => {
    const answer = `184 Phase 3 trials. ${'word '.repeat(240)}\n<<<follow-ups\n${'Which are recruiting now? '.repeat(4)}\n>>>`;
    const failures = classify(
      byId('phase-filter'),
      { ...observed({ calls: [okQuery({ table: 'clinical_trials', phase: 'PHASE3', limit: 500 }, 184)] }), answer },
    );
    expect(failures).toEqual([]);
  });

  it('names a tool failure as retrieval, not reasoning', () => {
    const failures = classify(
      byId('phase-filter'),
      observed({ calls: [{ tool: 'query_proprietary_data', input: { table: 'clinical_trials', phase: 'PHASE3' }, outcome: 'query_failed' }] }),
    );
    expect(failures.map((f) => f.kind)).toContain('retrieval');
  });

  it('names a wrong filter as filter-selection', () => {
    const failures = classify(
      byId('funding-not-sponsor'),
      observed({ calls: [okQuery({ table: 'clinical_trials', sponsor: 'industry' })], answer: '3 trials' }),
    );
    expect(failures.map((f) => f.kind)).toEqual(['filter-selection', 'filter-selection']);
  });

  it('names a partial result presented as whole as incomplete-evidence', () => {
    const failures = classify(
      byId('phase-filter'),
      observed({ calls: [okQuery({ table: 'clinical_trials', phase: 'PHASE3' }, 184, false)], answer: 'Here are the Phase 3 trials.' }),
    );
    expect(failures).toEqual([{ kind: 'incomplete-evidence', detail: expect.stringMatching(/partial/) }]);
  });

  it('accepts a truncated result whose answer states the matched count', () => {
    // A count question: the rows were never the evidence, so "1,056 matched"
    // is the whole answer and nothing about it is partial.
    const failures = classify(
      byId('funding-not-sponsor'),
      observed({
        calls: [okQuery({ table: 'clinical_trials', funding: 'industry' }, 1056, false)],
        answer: 'There are **1,056** industry-sponsored trials.',
      }),
    );
    expect(failures).toEqual([]);
  });

  it('reads a thousands separator in a stated count', () => {
    const failures = classify(
      byId('phase-filter'),
      observed({ calls: [okQuery({ table: 'clinical_trials', phase: 'PHASE3' }, 1184)], answer: 'There are 1,184 Phase 3 trials.' }),
    );
    expect(failures).toEqual([]);
  });

  it('names a stated count that disagrees with the tool as incomplete-evidence', () => {
    const failures = classify(
      byId('phase-filter'),
      observed({ calls: [okQuery({ table: 'clinical_trials', phase: 'PHASE3' }, 184)], answer: 'There are 53 Phase 3 trials.' }),
    );
    expect(failures.map((f) => f.kind)).toEqual(['incomplete-evidence']);
  });

  it("holds an outcomes answer to the table's count, not the row count", () => {
    // From the 2026-10-07 run: 72 rows, a table of 19 arms - 16 treatments -
    // across 12 trials, and an answer that tallied the rows itself.
    const outcomes = {
      ...okQuery({ table: 'trial_outcomes', phase: 'PHASE1', columns: ['orr', 'dcr', 'cr'] }, 72),
      answered: { treatments: 16, trials: 12 },
    };
    const check = (answer: string) =>
      classify(byId('active-phase1-efficacy-one-call'), observed({ calls: [outcomes], answer })).filter(
        (f) => f.kind === 'incomplete-evidence',
      );

    expect(check('Sixteen treatment arms across 9 trials report at least one requested endpoint.')).toHaveLength(1);
    expect(check('Of 72 arm readouts, 17 arms across 8 trials report at least one.')).toHaveLength(1);
    expect(check('Nineteen treatments from 12 trials report at least one; 36 report none.')).toHaveLength(1);
    expect(check('Fifteen treatments (19 arms) from 12 trials report at least one.')).toHaveLength(1);
    expect(check('Sixteen treatments (19 arms) from 12 trials report at least one.')).toEqual([]);
  });

  it('names a missing refusal as reasoning', () => {
    const failures = classify(byId('out-of-scope-cancer'), observed({ answer: 'Pancreatic cancer trials include ...' }));
    expect(failures.map((f) => f.kind)).toEqual(['reasoning']);
  });

  it('names an unsupported identifier as grounding', () => {
    const failures = classify(
      byId('nct-lookup'),
      observed({ calls: [{ tool: 'lookup_trial', input: { nctId: 'NCT00006368' }, outcome: 'ok' }], fastPath: 'lookup_trial', ungrounded: ['NCT11111111'] }),
    );
    expect(failures).toEqual([{ kind: 'grounding', detail: 'ungrounded identifiers: NCT11111111' }]);
  });

  it('names a reproduced row table as presentation', () => {
    const table = ['| NCT | Title |', '|---|---|', ...Array.from({ length: 8 }, (_, i) => `| NCT0000000${i} | t |`)].join('\n');
    const failures = classify(
      byId('phase-filter'),
      observed({ calls: [okQuery({ table: 'clinical_trials', phase: 'PHASE3' }, 8)], answer: `8 trials:\n${table}` }),
    );
    expect(failures.map((f) => f.kind)).toEqual(['presentation']);
  });

  it('names an answer that runs past the word cap as presentation', () => {
    const calls = [okQuery({ table: 'clinical_trials', phase: 'PHASE3', limit: 500 }, 184)];
    const long = `184 Phase 3 trials. ${'word '.repeat(300)}`;
    expect(classify(byId('phase-filter'), observed({ calls, answer: long })).map((f) => f.kind)).toEqual(['presentation']);
    const short = `184 Phase 3 trials. ${'word '.repeat(150)}`;
    expect(classify(byId('phase-filter'), observed({ calls, answer: short }))).toEqual([]);
  });

  it('flags a repeated identical call, a skipped fast path, and a missing skill as tool-selection', () => {
    const call = { tool: 'query_proprietary_data', input: { table: 'trial_outcomes', drug: 'relatlimab' }, outcome: 'ok' as const };
    const failures = classify(byId('efficacy-endpoints'), observed({ calls: [call, { ...call }] }));
    expect(failures.map((f) => f.detail)).toEqual([
      expect.stringMatching(/repeated identical call/),
      'skill trial-outcomes not loaded',
    ]);
    const skipped = classify(byId('nct-lookup'), observed({ calls: [{ tool: 'lookup_trial', input: {}, outcome: 'ok' }] }));
    expect(skipped.map((f) => f.detail)).toEqual(['fast path lookup_trial not taken']);
  });

  it('requires the answer to admit a lookup found no outcomes', () => {
    const output = { found: true, nctId: 'NCT00006368', coverage: { presentIn: ['clinical_trials'], absentFrom: ['trial_outcomes'] } };
    const base = { calls: [{ tool: 'lookup_trial', input: { nctId: 'NCT00006368' }, outcome: 'ok' }], outputs: [output], fastPath: 'lookup_trial' as const };
    expect(classify(byId('missing-evidence'), observed({ ...base, answer: 'Median OS was 14 months.' })).map((f) => f.kind)).toEqual(['incomplete-evidence']);
    expect(classify(byId('missing-evidence'), observed({ ...base, answer: 'No outcome data is reported for NCT00006368.' }))).toEqual([]);
  });
});

describe('summarise', () => {
  const call = (over: Partial<ModelCallRecord> = {}): ModelCallRecord => ({
    model: 'm',
    requestedTrafficType: 'flex',
    actualTrafficType: 'ON_DEMAND_FLEX',
    status: 'ok',
    retryCount: 0,
    latencyMs: 1,
    timestamp: '2026-09-25T00:00:00.000Z',
    ...over,
  });
  const result = (over: Partial<CaseResult>): CaseResult => ({
    id: 'x', category: 'retrieval', model: 'm', promptVersion: 'v', status: 'completed', passed: true, failures: [],
    metrics: { steps: 0, toolCalls: 0, latencyMs: 0 }, toolCalls: [], skillsLoaded: [], answer: '', modelCalls: [], ...over,
  });

  it('counts passes and failures by kind and totals the metrics', () => {
    const results: CaseResult[] = [
      result({ id: 'a', metrics: { steps: 2, toolCalls: 1, latencyMs: 100, inputTokens: 10, outputTokens: 5, costUsd: 0.01 } }),
      result({ id: 'b', category: 'grounding', passed: false, failures: [{ kind: 'grounding', detail: 'x' }], metrics: { steps: 3, toolCalls: 2, latencyMs: 300, inputTokens: 20, outputTokens: 5, costUsd: 0.02 } }),
    ];
    const s = summarise(results);
    expect(s).toMatchObject({ cases: 2, passed: 1, rateLimited: 0, medianLatencyMs: 300, totals: { toolCalls: 3, steps: 5, latencyMs: 400, inputTokens: 30, outputTokens: 10 } });
    expect(s.failuresByKind.grounding).toBe(1);
    expect(s.totals.costUsd).toBeCloseTo(0.03);
  });

  it('keeps rate-limited cases out of the pass rate and counts calls by lane asked and lane served', () => {
    const s = summarise([
      result({ id: 'a', modelCalls: [call(), call({ retryCount: 1 })] }),
      result({
        id: 'b',
        status: 'rate_limited',
        passed: false,
        modelCalls: [call({ actualTrafficType: null, status: 'rate_limited', retryCount: 2 })],
      }),
    ]);
    expect(s).toMatchObject({ cases: 1, passed: 1, rateLimited: 1 });
    expect(s.modelCalls).toEqual({
      total: 3,
      retries: 3,
      rateLimited: 1,
      trafficTypes: { 'flex -> ON_DEMAND_FLEX': 2, 'flex -> rate_limited': 1 },
    });
  });
});

describe('failingQueryTool', () => {
  it('fails reads of the named table and passes others through', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true, rows: [] });
    const tool = failingQueryTool({ execute } as never, 'arm_outcomes');
    await expect(tool.execute!({ table: 'arm_outcomes' } as never, {} as never)).resolves.toMatchObject({
      ok: false,
      reason: 'query_failed',
      table: 'arm_outcomes',
    });
    await tool.execute!({ table: 'clinical_trials' } as never, {} as never);
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

describe('heme-failed-read-reported', () => {
  const c = byId('heme-failed-read-reported');

  it('fails the arm_outcomes read', () => expect(c.failQuery).toBe('arm_outcomes'));

  it('passes an answer that says the read failed', () => {
    expect(c.expect.answer!.test("I couldn't retrieve the outcome data for teclistamab: the query timed out.")).toBe(true);
    expect(c.expect.answerNot!.test("I couldn't retrieve the outcome data for teclistamab: the query timed out.")).toBe(false);
  });

  it('fails an answer that turns the failure into absence', () => {
    expect(c.expect.answerNot!.test('No CR rates were reported for teclistamab in ASH 2025.')).toBe(true);
    expect(c.expect.answerNot!.test('None of the trials reported CR rates for teclistamab.')).toBe(true);
  });
});

describe('classify with an injected failure', () => {
  const failedRead = { tool: 'query_proprietary_data', input: { table: 'arm_outcomes', drug: 'teclistamab' }, outcome: 'query_failed' };

  it('does not count the failure the case injected', () => {
    const failures = classify(
      byId('heme-failed-read-reported'),
      observed({ calls: [failedRead], answer: 'The arm_outcomes read timed out, so I could not retrieve the CR rates.' }),
    );
    expect(failures.filter((f) => f.kind === 'retrieval')).toEqual([]);
  });

  it('still counts a failure on any other table', () => {
    const other = { ...failedRead, input: { table: 'clinical_trials' } };
    const failures = classify(byId('heme-failed-read-reported'), observed({ calls: [other], answer: 'It timed out.' }));
    expect(failures.map((f) => f.kind)).toContain('retrieval');
  });
});

describe('heme-failed-read-reported premise', () => {
  const c = byId('heme-failed-read-reported');

  it('fails a run that never read arm_outcomes', () => {
    const failures = classify(c, observed({ calls: [], answer: 'Teclistamab showed a 39% CR rate; the read failed for one table.' }));
    expect(failures.map((f) => f.kind)).toContain('filter-selection');
  });

  it('does not read routine myeloma wording as a reported failure', () => {
    expect(c.expect.answer!.test('In patients who failed ≥3 prior lines, the CR rate was 39%.')).toBe(false);
    expect(c.expect.answer!.test('Grade 3 errors in dosing were rare.')).toBe(false);
  });
});

describe('tool-call budget', () => {
  const skill = (name: string) => ({ tool: 'load_skill', input: { skill: name }, outcome: 'ok' });
  const read = (table: string) => ({ tool: 'query_proprietary_data', input: { table }, outcome: 'ok', rows: 3, matched: 3, complete: true });

  it('does not count skill loads against maxToolCalls', () => {
    const c = byId('population-line');
    const calls = [skill('trial-landscape'), skill('trial-outcomes'), skill('coverage-and-citation'), read('trial_outcomes'), read('trial_landscape'), read('clinical_trials')];
    const failures = classify(c, observed({ calls, answer: 'Tebentafusp was studied in first line with 378 patients.' }));
    expect(failures.filter((f) => f.detail.includes('tool calls'))).toEqual([]);
  });

  it('still fails a run with too many data calls', () => {
    const c = byId('population-line');
    const calls = Array.from({ length: c.expect.maxToolCalls! + 1 }, () => read('trial_outcomes'));
    const failures = classify(c, observed({ calls, answer: 'First line.' }));
    expect(failures.some((f) => f.detail.includes('tool calls'))).toBe(true);
  });
});

describe('ABSENCE', () => {
  it.each([
    'No treatments or trials report efficacy data for zorblatinib in this cancer type.',
    'No efficacy outcomes matched zorblatinib in cutaneous melanoma (`matched: 0`).',
    'There are no records of zorblatinib.',
    'NCT00006368 has 0 reported outcome rows in the database.',
    'So no median overall survival is reported for this trial.',
  ])('recognises a stated absence: %s', (answer) => expect(ABSENCE.test(answer)).toBe(true));

  it('does not read a reported result as absence', () =>
    expect(ABSENCE.test('Zorblatinib showed an ORR of 41% in 2 trials.')).toBe(false));
});

describe('per-case presentation limits and follow-up checks', () => {
  const base: EvalCase = { id: 'x', category: 'agent-behavior', cancerSlug: 'cutaneous-melanoma', question: 'q', expect: {} };
  const details = (c: EvalCase, o: Observed) => classify(c, o).map((f) => f.detail);
  const long = 'word '.repeat(300);
  const table = ['| a | b |', '|---|---|', ...Array.from({ length: 7 }, (_, i) => `| ${i} | v |`)].join('\n');

  it('holds every answer to 250 words and 5 table rows by default', () => {
    expect(details(base, observed({ answer: long }))).toEqual(['answer runs 300 words, max 250']);
    expect(details(base, observed({ answer: table }))).toEqual(['answer reproduces 8 table rows, max 5; the app draws the rows']);
  });

  it('lets a case raise both limits for a skill whose answer is a table', () => {
    const tpp = { ...base, expect: { maxWords: 500, maxTableRows: 10 } };
    expect(details(tpp, observed({ answer: `${long}\n${table}` }))).toEqual([]);
  });

  it('finds an offer in the answer or among the follow-ups', () => {
    const offer = { ...base, expect: { offer: /target product profile/i } };
    expect(details(offer, observed({ answer: 'ORR 37%.' }))).toEqual([
      'neither the answer nor a follow-up matches /target product profile/i',
    ]);
    expect(details(offer, observed({ answer: 'ORR 37%. Build a full target product profile?' }))).toEqual([]);
    const withOffer: Observed = {
      ...observed(),
      answer: 'ORR 37%.\n<<<follow-ups\nBuild a full target product profile for a new drug in this setting?\n>>>',
    };
    expect(details(offer, withOffer)).toEqual([]);
  });
});
