import { describe, expect, it, vi } from 'vitest';
import { withTimeoutRetry } from './retry-timeout';

const timeout = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
const ok = { data: [1], error: null };

describe('withTimeoutRetry', () => {
  it('retries a statement timeout once and returns the retry', async () => {
    const run = vi.fn().mockResolvedValueOnce(timeout).mockResolvedValueOnce(ok);
    await expect(withTimeoutRetry(run)).resolves.toBe(ok);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second timeout', async () => {
    const run = vi.fn().mockResolvedValue(timeout);
    await expect(withTimeoutRetry(run)).resolves.toBe(timeout);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it.each([[ok], [{ data: null, error: { code: '42703', message: 'column does not exist' } }]])(
    'never retries anything else',
    async (result) => {
      const run = vi.fn().mockResolvedValue(result);
      await withTimeoutRetry(run);
      expect(run).toHaveBeenCalledTimes(1);
    },
  );
});
