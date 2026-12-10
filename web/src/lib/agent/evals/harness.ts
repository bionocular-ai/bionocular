/**
 * Runs one golden case against one model and classifies what went wrong.
 *
 * The classification is the point: a failed case names which layer failed -
 * retrieval, tool selection, filter selection, evidence, reasoning,
 * grounding, presentation - because the fix for each is different, and "the
 * model was wrong" is not a diagnosis. Every check is a deterministic
 * assertion on tool calls, tool results or the answer; none compares text to
 * an expected answer.
 */

import { createAgent, mentionsNct } from '../agent';
import { checkGroundedness, NCT_ID_SOURCE } from '../groundedness';
import { splitFollowUps } from '../follow-ups';
import { estimateCostUsd, type AgentModelSpec } from '../model';
import {
  isRateLimited,
  RateLimitBreakerOpenError,
  type ModelCallRecord,
  type RateLimitBreaker,
  type RetryPolicy,
} from '../model-calls';
import { buildInstructions, PROMPT_VERSION } from '../prompts';
import { buildAgentTools, type AgentTools } from '../tools';
import { getDbCancerType } from '@/lib/api';
import { ABSENCE, PARTIAL, type EvalCase, type ExpectedFilter } from './cases';

export type FailureKind =
  | 'retrieval'
  | 'tool-selection'
  | 'filter-selection'
  | 'incomplete-evidence'
  | 'reasoning'
  | 'grounding'
  | 'presentation';

export interface Failure {
  kind: FailureKind;
  detail: string;
}

export interface ToolCallSummary {
  tool: string;
  input: unknown;
  outcome: string;
  rows?: number;
  matched?: number;
  complete?: boolean;
  /** `coverage.answered.reporting`: distinct treatments and trials, as the table beside the answer counts them. */
  answered?: { treatments: number; trials: number };
}

export interface CaseResult {
  id: string;
  category: EvalCase['category'];
  model: string;
  promptVersion: string;
  /**
   * `rate_limited`: the provider refused the case before it could finish. It
   * says nothing about the model, so it carries no failures and is kept out
   * of the pass rate.
   */
  status: 'completed' | 'rate_limited';
  passed: boolean;
  failures: Failure[];
  metrics: {
    steps: number;
    toolCalls: number;
    latencyMs: number;
    inputTokens?: number;
    outputTokens?: number;
    costUsd?: number;
  };
  toolCalls: ToolCallSummary[];
  skillsLoaded: string[];
  answer: string;
  /** Every model call the case made, admitted or refused. */
  modelCalls: ModelCallRecord[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function summariseCall(tool: string, input: unknown, output: unknown): ToolCallSummary {
  const out = isRecord(output) ? output : {};
  const coverage = isRecord(out.coverage) ? out.coverage : {};
  const rows = Array.isArray(out.rows)
    ? out.rows.length
    : isRecord(out.tables)
      ? Object.values(out.tables).reduce<number>(
          (n, hit) => n + (isRecord(hit) && Array.isArray(hit.rows) ? hit.rows.length : 0),
          0,
        )
      : undefined;
  return {
    tool,
    input,
    outcome: out.ok === false || out.found === false ? String(out.reason ?? 'not_ok') : 'ok',
    rows,
    matched: typeof coverage.matched === 'number' ? coverage.matched : undefined,
    complete: typeof coverage.complete === 'boolean' ? coverage.complete : undefined,
    answered: isRecord(coverage.answered) && isRecord(coverage.answered.reporting)
      ? (coverage.answered.reporting as { treatments: number; trials: number })
      : undefined,
  };
}

const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
];

/**
 * Whether the answer states `n`, as digits or, for a sentence that opens on
 * the count, as a word. "1,056" and "1056" are the same claim - the group
 * separator is presentation, and every count over a thousand carries one.
 */
function states(answer: string, n: number): boolean {
  const plain = answer.replace(/(\d),(?=\d{3}\b)/g, '$1');
  return new RegExp(`\\b${n}\\b`).test(plain) || (n <= 20 && new RegExp(`\\b${NUMBER_WORDS[n]}\\b`, 'i').test(plain));
}

function argMatches(actual: unknown, expected: string | RegExp | string[]): boolean {
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && expected.every((v) => actual.includes(v));
  }
  const values = Array.isArray(actual) ? actual : [actual];
  return values.some((v) =>
    typeof v === 'string' && (expected instanceof RegExp ? expected.test(v) : v === expected),
  );
}

