import { describe, expect, it } from 'vitest';
import { simulateReadableStream, type UIMessage } from 'ai';
import { MockLanguageModelV3 } from 'ai/test';
import { createAgent, declinedNotice, DECLINED_NOTICE, lastUserText, mentionsNct, MAX_STEPS } from './agent';
import type { AgentTools } from './tools';

describe('fast path detection', () => {
  it('reads the last user message only', () => {
    const messages: UIMessage[] = [
      { id: '1', role: 'user', parts: [{ type: 'text', text: 'Tell me about NCT00006368' }] },
      { id: '2', role: 'assistant', parts: [{ type: 'text', text: 'It is a trial.' }] },
      { id: '3', role: 'user', parts: [{ type: 'text', text: 'What about phase 3 generally?' }] },
    ];
    expect(lastUserText(messages)).toBe('What about phase 3 generally?');
    expect(mentionsNct(lastUserText(messages))).toBe(false);
    expect(mentionsNct(lastUserText(messages.slice(0, 1)))).toBe(true);
  });

  it('needs a whole NCT number, not a fragment', () => {
    expect(mentionsNct('NCT123')).toBe(false);
    expect(mentionsNct('compare NCT00006368 and NCT01234567')).toBe(true);
  });

  it('keeps the step cap the route always had', () => {
    expect(MAX_STEPS).toBe(8);
  });
});

/** A model stream chunk; derived so the test needs no transitive `@ai-sdk/provider` import. */
type StreamPart = Awaited<ReturnType<MockLanguageModelV3['doStream']>>['stream'] extends ReadableStream<infer P> ? P : never;

describe('a declined turn', () => {
  // What the model provider sends when its safety filter declines: no text,
  // finish reason content-filter.
  const declining = () =>
    new MockLanguageModelV3({
      doStream: async () => ({
        stream: simulateReadableStream<StreamPart>({
          chunks: [
            { type: 'stream-start', warnings: [] },
            {
              type: 'finish',
              finishReason: { unified: 'content-filter', raw: 'refusal' },
              usage: {
                inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 0, text: 0, reasoning: 0 },
              },
            },
          ],
        }),
      }),
    });

  it('gets a notice instead of an empty answer', async () => {
    const model = declining();
    const agent = createAgent({
      instructions: 'x',
      tools: {} as AgentTools,
      model: { name: 'mock', provider: 'mock', id: 'mock', pricing: { inputPer1M: 0, outputPer1M: 0 }, create: () => model },
    });
    const result = await agent.stream({ prompt: 'q' });
    const [text, finishReason] = await Promise.all([result.text, result.finishReason]);

    expect(text).toBe('');
    expect(declinedNotice(finishReason, text)).toBe(DECLINED_NOTICE);
  });

  it('leaves a declined turn alone when it still has text, and every other turn', () => {
    expect(declinedNotice('content-filter', 'Partial answer.')).toBeUndefined();
    expect(declinedNotice('stop', '')).toBeUndefined();
  });
});
