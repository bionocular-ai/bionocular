/** Postgres `query_canceled`: the statement ran past the role's statement_timeout. */
const STATEMENT_TIMEOUT = '57014';

/**
 * Runs a PostgREST read, and runs it once more if the first attempt hit the
 * statement timeout. Any other result, error or not, comes back as it is.
 *
 * `run` must build a fresh request on each call: a PostgREST builder sends a
 * new request every time it is awaited, so `() => query` is enough.
 *
 * ponytail: one retry hides a slow view; the fix is an index or materialized
 * view on arm_outcomes (follow-up spec).
 */
export async function withTimeoutRetry<T extends { error: { code?: string } | null }>(
  run: () => PromiseLike<T>,
): Promise<T> {
  const first = await run();
  return first.error?.code === STATEMENT_TIMEOUT ? run() : first;
}