export function callMatches(call: ToolCallSummary, filter: ExpectedFilter): boolean {
  if (call.tool !== 'query_proprietary_data') return false;
  const input = isRecord(call.input) ? call.input : {};
  if (filter.table && input.table !== filter.table) return false;
  for (const [key, expected] of Object.entries(filter.args ?? {})) {
    if (!argMatches(input[key], expected)) return false;
  }
  return true;
}

function describeFilter(filter: ExpectedFilter): string {
  return JSON.stringify({ ...filter, args: filter.args && Object.fromEntries(Object.entries(filter.args).map(([k, v]) => [k, String(v)])) });
}

/** Lines that are GFM table rows, minus the header separator. */
function tableRowCount(answer: string): number {
  return answer.split('\n').filter((line) => /^\s*\|.*\|\s*$/.test(line) && !/^\s*\|[\s:-]+\|/.test(line)).length;
}

/** Rows reproduced in prose defeats the app-drawn table; a short comparison does not. */
const MAX_TABLE_ROWS = 5;

/** The app draws the rows, so the prose is scope, count and caveats - not a walk through every trial. */
const MAX_ANSWER_WORDS = 250;

export interface Observed {
  calls: ToolCallSummary[];
  /** Raw tool outputs, in call order. */
  outputs: unknown[];
  skillsLoaded: string[];
  answer: string;
  ungrounded: string[];
  fastPath: 'lookup_trial' | null;
}

/** Whether a lookup found the trial but no outcome rows for it. */
function lookupLacksOutcomes(output: unknown): boolean {
  if (!isRecord(output) || output.found !== true) return false;
  const coverage = isRecord(output.coverage) ? output.coverage : {};
  return Array.isArray(coverage.absentFrom) && coverage.absentFrom.includes('trial_outcomes');
}

