import { describe, expect, it } from 'vitest';
import { splitFollowUps } from './follow-ups';

describe('splitFollowUps', () => {
  it('splits a closed block', () => {
    const text = 'Answer.\n\n<<<follow-ups\nWhat about OS?\nWhich are Phase 3?\n>>>';
    expect(splitFollowUps(text)).toEqual({ body: 'Answer.', followUps: ['What about OS?', 'Which are Phase 3?'] });
  });

  it('hides an unclosed block while streaming', () => {
    expect(splitFollowUps('Answer.\n\n<<<follow-ups\nWhat ab')).toEqual({ body: 'Answer.', followUps: [] });
  });

  it('no block -> unchanged', () => {
    expect(splitFollowUps('Answer with a > sign.')).toEqual({ body: 'Answer with a > sign.', followUps: [] });
  });

  it('caps at three and trims bullets', () => {
    const text = 'A\n<<<follow-ups\n- one\n* two\n1. three\n2) four\n>>>';
    expect(splitFollowUps(text).followUps).toEqual(['one', 'two', 'three']);
  });
});
