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

  it('hides a marker still arriving on the last line', () => {
    expect(splitFollowUps('Answer.\n\n<<<fol').body).toBe('Answer.');
    expect(splitFollowUps('Answer.\n\n<').body).toBe('Answer.');
    expect(splitFollowUps('Answer ends <<').body).toBe('Answer ends <<');
  });

  it('keeps a leading number that is not a list marker', () => {
    expect(splitFollowUps('A\n<<<follow-ups\n1.5 mg/kg or 3 mg/kg: which has better ORR?\n>>>').followUps).toEqual([
      '1.5 mg/kg or 3 mg/kg: which has better ORR?',
    ]);
  });

  it('drops a repeated question before capping', () => {
    const text = 'A\n<<<follow-ups\nWhat about OS?\n- What about OS?\nWhich are Phase 3?\n>>>';
    expect(splitFollowUps(text).followUps).toEqual(['What about OS?', 'Which are Phase 3?']);
  });

  it('no block -> unchanged', () => {
    expect(splitFollowUps('Answer with a > sign.')).toEqual({ body: 'Answer with a > sign.', followUps: [] });
  });

  it('caps at three and trims bullets', () => {
    const text = 'A\n<<<follow-ups\n- one\n* two\n1. three\n2) four\n>>>';
    expect(splitFollowUps(text).followUps).toEqual(['one', 'two', 'three']);
  });
});
