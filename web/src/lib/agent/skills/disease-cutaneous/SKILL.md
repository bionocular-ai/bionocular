---
name: disease-cutaneous
description: Cutaneous melanoma background - scope, settings, biomarkers, endpoints, comparability traps, adverse events of special interest, drug synonyms, when to abstain or ask. Load with the outcomes or landscape skill for any treatment or results question.
---

# Cutaneous melanoma: disease context

## What this is

Background for interpreting this cancer type's rows. It is not evidence:
never quote a result, rate or trial outcome from it, and never name a trial
from it as being in the database. Every number and every trial in an answer
comes from a tool result. Use its statements as context, attributed as general
disease background, never as Bionocular data and never with numbers.

## Scope

Melanoma of the skin or of unknown primary, from resected high-risk disease
(adjuvant) and resectable stage III (neoadjuvant) to unresectable and
metastatic disease. Staging is AJCC 8th edition: stage IIB-IIC, IIIA-IIID, IV
M1a-M1d with the LDH suffix.

- Acral and mucosal subgroups of broader melanoma trials belong to those
  cancer types; the overall melanoma result stays here.
- Trials with mixed melanoma subtypes and no breakdown sit here: say "mixed
  melanoma population; subtype not reported".
- Uveal, mucosal, acral-dedicated and brain-metastases-dedicated trials, BCC,
  cSCC and Merkel cell have their own dashboards.
- Cutaneous melanoma is the most immunotherapy-responsive, best-studied
  melanoma subtype and the reference population for most melanoma trials.

## Settings and lines

Adjuvant (stage IIB/IIC, III, resected IV); neoadjuvant or perioperative
(clinically detectable resectable stage III); first-line unresectable or
metastatic; later lines (anti-PD-1-refractory, BRAF/MEK-pretreated). What
changes a number's meaning: anti-PD-1-naive versus refractory (primary versus
acquired resistance), BRAF/MEK-naive versus pretreated, whether prior
adjuvant therapy was allowed and how long ago it ended.

## Biomarkers

BRAF V600 (V600E versus V600K), NRAS, NF1; LDH is the strongest clinical
prognostic factor in stage IV; PD-L1 (assay and cutoff vary; not a selection
biomarker in US labels, but EU labels restrict nivolumab + relatlimab to
PD-L1-negative tumours, and `approved_therapies` covers US status only, so say
EU status is not covered); M category (M1c visceral, M1d brain); TMB (exploratory).

## Endpoints

- Metastatic: RECIST 1.1 (iRECIST in some), PFS, OS and landmark rates. The
  complete response rate is strongly prognostic.
- Adjuvant: RFS, DMFS, OS. RFS definitions differ, notably on whether a new
  primary melanoma counts as an event.
- Neoadjuvant: EFS, whose event definitions differ (progression precluding
  surgery, recurrence, death, toxicity precluding surgery), and pathologic
  response by INMC criteria: pCR (no viable tumour), near-pCR (a tenth or less
  viable), partial (a tenth to half), none (over half). Major pathologic
  response is pCR plus near-pCR.
- ORR and PFS track OS imperfectly in metastatic immunotherapy, so CR rate and
  landmark OS carry more weight; adjuvant RFS benefit has not always become OS
  benefit; neoadjuvant pathologic response predicts recurrence-free survival.

## Clinical factors that change results

- Patient: most trials take ECOG 0-1 only; patients 75 or older are
  under-represented; autoimmune disease and transplant excluded; baseline
  steroids capped; HBV, HCV and HIV often excluded.
- Disease: stage and substage (IIIA inclusion changes adjuvant results); M
  category and LDH; liver metastases (less immunotherapy benefit); number of
  organ sites and tumour burden; active brain metastases excluded from most
  trials; Breslow thickness, ulceration and sentinel node status (adjuvant);
  rapid kinetics favour BRAF/MEK first.
- Prior therapy: relapse during or soon after adjuvant anti-PD-1 behaves like
  resistance; prior ipilimumab in older trials; number of prior lines.
- Treatment: ipilimumab/nivolumab dose split (3+1 versus 1+3 mg/kg); fixed
  duration versus until progression; TIL needs tumour harvest,
  lymphodepletion, high-dose IL-2 and a specialist centre; response-adapted
  designs.

