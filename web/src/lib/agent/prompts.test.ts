import { describe, expect, it } from 'vitest';
import { buildInstructions } from './prompts';
import { describeSkills, skillsFor } from './skills';

describe('instructions', () => {
  const text = buildInstructions({ cancerType: 'Uveal Melanoma' });

  it('names the scope the route pinned, and nothing else about what the database holds', () => {
    expect(text).toContain('scoped to Uveal Melanoma');
    // The enumerated cancer list and the measured row counts used to live
    // here; they are data, and data reaches the model through tools.
    expect(text).not.toMatch(/Merkel|basal cell|acral/i);
    expect(text).not.toMatch(/\b\d{1,3}(,\d{3})+\b/);
    expect(text).not.toMatch(/\b\d+ rows\b/);
  });

  it('tells the model the app draws the rows, so it reasons rather than transcribes', () => {
    expect(text).toMatch(/Do not reproduce rows/);
    expect(text).not.toMatch(/tables when comparing/);
  });

  it('stays small: rules that hold every turn, plus one line per skill', () => {
    // Capped in two parts rather than one total: a single total had 6 chars
    // left with three skills, so it forbade any fourth skill however short.
    // What must stay small is the always-sent core and each skill's line.
    const skills = describeSkills(skillsFor('Uveal Melanoma'));
    expect(text).toContain(skills);
    // 2,300 until guideline skills became a grounding source (+19 chars),
    // then disease skills became attributable background (+70 chars),
    // then answers ended with a follow-up block for the chips (+180 chars),
    // then answers stopped naming the system and its labels (+353 chars).
    expect(text.length - skills.length).toBeLessThan(2_930);
    for (const line of skills.split('\n')) expect(line.length, line).toBeLessThan(340);
    expect(text).toContain('`trial-outcomes`');
    expect(text).toContain('`coverage-and-citation`');
  });

  // The skill itself says to cite its guideline version.
  it('lets a loaded guideline skill be a source', () => {
    expect(text).toMatch(/a specific row or guideline skill, not your training data/);
    expect(text).toMatch(/A disease skill is background only/);
  });

  it('lists heme-outcomes for a heme session only', () => {
    expect(buildInstructions({ cancerType: 'Multiple Myeloma' })).toContain('`heme-outcomes`');
    expect(text).not.toContain('heme-outcomes');
  });
});