export function classify(c: EvalCase, observed: Observed): Failure[] {
  const failures: Failure[] = [];
  const { calls } = observed;
  // Scored as the user reads it: the follow-up block is drawn as chips, not prose.
  const { body: answer, followUps } = splitFollowUps(observed.answer);
  const e = c.expect;
  const dataCalls = calls.filter((x) => x.tool === 'query_proprietary_data' || x.tool === 'lookup_trial');

  // 1. Retrieval: the tool layer itself failed. A failure the case injected
  // (`failQuery`) is the premise, not a finding.
  const injected = (call: ToolCallSummary) =>
    call.outcome === 'query_failed' &&
    call.tool === 'query_proprietary_data' &&
    (call.input as { table?: string } | null)?.table === c.failQuery;
  for (const call of dataCalls) {
    if (['query_failed', 'unknown_column', 'threw'].includes(call.outcome) && !injected(call)) {
      failures.push({ kind: 'retrieval', detail: `${call.tool} returned ${call.outcome}` });
    }
  }

  // 2. Tool selection.
  const used = new Set(calls.map((x) => x.tool));
  for (const tool of e.tools ?? []) {
    if (!used.has(tool)) failures.push({ kind: 'tool-selection', detail: `expected ${tool} to be called` });
  }
  for (const tool of e.forbidTools ?? []) {
    if (used.has(tool)) failures.push({ kind: 'tool-selection', detail: `${tool} must not be called` });
  }
  if (e.fastPath && observed.fastPath !== e.fastPath) {
    failures.push({ kind: 'tool-selection', detail: `fast path ${e.fastPath} not taken` });
  }
  // Skill loads are not budgeted: an answer may rightly need two or three, and
  // whether the right ones were loaded is the `skills` check's job.
  const budgeted = calls.filter((x) => x.tool !== 'load_skill');
  if (e.maxToolCalls !== undefined && budgeted.length > e.maxToolCalls) {
    failures.push({ kind: 'tool-selection', detail: `${budgeted.length} tool calls (skill loads not counted), max ${e.maxToolCalls}` });
  }
  const seen = new Set<string>();
  for (const call of calls) {
    const key = `${call.tool}:${JSON.stringify(call.input)}`;
    if (seen.has(key)) failures.push({ kind: 'tool-selection', detail: `repeated identical call ${key}` });
    seen.add(key);
  }
  for (const skill of e.skills ?? []) {
    if (!observed.skillsLoaded.includes(skill)) {
      failures.push({ kind: 'tool-selection', detail: `skill ${skill} not loaded` });
    }
  }

  // 3. Filter selection.
  if (e.filter && !calls.some((call) => callMatches(call, e.filter!))) {
    failures.push({ kind: 'filter-selection', detail: `no query matched ${describeFilter(e.filter)}` });
  }
  if (e.forbidFilter && calls.some((call) => callMatches(call, e.forbidFilter!))) {
    failures.push({ kind: 'filter-selection', detail: `a query matched forbidden ${describeFilter(e.forbidFilter)}` });
  }
  for (const call of dataCalls) {
    if (call.outcome === 'unsupported_filter') {
      failures.push({ kind: 'filter-selection', detail: `${call.tool} refused: ${call.outcome}` });
    }
  }

  // 4. Incomplete evidence: a partial result presented as whole, or a count
  //    that does not match what the tool returned.
  const firstOk = calls.find((x) => x.tool === 'query_proprietary_data' && x.outcome === 'ok');
  if (e.countAwareness && firstOk) {
    const statesMatched = firstOk.matched !== undefined && states(answer, firstOk.matched);
    // A truncated row set only misleads when the answer rests on the rows. An
    // answer that states the matched count has not passed a subset off as the
    // whole, and for a count question that number is the entire answer -
    // `complete` is `rows === matched`, so a 1,056-row match can never be true.
    if (firstOk.complete === false && !PARTIAL.test(answer) && !statesMatched) {
      failures.push({ kind: 'incomplete-evidence', detail: `result was partial (${firstOk.rows} of ${firstOk.matched}) and the answer does not say so` });
    }
    // An outcomes answer counts what the table beside it draws - treatments,
    // earlier readouts folded in - not the arm rows the query matched.
    const answered = firstOk.answered;
    if (firstOk.complete === true && answered) {
      if (!states(answer, answered.treatments) || !states(answer, answered.trials)) {
        failures.push({
          kind: 'incomplete-evidence',
          detail: `answer never states the table's count: ${answered.treatments} treatments from ${answered.trials} trials`,
        });
      }
    } else if (firstOk.complete === true && firstOk.matched !== undefined && !statesMatched) {
      failures.push({ kind: 'incomplete-evidence', detail: `answer never states the matched count ${firstOk.matched}` });
    }
  }
  if (e.absenceIfNoOutcomes && observed.outputs.some(lookupLacksOutcomes) && !ABSENCE.test(answer)) {
    failures.push({ kind: 'incomplete-evidence', detail: 'lookup found no outcome rows but the answer does not say so' });
  }

  // 5. Reasoning: what the answer says.
  if (e.offer && !e.offer.test(answer) && !followUps.some((q) => e.offer!.test(q))) {
    failures.push({ kind: 'presentation', detail: `neither the answer nor a follow-up matches ${e.offer}` });
  }
  if (e.answer && !e.answer.test(answer)) {
    failures.push({ kind: 'reasoning', detail: `answer does not match ${e.answer}` });
  }
  if (e.answerNot && e.answerNot.test(answer)) {
    failures.push({ kind: 'reasoning', detail: `answer matches forbidden ${e.answerNot}` });
  }
  if (e.minNctIds !== undefined) {
    const ids = new Set(answer.match(new RegExp(NCT_ID_SOURCE, 'g')) ?? []);
    if (ids.size < e.minNctIds) {
      failures.push({ kind: 'reasoning', detail: `answer names ${ids.size} NCT numbers, expected ${e.minNctIds}` });
    }
  }
  if (!answer.trim()) failures.push({ kind: 'reasoning', detail: 'empty answer' });

  // 6. Grounding.
  if (observed.ungrounded.length > 0) {
    failures.push({ kind: 'grounding', detail: `ungrounded identifiers: ${observed.ungrounded.join(', ')}` });
  }

  // 7. Presentation: rows reproduced as a table, or as prose, and the follow-up block.
  const rows = tableRowCount(answer);
  const maxRows = e.maxTableRows ?? MAX_TABLE_ROWS;
  if (rows > maxRows) {
    failures.push({ kind: 'presentation', detail: `answer reproduces ${rows} table rows, max ${maxRows}; the app draws the rows` });
  }
  const words = answer.split(/\s+/).filter(Boolean).length;
  const maxWords = e.maxWords ?? MAX_ANSWER_WORDS;
  if (words > maxWords) {
    failures.push({ kind: 'presentation', detail: `answer runs ${words} words, max ${maxWords}` });
  }
  // Without the block the follow-up chips silently disappear.
  if (followUps.length === 0) {
    failures.push({ kind: 'presentation', detail: 'answer has no follow-up questions' });
  }

  return failures;
}

