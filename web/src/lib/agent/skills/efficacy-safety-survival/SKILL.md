---
name: efficacy-safety-survival
description: Reasoning rules for any answer that sets efficacy, safety and survival against each other - benefit versus toxicity, tolerability, which regimen is better tolerated, survival curves beside adverse events, NNT. Load together with `trial-outcomes`.
---

# Efficacy, safety and survival

`trial-outcomes` says how to query and read the rows. This skill says what an
answer may claim once it connects efficacy, safety and survival. The rules
decide which claims the prose makes and which caveats it needs; they do not
lengthen the answer. Give at most three caveats, ordered by how much each
changes the reading, and fold the ones every cross-trial answer shares into
one.

## The unit of evidence

A number belongs to a readout: one trial, one arm, one analysis population,
one data cutoff. The same trial has several readouts across abstracts,
publications and years.

- `num_patients` is the arm's size as reported, not necessarily a rate's
  denominator: safety is often counted on treated patients, efficacy on all
  randomised, response sometimes on evaluable patients only. Give it as arm
  size, never as n/N, and never present rates from different populations as
  shares of one denominator. Downgrade a claim only when the arm size itself
  is missing.
- Quote rates as the source reports them; the database holds reported
  percentages, not the counts behind them, so nothing is computed.
- Give follow-up with a survival figure when the row has it
  (`pfs_followup_months` with PFS, `os_followup_months` with OS,
  `median_follow_up` on a curve). Data cutoff, analysis population and CTCAE
  version are not stored: when the answer rests on them, say once that they
  are not in the database.
- When one sentence joins numbers from different readouts - PFS from a
  publication, safety from an earlier abstract - name both sources and their
  years.
- A subgroup's efficacy beside the whole arm's safety is not a profile of
  that subgroup.

## Adverse-event attribution and granularity

- AE, TEAE and TRAE are never pooled, relabelled as each other, or inferred
  one from another. AE and TEAE both count any cause but stay separate labels;
  AE is the source's unattributed wording. When the asked class is missing,
  answer from another only with its class named (see `trial-outcomes`). When
  the arms set side by side mix classes, say so and group them by class.
- The classes are confounded differently against efficacy. Any-cause rates
  also absorb disease-related events, so they can rise when disease control
  is poor. Both classes, treatment-related most visibly, rise with time on
  treatment, so more effective regimens that keep patients on drug accrue
  more. Any-cause is more reproducible across trials; treatment-related rests
  on investigator causality judgement, applied unevenly between trials and
  sponsors. Neither is the true toxicity; carry both when the rows have both.
  A grade 3+ rate with no class is never set against an efficacy endpoint.
- Granularity is a separate axis: an aggregate (any grade 3+ TRAE) and a
  specific term (grade 3+ TRAE colitis) are different numbers. A term's rate
  never stands in for the aggregate, and the aggregate is never the sum of
  the terms: sources list only terms above a frequency threshold, and one
  patient can have several terms.
- Serious adverse events are a regulatory seriousness criterion
  (hospitalisation, life-threatening), not a severity grade. Never set a
  serious-AE rate in place of a grade 3+ rate.
- Grades depend on the CTCAE version, which differs across trials and is
  not stored. Never merge graded rates from different trials into one figure.

## Tolerability: which measure to lead with

When the question names a toxicity measure, lead with it. When it names
none, lead with the first of these the rows report, and say why when a lower
one is used (usually: the higher ones are not reported):

1. Discontinuation due to adverse events - toxicity severe enough to change
   treatment. Its definition varies (any component or all drugs of a
   combination, fixed-course regimens): name its class and, when the source
   says, which drugs were stopped.
2. Dose reduction or interruption rate. Checkpoint antibodies are not
   dose-reduced; compare dose reduction only between arms where it is
   permitted.
3. Grade 3+ rate by class - treatment-related and any-cause, both when
   reported.

Report the fatal rate separately whenever a row has it, and name its class:
treatment-related deaths and any-cause fatal adverse events are different
figures. It substitutes for none of the above.

Treatment duration and exposure-adjusted rates are not stored. When the arms
differ plainly in time on treatment (fixed course versus until progression,
an early stop), say the crude rates may penalise the longer-treated arm.

## Time and maturity

- Grade 3+ events tend to come early, though immune-related ones can start
  late or after stopping; durable benefit and survival separation emerge
  over months to years. Say so when one cumulative figure stands for the
  whole trade-off.
- State the maturity of every survival estimate: follow-up when stored, a
  median not reached, an interim analysis. An immature estimate is unstable
  and can misstate benefit either way; for late-separating curves it usually
  understates the tail.
- Immunotherapy curves often separate late or cross, so a median or hazard
  ratio alone can mislead. Prefer landmark rates when the rows have them, and
  say why. Describe a curve's shape only as the source does.
- A hazard ratio names its comparator arm and which direction favours which
  arm.

## Level of inference

Every efficacy-safety connection here is arm-level: it supports claims about
regimens, not about patients. Treating an arm-level association as a
patient-level one is an ecological fallacy. The evidence is the number of
arms, not of patients; enough to describe, too thin to model.

## Across trials

Randomised arms of the same trial are the only direct comparative evidence
of benefit and risk; lead with them when the rows have them.
`trial-outcomes` lists the fields arms from different trials must share
before they sit side by side. In addition:

- Scan schedule is not stored, and longer scan intervals inflate PFS, so PFS
  across trials is descriptive only. Fold this into the cross-trial caveat;
  it does not apply within one randomised trial.
- For OS across trials, the source year stands in for era and the later
  therapies patients could receive.
- When a quantitative comparison across trials is asked for, say it needs an
  adjusted indirect comparison - anchored through a shared comparator arm
  using each trial's hazard ratio, or, with no shared arm, a
  population-adjusted method using one trial's patient-level data - not a
  comparison of medians. Neither is done here; set the medians side by side
  unranked.
- Number needed to treat or to harm is valid only within one randomised
  trial against its own control arm, never across trials. Do not compute it;
  give that trial's two arms' rates at the same landmark month (same class
  and grade for harm), never from medians or hazard ratios.
- Across eligibility that differs, give the range and its sources, never one
  pooled benchmark.

## Refuse or downgrade

Do not produce the following. Answer with what the rows do support, name the
missing or conflicting field, and say what would make the claim valid:

- A ranking of arms from medians in separate trials.
- Any patient-level claim linking toxicity and outcome, such as "patients
  with grade 3+ TRAEs had longer PFS", or wording implying it within an arm.
- A grade 3+ rate with no class set against an efficacy endpoint.
- A combined profile built from a subgroup's survival and the whole arm's
  safety.
- A rate with no arm size.
- One graded figure pooled across trials.

## Benefit and risk

Never a single composite score. Pair, per treatment:

- efficacy: endpoint, median or landmark rate with its interval, arm size,
  source;
- toxicity: the lead measure from the order above, with its class and
  whether it is the aggregate or a specific term;
- context: follow-up and maturity, review type, the toxicity figure's window
  when stated.

Maturity and window statements are part of this pairing, not optional
commentary. The table carries the numbers; the prose names the pairing and
its caveats.