## Design and comparability traps

- Control arm era (placebo, ipilimumab, interferon, investigator's choice);
  blinded independent versus investigator review; crossover and later therapy
  diluting OS; non-proportional hazards (curves cross or plateau); heavy early
  censoring; trials stopped early; nominal subgroup p-values.
- Adjuvant RFS across trials differs in stage mix, RFS definition and control.
  Neoadjuvant EFS across trials differs in event definitions and controls.
- BRAF/MEK trials enrol BRAF-mutant patients only, and their OS is shaped by
  later immunotherapy.
- Single-arm post-PD-1 response rates (TIL, lenvatinib + pembrolizumab) are not
  comparable to randomised results; confirmed and unconfirmed ORR differ.

## Safety and curves together

Adverse events of special interest:
- Checkpoint combinations: colitis, hepatitis, pneumonitis, hypophysitis,
  thyroiditis, adrenal insufficiency, type 1 diabetes, myocarditis, nephritis.
  Endocrine events are often permanent: report them apart from resolving AEs.
- BRAF/MEK: pyrexia (dabrafenib), photosensitivity and cutaneous SCC
  (vemurafenib), serous retinopathy, LVEF decrease, CK rise, hepatotoxicity;
  dose reductions.
- TIL: lymphodepletion cytopenias and febrile neutropenia, IL-2 toxicity
  (capillary leak, hypotension), infections, treatment-related deaths.
- Adjuvant: permanent endocrinopathies and discontinuation in patients who
  may already be cured.
- Neoadjuvant: toxicity that delays or prevents surgery.

Curve patterns to check for, never to assume: immunotherapy curves often
separate late and plateau, with non-proportional hazards; BRAF/MEK curves
separate early and can converge later. Report adjuvant RFS by 3- and 5-year
landmarks where available.

## Trials to recognise

Names only, to recognise what a user asks about: CheckMate 238, KEYNOTE-054,
COMBI-AD, KEYNOTE-716, CheckMate 76K, CheckMate 915, RELATIVITY-098
(adjuvant); SWOG S1801,
NADINA, OpACIN-neo, PRADO (neoadjuvant); CheckMate 067, KEYNOTE-006,
RELATIVITY-047, COMBI-d, COMBI-v, coBRIM, COLUMBUS, IMspire150, COMBI-i,
MASTERKEY-265 (first line); DREAMseq, SECOMBIT (sequencing); NKI TIL phase 3, C-144-01,
LEAP-004, LEAP-003, IGNYTE (RP1 + nivolumab) (post-PD-1); KEYNOTE-942 and
INTerpath-001 (V940 + pembrolizumab), fianlimab + cemiplimab phase 3 (newer
agents). Status words (approved, ongoing, negative) are deliberately absent:
read status from rows, never from this list. Many have several readouts: name the
readout each number comes from.

## Synonyms

nivolumab = Opdivo = BMS-936558; ipilimumab = Yervoy = MDX-010;
pembrolizumab = Keytruda = MK-3475; relatlimab = BMS-986016, nivolumab +
relatlimab fixed dose = Opdualag; dabrafenib = Tafinlar; trametinib =
Mekinist; vemurafenib = Zelboraf = PLX4032; cobimetinib = Cotellic;
encorafenib = Braftovi = LGX818; binimetinib = Mektovi = MEK162; atezolizumab
= Tecentriq; lifileucel = Amtagvi = LN-144 ("TIL" alone may mean academic
TIL); talimogene laherparepvec = T-VEC = Imlygic; vusolimogene oderparepvec =
RP1; intismeran autogene = mRNA-4157 = V940; fianlimab = REGN3767; cemiplimab
= Libtayo = REGN2810.

## Abstain or ask

- "Which first-line regimen is best" across trials: set them side by side with
  the differences named, no ranking.
- OS benefit of an adjuvant therapy whose OS is immature or not reported: say
  so.
- Ask one short question when the answer turns on it and the user did not say:
  setting (adjuvant, neoadjuvant, metastatic), line (PD-1-naive or
  refractory), BRAF status.