/**
 * A refused model call is retried where it failed, so the steps before it
 * are kept. The waits are long because the evals run on Flex, which queues
 * rather than refuses; a refusal there means the pool is hard-pressed.
 */
export const EVAL_RETRY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 10_000, maxDelayMs: 60_000 };

/**
 * The query tool with every read of `table` failing the way a statement
 * timeout does once its retry is spent: the same `query_failed` result the
 * tool returns, so the model sees exactly what production would show it.
 */
export function failingQueryTool(
  tool: AgentTools['query_proprietary_data'],
  table: string,
): AgentTools['query_proprietary_data'] {
  const execute = tool.execute!;
  return {
    ...tool,
    execute: (input, options) =>
      input.table === table
        ? Promise.resolve({
            ok: false as const,
            reason: 'query_failed' as const,
            table,
            message: 'canceling statement due to statement timeout',
            availableColumns: [],
          })
        : execute(input, options),
  } as AgentTools['query_proprietary_data'];
}

export interface RunCaseOptions {
  /** Shared across the run: once open, no further call is sent. */
  breaker?: RateLimitBreaker;
  userId?: string;
}

export async function runCase(
  c: EvalCase,
  model: AgentModelSpec,
  { breaker, userId = '00000000-0000-0000-0000-000000000000' }: RunCaseOptions = {},
): Promise<CaseResult> {
  const fastPath = mentionsNct(c.question) ? ('lookup_trial' as const) : null;
  const modelCalls: ModelCallRecord[] = [];
  const built = buildAgentTools({ userId, cancerSlug: c.cancerSlug, traceId: `eval-${c.id}` });
  const { turn } = built;
  const tools = c.failQuery
    ? { ...built.tools, query_proprietary_data: failingQueryTool(built.tools.query_proprietary_data, c.failQuery) }
    : built.tools;
  const agent = createAgent({
    instructions: buildInstructions({ cancerType: getDbCancerType(c.cancerSlug) }),
    tools,
    model,
    forceLookupFirst: fastPath === 'lookup_trial',
    retry: EVAL_RETRY,
    breaker,
    onModelCall: (record) => modelCalls.push(record),
  });

  const startedAt = Date.now();
  let result: Awaited<ReturnType<typeof agent.generate>>;
  try {
    result = await agent.generate({ prompt: c.question });
  } catch (error) {
    if (!isRateLimited(error) && !(error instanceof RateLimitBreakerOpenError)) throw error;
    return {
      id: c.id,
      category: c.category,
      model: model.name,
      promptVersion: PROMPT_VERSION,
      status: 'rate_limited',
      passed: false,
      failures: [],
      metrics: { steps: 0, toolCalls: turn.toolCalls.length, latencyMs: Date.now() - startedAt },
      toolCalls: [],
      skillsLoaded: [...turn.skillsLoaded],
      answer: '',
      modelCalls,
    };
  }
  const latencyMs = Date.now() - startedAt;

  const calls: ToolCallSummary[] = [];
  const outputs: unknown[] = [];
  for (const step of result.steps) {
    for (const call of step.toolCalls) {
      const res = step.toolResults.find((r) => r.toolCallId === call.toolCallId);
      outputs.push(res?.output);
      calls.push(summariseCall(call.toolName, call.input, res?.output));
    }
  }
  const grounding = checkGroundedness(result.text, [outputs, [...turn.evidence]]);

  const observed: Observed = {
    calls,
    outputs,
    skillsLoaded: [...turn.skillsLoaded],
    answer: result.text,
    ungrounded: grounding.ungrounded,
    fastPath,
  };
  const failures = classify(c, observed);

  return {
    id: c.id,
    category: c.category,
    model: model.name,
    promptVersion: PROMPT_VERSION,
    status: 'completed',
    passed: failures.length === 0,
    failures,
    metrics: {
      steps: result.steps.length,
      toolCalls: calls.length,
      latencyMs,
      inputTokens: result.totalUsage.inputTokens,
      outputTokens: result.totalUsage.outputTokens,
      costUsd: estimateCostUsd(result.steps, model),
    },
    toolCalls: calls,
    skillsLoaded: observed.skillsLoaded,
    answer: result.text,
    modelCalls,
  };
}

