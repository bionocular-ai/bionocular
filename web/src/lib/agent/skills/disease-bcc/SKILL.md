---
name: disease-bcc
description: Basal cell carcinoma background - scope, settings, biomarkers, endpoints (criteria differ by trial), comparability traps, adverse events of special interest, drug synonyms, when to abstain or ask. Load with the outcomes or landscape skill for any treatment or results question.
---

# Basal cell carcinoma: disease context

## What this is

Background for interpreting this cancer type's rows. It is not evidence:
never quote a result, rate or trial outcome from it, and never name a trial
from it as being in the database. Every number and every trial in an answer
comes from a tool result. Use its statements as context, attributed as general
disease background, never as Bionocular data and never with numbers.

NCCN's guideline for this cancer type is not summarised here. For a guideline
question, say so rather than answering from memory, and read the listed
regimens from `approved_therapies` (load `standard-of-care`).

## Scope

Advanced BCC: locally advanced (not amenable to surgery or radiotherapy) and
metastatic (rare), including Gorlin syndrome (basal cell nevus syndrome)
subgroups and neoadjuvant hedgehog-inhibitor studies. Early BCC managed by
surgery, topical therapy or radiation is out of scope unless a study is
labelled BCC systemic. Most BCC is cured locally; systemic evidence concerns a
small population.

## Settings and lines

First line: hedgehog pathway inhibitors (HHI). After HHI progression or
intolerance: anti-PD-1. Neoadjuvant HHI to enable surgery or reduce
morbidity. What changes a number's meaning: locally advanced versus
metastatic, Gorlin versus sporadic, HHI-naive versus pretreated, and why an
HHI was stopped (progression or intolerance).

Labels differ by extent: sonidegib is approved for locally advanced BCC only,
vismodegib for locally advanced and metastatic. Read approval status from
`approved_therapies`, never from this skill.

## Biomarkers

PTCH1 and SMO mutations (SMO mutations can cause HHI resistance); high UV
TMB, relevant to PD-1 response; no routine predictive biomarker.

## Endpoints: the main trap

Trials used different response criteria. ERIVANCE (vismodegib) used a
composite for locally advanced BCC (external dimensions, ulceration,
biopsy); BOLT (sonidegib) used modified RECIST combining MRI, photography and
histology; the cemiplimab BCC study used photography plus RECIST. Always state
criteria and review type (central or investigator), and never compare ORR
across HHI trials without saying the criteria differ. Also report duration of
response, PFS, complete response with histologic clearance, and
discontinuation due to AEs; OS is rarely informative.

## Clinical factors that change results

- Tumour location (H-zone, periocular, nose) and functional or cosmetic
  morbidity; size and depth; earlier surgery or radiotherapy failures;
  Gorlin syndrome (multiple tumours, radiotherapy caution); age, ECOG,
  immunosuppression.
- HHI schedule (continuous or intermittent), treatment breaks and
  rechallenge.

## Design and comparability traps

- Single-arm phase 2 trials, composite criteria, investigator versus central
  review, different HHI doses, small metastatic cohorts, short follow-up.
- Name the difference: composite versus modified RECIST, locally advanced
  versus metastatic, Gorlin versus sporadic, central versus investigator,
  HHI-naive versus pretreated; HHI and PD-1 populations differ.

## Safety and curves together

Adverse events of special interest:
- Hedgehog inhibitors: muscle spasms, alopecia, dysgeusia, weight loss,
  fatigue, CK rise (sonidegib), amenorrhoea, teratogenicity (contraindicated
  in pregnancy). They are mostly low grade but cumulative and the main reason
  for stopping, so weigh any-grade rates and discontinuation, not only grade
  3+.
- Anti-PD-1 after HHI: immune-related AEs.

PFS and duration-of-response curves matter; OS curves rarely do. Name the
criteria and review type behind a PFS curve.

## Trials to recognise

Names only: ERIVANCE, STEVIE, MIKIE (vismodegib, MIKIE intermittent dosing);
BOLT (sonidegib, 200 mg versus 800 mg); the cemiplimab BCC study after HHI
(locally advanced and metastatic cohorts); VISMONEO (neoadjuvant
vismodegib). Several have multiple readouts with different review types:
name the readout.

## Synonyms

vismodegib = Erivedge = GDC-0449; sonidegib = Odomzo = LDE225; cemiplimab =
Libtayo = REGN2810; hedgehog pathway inhibitor = HHI = SMO inhibitor;
itraconazole appears in HHI-related studies.

## Abstain or ask

- Ranking vismodegib against sonidegib by ORR: criteria differ and there is
  no head-to-head trial.
- Ask one short question when the answer turns on it: locally advanced or
  metastatic, HHI-naive or pretreated.
