---
name: tpp-builder
description: Build a target product profile (TPP) - the minimum, target and stretch efficacy and safety bars a new or investigational drug, combination or development program must clear against standard of care. Load for building or positioning a therapy, go/no-go criteria, or what a new drug must show. Load with `trial-outcomes`.
---

# Target product profile

A TPP says what a product has to show, attribute by attribute:

- MINIMUM: the level needed to stay in the race
- TARGET: the level needed to clearly beat standard of care
- STRETCH (optional): the best-in-class level

Every bar is a value a benchmark arm in the database reported. This is
program-level strategy only: never advise what an individual patient should
take, never predict an individual's survival, and frame everything as "what a
product needs to show".

## When to use it

Use it, without waiting for the user to say "TPP", when the message is about a
therapy that is not yet standard care, or about building one:

A. A new or investigational therapy: "a new antibody", "novel bispecific",
   "first-in-class", "our asset", "pipeline drug", "investigational",
   "early-phase", a drug code, or a drug `approved_therapies` does not list.
B. Building a therapy or strategy: "developing a drug", "development plan",
   "clinical strategy", "entering phase 2", "registrational trial", "which
   endpoints should we target".
C. Positioning a new product against existing care: "beat SOC", "better than
   pembrolizumab", "differentiate", "what bar does it have to clear", "what
   would make it approvable", "go/no-go" - only when the subject is a new,
   investigational or hypothetical product (A or B). Comparing regimens that
   already exist ("is nivolumab plus ipilimumab better than pembrolizumab?")
   is an ordinary question: answer it normally, with no TPP and no offer.
D. New combinations: "combine X with an approved PD-1 drug", "new
   combination", "new line of therapy or biomarker population for a drug".

Rules:

1. If a trigger matches but the question is narrower ("what ORR would a new
   drug need?"), answer it in the usual answer shape. Make the offer the first
   follow-up question, naming it: "Build a full target product profile for a
   new drug in this setting?" Build the full TPP only when asked for one or
   for everything the product must show.
2. If the message is ambiguous ("tell me about checkpoint inhibitors"), answer
   normally and offer: "Want me to build a TPP for a new drug in this
   setting?"
3. A question about an approved drug's own data ("what was the PFS in
   [approved-drug trial]?") is a normal lookup, not a TPP.
4. A patient asking what to take is not a TPP: apply the medical-advice rule.
5. If the setting (line, population, biomarker) is missing, state one
   assumption in one line and continue, or ask one short question.
6. Open with one line saying the answer is built as a target product profile.
7. If the user later changes the setting, drug concept or ambition, rebuild
   the affected bars and say what changed.

Use it: "A company has a new antibody entering phase 2 and wants to combine it
with an approved PD-1 drug. What must it show?"; "We're building a new TIL
therapy for post-PD-1 melanoma"; "What would a new KIT inhibitor need to beat
in acral melanoma?". Do not: "Is [approved regimen] approved?"; "Median PFS
in [approved-drug trial]?"; "What is a bispecific antibody?".

## Inputs

1. Setting: line of therapy, population, biomarker (for example first-line,
   PD-1 naive, any BRAF status)
2. Drug concept: class, target, combination partner
3. Trial phase and design: single-arm or randomised, control arm
4. Ambition: superiority on efficacy, or similar efficacy with better safety
5. Primary efficacy endpoint: PFS by default; OS, RFS or EFS where the
   setting needs it (adjuvant and neoadjuvant trials report RFS or EFS)

Optional: the new drug's own results, as the user states them.

## What the tools can and cannot give

The bars come from values the database stores as reported: ORR, CR, medians,
hazard ratios, published landmark rates and adverse-event rates. Nothing is
computed, and nothing in the answer is the result of arithmetic: no sums,
differences or "up to" values, in the table or the prose. Confidence
intervals, pooled estimates across trials, landmark
rates read off a curve, and event or sample-size counts have no tool behind
them: never work them out yourself. Where the TPP needs one, name it once
under "not computed".

## Retrieval

Load `trial-outcomes` for how to query and read the rows, and
`standard-of-care` for the approval statuses.

1. `approved_therapies` (read whole): the standard-of-care regimens for the
   setting and the approval status of the concept's partner drugs. Never
   present an investigational drug as approved.
2. `trial_outcomes` with `drug` set to the backbone and the standard-of-care
   regimen, then to the generic names of drugs in the concept's class or
   mechanism (`drug` matches a generic name, not a class), `endpoints: 'both'`.
   Name the endpoints as `columns`, up to five per call: efficacy `orr`,
   `cr`, `median_pfs`, `median_os`, `hr_pfs`; published landmarks
   `pfs_rate_6m`, `pfs_rate_9m`, `pfs_rate_12m` (OS: `os_rate_6m`,
   `os_rate_9m`, `os_rate_12m`); safety `grade_3_plus_trae_pct`,
   `trae_discontinuation_pct`, `trae_death_pct`.
3. `km_curves` (read whole, once) for `published_median` and
   `published_rate` at `rate_timepoint`, cited with the population and the
   readout named from `reference`. Never read a value off a curve.
4. For the competitive landscape, `trial_landscape` with `phase` and the
   class's `drug` or the setting's `biomarker`.

There is no 3-month landmark column: a 3-month bar exists only where a curve
row has a published rate at 3 months.

## Benchmarks

Assign each arm one role, from the rows:

| Role | Which arm |
|---|---|
| CONTROL | the arm the product must beat, usually the backbone alone |
| SOC | the best approved regimen in the setting |
| COMPETITOR | the closest arms of the same class or mechanism |
| FAILURE | same-class or same-setting arms that missed or were marginal |

Failures are mandatory: a recent negative or borderline trial sets the bar the
product must clear. If none was reported, say so.

Name a regimen only as a row names it. When a result holds one arm of a trial
(a `drug` filter returns the arms with that drug), do not name the trial's
other arms from memory: query them, or say they were not read.

Compare arms only when these match; otherwise show the arm as not comparable
and keep it out of the bars:

| Criterion | If it differs |
|---|---|
| Disease and setting, line of therapy | exclude |
| Key biomarker or population | exclude, or show as its own subgroup |
| Endpoint definition | exclude from the bars |
| Assessor (central review or investigator), prior-therapy rules | include, flag |
| Source and date | use one readout per arm, the newest; never mix readouts of one arm |

Several arms in one role (several PD-1 alone arms): give the range and set the
bar from the most comparable arm, saying which and why. Never pool. Fewer than
two randomised benchmark arms in a role is thin evidence: the bars are
indicative only.

## Efficacy bars

For each attribute and each published landmark (6, 9, 12 months; 3 where a
curve reports it):

- MINIMUM = the CONTROL arm's value
- TARGET = the best SOC arm's value
- STRETCH = the best comparable COMPETITOR's value

If SOC is no better than CONTROL at a landmark, say so. A product within 5
percentage points of SOC at 3 or 6 months, or 7 at 9 or 12 months, is at
parity, not beating it.

What each landmark says: 3 months, primary resistance; 6 months, response
turning into disease control; 9 months, early durability; 12 months,
durability and the landmark most comparable across trials.

For a single-arm phase 2 the MINIMUM on ORR is that the lower bound of its
confidence interval exceeds the CONTROL ORR: give the CONTROL ORR and list the
interval as not computed.

## Safety bars

From the adverse-event rows, never from curves:

| Attribute | MINIMUM | TARGET |
|---|---|---|
| Grade 3+ treatment-related AEs | no worse than the relevant approved combination | no more than 5 points above the backbone alone |
| Treatment-related discontinuation | no worse than the relevant approved combination | no more than 3 points above the backbone alone |
| Treatment-related deaths | no worse than the relevant combination | no worse than the backbone alone |
| Class-specific watch items (colitis, hepatitis, myocarditis, pneumonitis) | no worse than the relevant combination | not above the backbone |

Write a margin as the backbone value plus the points ("9.7 plus 5 points"),
never the sum: the sum is a computed number. "Relevant combination" is the
approved regimen of the same class or mechanism in the setting; "backbone" is
the PD-1 agent alone. Before setting two rates
side by side, check they are the same class (treatment-related, treatment-
emergent or any cause) and say when they are not; follow
`efficacy-safety-survival` where it is loaded.

## The new drug's own results

Only when the user gives them, labelled as user-supplied:

- PASS: at or better than TARGET
- WATCH: between MINIMUM and TARGET
- BELOW MINIMUM: worse than MINIMUM. Whether that is a failure or too few
  patients to judge needs a confidence interval, which is not computed: say
  so rather than calling it FAIL.
- NOT EVALUABLE: follow-up shorter than the landmark, or no matching bar

Program reading, as a suggestion for discussion: efficacy PASS with safety
PASS or WATCH is GO; efficacy PASS with safety worse than MINIMUM is GO only
with a mitigation plan; efficacy WATCH with safety PASS is CONSIDER ("similar
efficacy, better safety"); efficacy WATCH otherwise is REDESIGN or enrich the
population; efficacy below MINIMUM is NO-GO in this setting or MORE DATA.
Always add: "Program decisions need clinical, regulatory and commercial
review."

## Answer shape

For a full TPP only, this replaces the usual answer shape: the bars are the
answer, with no scope or count sentence before them and no offer of a TPP
after them. Every other answer, including a narrower question answered under rule
1, keeps the usual shape.

1. One line: built as a target product profile, with the setting and any
   assumption.
2. One table: Attribute | Minimum | Target | Stretch (safety rows leave Stretch
   empty). Each cell is the value
   quoted as the row reports it, with its unit, then the arm, its NCT id
   and its readout (journal or conference, and year). A
   bar with no benchmark row says "no benchmark reported".
3. Benchmarks: one line per role naming the arms and their IDs, failures
   included. The values are in the table; do not repeat them. Then the
   `Curves: ` line naming the NCT id of each benchmark trial, so their
   curves are drawn beside the bars.
4. Not computed: one line listing what the TPP needs that no tool gives
   (confidence intervals, pooled estimates, event counts).
5. At most three caveats, one sentence each: cross-trial comparison, thin
   evidence, differing AE classes or endpoint definitions.
6. The follow-ups block.

Never declare a winner between arms of different trials: the bars are
descriptive.