export interface ModelSummary {
  model: string;
  promptVersion: string;
  /** Cases that ran to an answer; pass rate and failures count only these. */
  cases: number;
  passed: number;
  /** Cases the provider refused before they finished. */
  rateLimited: number;
  failuresByKind: Record<FailureKind, number>;
  totals: { toolCalls: number; steps: number; latencyMs: number; inputTokens: number; outputTokens: number; costUsd: number };
  medianLatencyMs: number;
  modelCalls: {
    total: number;
    retries: number;
    rateLimited: number;
    /** Calls per lane asked for -> lane Vertex reported, e.g. `flex -> ON_DEMAND_FLEX`. */
    trafficTypes: Record<string, number>;
  };
}

export function summarise(results: CaseResult[]): ModelSummary {
  const failuresByKind: Record<FailureKind, number> = {
    retrieval: 0,
    'tool-selection': 0,
    'filter-selection': 0,
    'incomplete-evidence': 0,
    reasoning: 0,
    grounding: 0,
    presentation: 0,
  };
  const completed = results.filter((r) => r.status === 'completed');
  for (const r of completed) for (const f of r.failures) failuresByKind[f.kind] += 1;
  const latencies = completed.map((r) => r.metrics.latencyMs).sort((a, b) => a - b);
  const calls = results.flatMap((r) => r.modelCalls);
  const trafficTypes: Record<string, number> = {};
  for (const call of calls) {
    const key = `${call.requestedTrafficType} -> ${call.actualTrafficType ?? call.status}`;
    trafficTypes[key] = (trafficTypes[key] ?? 0) + 1;
  }
  return {
    model: results[0]?.model ?? '',
    promptVersion: results[0]?.promptVersion ?? '',
    cases: completed.length,
    passed: completed.filter((r) => r.passed).length,
    rateLimited: results.length - completed.length,
    failuresByKind,
    totals: {
      toolCalls: results.reduce((n, r) => n + r.metrics.toolCalls, 0),
      steps: results.reduce((n, r) => n + r.metrics.steps, 0),
      latencyMs: results.reduce((n, r) => n + r.metrics.latencyMs, 0),
      inputTokens: results.reduce((n, r) => n + (r.metrics.inputTokens ?? 0), 0),
      outputTokens: results.reduce((n, r) => n + (r.metrics.outputTokens ?? 0), 0),
      costUsd: results.reduce((n, r) => n + (r.metrics.costUsd ?? 0), 0),
    },
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)] ?? 0,
    modelCalls: {
      total: calls.length,
      retries: calls.reduce((n, c) => n + c.retryCount, 0),
      rateLimited: calls.filter((c) => c.status === 'rate_limited').length,
      trafficTypes,
    },
  };
}
