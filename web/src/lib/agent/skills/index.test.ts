import { describe, expect, it } from 'vitest';
import { describeSkills, loadSkill, parseSkill, SKILL_NAMES, skillsFor } from './index';

describe('skills', () => {
  it('every registered skill loads from disk with a name, description and body', () => {
    for (const name of SKILL_NAMES) {
      const skill = loadSkill(name);
      expect(skill.name).toBe(name);
      expect(skill.description.length).toBeGreaterThan(40);
      expect(skill.body.length).toBeGreaterThan(200);
    }
  });

  it('keeps provider and live-data facts out of the skill bodies', () => {
    for (const name of SKILL_NAMES) {
      const { body, description } = loadSkill(name);
      const text = `${description}\n${body}`;
      // Provider-neutral: a skill is method, not model configuration.
      expect(text).not.toMatch(/gemini|claude|anthropic|openai|vertex|thinking/i);
      // No point-in-time measurements: counts of rows, percentages of the
      // table, or dates. Those come from the database through tool results.
      expect(text).not.toMatch(/\b\d{1,3}(,\d{3})+\b/);
      // Except the guideline summary: its figures are fixed to the NCCN
      // version it cites, not a measurement of the database.
      if (name !== 'nccn-cutaneous') expect(text).not.toMatch(/\b\d+%/);
      expect(text).not.toMatch(/\b20\d\d-\d\d(-\d\d)?\b/);
    }
  });

  it('standard-of-care defines every status in the spreadsheet legend', () => {
    const { body } = loadSkill('standard-of-care');
    for (const status of ['Approved', 'On-label (generic)', 'On-label (cutaneous)', 'On-label if BRAF V600+', 'Off label']) {
      expect(body, status).toContain(status);
    }
    // Two rows in every melanoma scope are subcutaneous formulations, not
    // regimens, and the dose text of some carries formulation approval dates.
    expect(body).toContain('May be substituted');
    expect(body).toMatch(/`dose`/);
  });

  it('heme-outcomes parses and mentions criteria not stated', () => {
    const { body } = loadSkill('heme-outcomes');
    expect(body).toMatch(/criteria not stated/);
    expect(body).toMatch(/criteria per the trial registry/);
  });

  // Golden case heme-mm-mrd-bcma-bispecifics, 3/3 runs: MRD rates reported
  // with no criteria, and calls spent hunting for a drug-class filter.
  it('heme-outcomes applies the criteria rule to MRD and says how to query a drug class', () => {
    const { body } = loadSkill('heme-outcomes');
    expect(body).toMatch(/MRD negativity included/);
    expect(body).toMatch(/no drug-class filter/);
  });

  // Golden case heme-mm-cart-crs-icans quoted `abstract_ASH_2025_256_arm_1` and `dose_events_special`.
  it('heme-outcomes forbids row ids and family keys in the answer', () => {
    const { body } = loadSkill('heme-outcomes');
    expect(body).toMatch(/never show a row `id`/);
    expect(body).toMatch(/or a family key/);
  });

  // Follicular lymphoma, "all active phase 3 trials": the answer said "All 4"
  // while the registry holds 29. A heme session's registry rows are only the
  // trials its abstracts cite.
  it('heme-outcomes scopes every trial count or list to the abstracts', () => {
    const { body, description } = loadSkill('heme-outcomes');
    expect(description).toMatch(/counting or listing trials/);
    expect(body).toMatch(/only the trials an abstract\s+in `arm_outcomes` cites/);
    expect(body).toMatch(/Never write "all trials"/);
  });

  it('offers heme-outcomes only in heme sessions', () => {
    expect(skillsFor('Multiple Myeloma')).toContain('heme-outcomes');
    expect(skillsFor('Cutaneous Melanoma')).not.toContain('heme-outcomes');
    expect(describeSkills(skillsFor('Cutaneous Melanoma'))).not.toContain('heme-outcomes');
    expect(skillsFor('Cutaneous Melanoma')).toContain('trial-outcomes');
    expect(skillsFor('Multiple Myeloma')).not.toContain('trial-outcomes');
  });

  it('heme sessions drop the skills for tables they are not offered', () => {
    expect(skillsFor('Multiple Myeloma')).toEqual(['coverage-and-citation', 'heme-outcomes']);
  });

  // Melanoma sessions must stay as they were before heme: same skills, same order.
  it('melanoma sessions keep the original four skills in their original order', () => {
    const original = ['trial-outcomes', 'trial-landscape', 'coverage-and-citation', 'standard-of-care'];
    expect(skillsFor('Cutaneous Melanoma')).toEqual([...original, 'efficacy-safety-survival', 'tpp-builder', 'nccn-cutaneous', 'disease-cutaneous']);
    expect(skillsFor('Uveal Melanoma')).toEqual([...original, 'efficacy-safety-survival', 'tpp-builder', 'disease-uveal']);
  });

  it('offers each skin cancer type its own disease skill and no other', () => {
    const disease = (type: string) => skillsFor(type).filter((n) => n.startsWith('disease-'));
    expect(disease('Acral Melanoma')).toEqual(['disease-acral']);
    expect(disease('Mucosal Melanoma')).toEqual(['disease-mucosal']);
    expect(disease('Cutaneous Melanoma with Brain/CNS Metastasis')).toEqual(['disease-brain-mets']);
    expect(disease('Basal Cell Carcinoma')).toEqual(['disease-bcc']);
    expect(disease('Cutaneous Squamous Cell Carcinoma')).toEqual(['disease-cscc']);
    expect(disease('Merkel Cell Carcinoma')).toEqual(['disease-merkel']);
    expect(disease('Multiple Myeloma')).toEqual([]);
  });

  // The packs these came from mark their numbers as orientation, never to be
  // quoted; the bodies must say so and carry none.
  it('disease skills say they are not evidence and how to attribute them', () => {
    for (const name of SKILL_NAMES.filter((n) => n.startsWith('disease-'))) {
      const { body } = loadSkill(name);
      expect(body, name).toMatch(/It is not evidence/);
      expect(body, name).toMatch(/general\s+disease background/);
    }
  });

  // Sessions with no guideline skill must not answer guideline questions from memory.
  it('disease skills without a guideline skill say the guideline is not summarised', () => {
    for (const name of ['disease-mucosal', 'disease-uveal', 'disease-bcc', 'disease-cscc', 'disease-merkel'] as const) {
      expect(loadSkill(name).body, name).toMatch(/No NCCN guideline for this cancer type is summarised here/);
    }
  });

  // Expert review of PR #253: a stale "emerging" RP1 contradicts its approval
  // row, and GEM1802/E-BRAIN never had a pembrolizumab arm.
  it('trial lists carry no status and no invented arms', () => {
    expect(loadSkill('disease-cutaneous').body).not.toMatch(/emerging/i);
    expect(loadSkill('disease-brain-mets').body).not.toMatch(/E-BRAIN[^;]*pembrolizumab|pembrolizumab[^;]*E-BRAIN/);
  });

  // NCCN Melanoma: Cutaneous covers acral and brain metastases; mucosal and
  // uveal have other guidelines.
  it('offers nccn-cutaneous only to cutaneous, acral and brain metastases sessions', () => {
    for (const type of ['Cutaneous Melanoma', 'Acral Melanoma', 'Cutaneous Melanoma with Brain/CNS Metastasis']) {
      expect(skillsFor(type), type).toContain('nccn-cutaneous');
    }
    for (const type of ['Mucosal Melanoma', 'Uveal Melanoma', 'Merkel Cell Carcinoma', 'Multiple Myeloma']) {
      expect(skillsFor(type), type).not.toContain('nccn-cutaneous');
    }
  });

  it('nccn-cutaneous cites its version, defers regimens to approved_therapies and flags acral BRAF', () => {
    const { body } = loadSkill('nccn-cutaneous');
    expect(body).toContain('NCCN Melanoma: Cutaneous (2026)');
    expect(body).toMatch(/`approved_therapies`/);
    expect(body).toMatch(/BRAF V600 is less\s+common in acral/);
  });

  it('nccn-cutaneous summarises the brain metastases pages', () => {
    const { body } = loadSkill('nccn-cutaneous');
    expect(body).toContain('## Brain metastases');
    expect(body).toMatch(/nivolumab 1 mg\/kg \+\s+ipilimumab 3 mg\/kg is preferred/);
    expect(body).toMatch(/Adjuvant whole-brain radiotherapy \(WBRT\) is not recommended/);
  });

  // Context specification: attribution, tolerability order, arm-level inference.
  it('efficacy-safety-survival keeps the context-spec rules and is melanoma-only', () => {
    const { body } = loadSkill('efficacy-safety-survival');
    expect(body).toMatch(/never pooled/);
    expect(body).toMatch(/confounded differently/);
    expect(body).toMatch(/never as n\/N/);
    expect(body).toMatch(/1\. Discontinuation due to adverse events/);
    expect(body).toMatch(/ecological fallacy/);
    expect(body).toMatch(/Never a single composite score/);
    expect(skillsFor('Multiple Myeloma')).not.toContain('efficacy-safety-survival');
  });

  // TPP: bars come from reported values only; nothing the tools cannot compute.
  it('tpp-builder sets bars from reported values and is melanoma-only', () => {
    const { body } = loadSkill('tpp-builder');
    expect(body).toMatch(/never work them out yourself/);
    expect(body).toMatch(/Never read a value off a curve/);
    expect(body).toMatch(/Failures are mandatory/);
    expect(body).toMatch(/Never pool/);
    expect(body).toMatch(/Program decisions need clinical, regulatory and commercial/);
    expect(skillsFor('Multiple Myeloma')).not.toContain('tpp-builder');
  });

  it('lists every skill for the system prompt, one line each', () => {
    const lines = describeSkills().split('\n');
    expect(lines).toHaveLength(SKILL_NAMES.length);
    for (const name of SKILL_NAMES) expect(lines.some((l) => l.includes(`\`${name}\``))).toBe(true);
  });

  it('rejects a file whose frontmatter does not match its directory', () => {
    expect(() => parseSkill('trial-outcomes', '---\nname: other\ndescription: x\n---\nbody')).toThrow(/frontmatter name/);
    expect(() => parseSkill('trial-outcomes', 'no frontmatter')).toThrow(/missing frontmatter/);
  });
});
