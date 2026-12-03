---
name: nccn-cutaneous
description: NCCN Melanoma: Cutaneous guidance - choosing first-line therapy, options after progression, adjuvant by stage, neoadjuvant benefits and candidates, recurrence and metastatic pathways, brain metastases, treatment duration, BRAF/MEK toxicity. Load for treatment choice, sequencing or guideline questions.
---

# NCCN cutaneous guideline

## What this is

A paraphrased summary of NCCN Melanoma: Cutaneous (2026): the principles
pages for systemic, adjuvant and neoadjuvant therapy, the recurrence and
metastatic pathways, and brain metastases. It is the guideline's reasoning. Which regimens NCCN
lists for each setting, their tier and category, and whether each is
FDA-approved live in `approved_therapies`: for any "which regimens" question
also load `standard-of-care` and read that table.

Cite it once as "NCCN Melanoma: Cutaneous (2026)". Attribute what it says to
the guideline, never to Bionocular's data or to a trial row. Quote its numbers
as given here.

Acral melanoma is cutaneous for NCCN, so this applies. BRAF V600 is less
common in acral melanoma, so say BRAF/MEK options reach fewer acral patients.
Brain and CNS metastases are covered in "Brain metastases" below; radiation
dosing and the separate NCCN Central Nervous System Cancers guideline are not
summarised here, so say so rather than filling them.

## Choosing first-line therapy (unresectable or metastatic)

- Individualise to the patient's goals and expected tolerance.
- In BRAF V600 melanoma, a randomised trial found first-line checkpoint
  immunotherapy superior to first-line BRAF/MEK. BRAF/MEK may still be
  preferred when a rapid response is needed.
- Combination checkpoint blockade (ipilimumab + nivolumab, or nivolumab +
  relatlimab) versus anti-PD-1 alone: both can control disease durably.
  Combination brings higher response rates, PFS and OS and less need for later
  therapy, but immune-related adverse events are more common and more serious. It is favoured for patients with good performance status where
  support for managing those events is available.
- Ipilimumab + nivolumab dosing: no trial compares the FDA-approved anti-PD-1
  schedules head to head, though response looks similar across them.
  Ipilimumab 3 mg/kg + nivolumab 1 mg/kg every 3 weeks for 4 doses, with
  nivolumab alone considered afterwards, is one FDA-approved regimen. CheckMate 511 compared nivolumab 3 + ipilimumab 1 against that
  regimen: fewer grade 3-5 treatment-related immune events with nivolumab 3 +
  ipilimumab 1; ORR 47.2% versus 52.8%, 3-year PFS 38% versus 43%, 3-year OS
  59% versus 61% (not powered for efficacy). The alternative dosing suits
  patients at higher risk of immune toxicity.
- BRAF/MEK: in untreated unresectable stage IIIC or IV disease, the
  combination beats a BRAF inhibitor alone on response, PFS and OS; a BRAF
  inhibitor alone only if the combination is contraindicated. No study
  compares the BRAF/MEK pairs with each other. Toxicity may need dose or
  schedule changes.

## After progression on systemic therapy

After anti-PD-1 monotherapy:
- ipilimumab + anti-PD-1: response about 25%-33%, often durable;
- nivolumab + relatlimab: about 10%-12%;
- BRAF/MEK, if BRAF V600: efficacy similar to first-line use.

After anti-PD-1-based therapy (and BRAF/MEK if applicable), consider
lifileucel (TIL therapy) for patients who would be candidates for high-dose
IL-2. A patient whose disease once responded to BRAF/MEK may respond again
when it is restarted later; how long to wait before restarting is not known.

After anti-PD-1 with or without ipilimumab, and/or nivolumab + relatlimab,
and BRAF/MEK if applicable: clinical trials, T-VEC alone or T-VEC +
ipilimumab (low disease burden, injectable lesions), lenvatinib +
pembrolizumab, cytotoxic chemotherapy, best supportive care.

Biomarker-led options in later lines: BRAF fusion or non-V600 BRAF mutation,
trametinib; KIT mutation, imatinib or another KIT inhibitor; NTRK1/2/3
fusion, entrectinib or larotrectinib; ROS1 fusion, crizotinib or entrectinib;
NRAS mutation after checkpoint inhibitors, binimetinib (category 2B); BRAF
V600, BRAF/MEK plus a PD-1 or PD-L1 inhibitor.

## Adjuvant therapy after resection, by stage

- Stage IIB/IIC: nivolumab or pembrolizumab (preferred, category 1).
- Stage III (microscopic satellites with a negative sentinel node, sentinel
  node positive, clinically positive nodes, clinical satellite or in-transit
  disease): dabrafenib/trametinib if BRAF V600, nivolumab or pembrolizumab,
  all preferred. Category 1 for every regimen in clinically positive nodes;
  nivolumab is also category 1 for limited resectable clinical satellite or
  in-transit disease.
- Local satellite or in-transit recurrence: dabrafenib/trametinib if BRAF
  V600, nivolumab or pembrolizumab; ipilimumab if already exposed to anti-PD-1.
- Resectable nodal recurrence: dabrafenib/trametinib if BRAF V600, nivolumab
  or pembrolizumab (each category 1); ipilimumab if already exposed to
  anti-PD-1.
- Oligometastatic distant disease: nivolumab or pembrolizumab (category 1) or
  ipilimumab + nivolumab, preferred; BRAF/MEK if BRAF V600 (category 2B);
  ipilimumab if already exposed to anti-PD-1.

## Neoadjuvant therapy

Options: ipilimumab + nivolumab (category 1) or pembrolizumab preferred;
nivolumab or nivolumab + relatlimab otherwise; dabrafenib/trametinib if BRAF
V600 in certain circumstances.

Benefits:
- Better event-free survival with neoadjuvant single-agent anti-PD-1 than
  surgery followed by adjuvant immunotherapy, with no added surgical morbidity.
- Major pathologic response to anti-PD-1 alone or ipilimumab 1 mg/kg +
  nivolumab 3 mg/kg goes with durable survival, and it can appear after a
  short course (three doses or fewer).
- Can make borderline or unresectable stage III disease resectable, or reduce
  surgical morbidity (combination checkpoint blockade or BRAF/MEK).
- May allow removal of only the index node, sparing a larger dissection and
  lymphoedema, and may remove the need for adjuvant nodal radiation.
- Pathologic response can de-escalate or change planned adjuvant therapy.

Cautions:
- No proven overall survival benefit over upfront surgery with or without
  adjuvant therapy.
- A scan can show a different response from the one pathology finds.
- Progression or toxicity can prevent curative surgery; monitor the nodal
  basin and bring surgery forward if disease progresses.
- The effect of removing only the index node on relapse-free survival is
  unknown. In PRADO (99 patients, two cycles of ipilimumab 1 + nivolumab 3),
  the 60 with major pathologic response skipped full dissection and had 98%
  relapse-free survival at 2 years; randomised studies are planned.

Candidates: clinically evident resectable stage III with nodal disease or
isolated resectable in-transit disease; extensive nodal disease where upfront
surgery would be too morbid; resectable oligometastatic stage IV; nodal
recurrence after a formal nodal dissection.

## Recurrence and metastatic pathways

Nodal recurrence: biopsy, imaging, BRAF testing if not done.
- Resectable: neoadjuvant systemic therapy (preferred) then excision with or
  without full dissection, or excision with full dissection if an earlier
  dissection was incomplete or never done. Then adjuvant systemic therapy,
  and/or nodal radiation (category 2B) for patients at high risk of nodal
  recurrence (no response to, or no, neoadjuvant therapy; extracapsular
  extension; location, number and size of nodes), or observation.
- Unresectable: systemic therapy (preferred), and/or palliative radiation,
  intralesional T-VEC, best supportive care.

Distant metastatic disease: biopsy, LDH, imaging, BRAF testing on a metastasis
if not done, multidisciplinary review.
- Oligometastatic: systemic therapy first (preferred if therapy-naive), then
  imaging. If nothing else appears, resect or treat as widely disseminated; if
  other disease appears, treat as widely disseminated. Or metastasis-directed therapy:
  resection, stereotactic radiation, or T-VEC/intralesional therapy. No
  evidence of disease afterwards: adjuvant therapy or observation. Residual
  disease: treat as widely disseminated.
- Widely disseminated or brain metastases: systemic therapy (preferred);
  palliative resection, radiation or intralesional T-VEC for symptomatic
  extracranial disease; best supportive care.

## Brain metastases

Choosing the first treatment, brain-directed or systemic:
- A multidisciplinary evaluation (neurosurgery, radiation oncology, medical
  oncology) before treatment starts is strongly recommended.
- A higher burden of symptomatic intracranial disease usually needs local
  treatment. Lower-volume asymptomatic brain metastases, or extensive
  extracranial disease, may favour starting with systemic therapy. Many
  patients will need both over the course of their disease.
- Size, number and location of the brain lesions guide the choice. Data for
  upfront systemic therapy in symptomatic brain metastases are limited, so
  brain-directed therapy is generally preferred there, and also in other
  high-risk situations (haemorrhage, eloquent cortex, brainstem).
- Extensive extracranial disease favours starting systemic therapy promptly.
- Patients who first need corticosteroids, surgery, SRS or BRAF/MEK for
  symptoms may benefit from a lower steroid dose before moving to
  immunotherapy.
- Brain metastases that appear while on systemic therapy may favour
  brain-directed therapy.

Systemic therapy as the only initial treatment:
- Possible for some patients, holding surgery or radiation unless the brain
  disease progresses; brain MRI every 6-8 weeks is strongly recommended.
- The most likely candidates have asymptomatic brain metastases under 3 cm,
  need no corticosteroids, and have had no systemic therapy. The supporting
  trial used nivolumab + ipilimumab, with high and apparently durable
  intracranial response in untreated brain metastases. Systemic
  corticosteroids may blunt nivolumab + ipilimumab and should be avoided in
  these candidates.
- For asymptomatic patients not needing steroids, nivolumab 1 mg/kg +
  ipilimumab 3 mg/kg is preferred over anti-PD-1 alone or BRAF/MEK for its
  superior intracranial activity. Prioritise systemic therapies with shown
  activity in CNS metastases.
- Not a candidate for nivolumab + ipilimumab: anti-PD-1 alone has only modest
  intracranial activity and is not preferred as the initial treatment for most
  patients; consider early brain-directed therapy, and BRAF/MEK if BRAF V600.
- Symptomatic BRAF-mutant patients not yet treated with BRAF/MEK: BRAF/MEK
  gives a high intracranial response rate, but PFS is shorter than reported for
  extracranial disease. Most useful with a large extracranial burden or many
  brain metastases unsuited to local therapy. These patients very likely need
  brain-directed therapy later and should be monitored closely.
- Coordinate with radiation oncology even when radiation is not used at first.
  Symptomatic or steroid-dependent patients need multidisciplinary care that
  includes neurosurgery, radiation oncology, medical oncology and palliative
  care.
- Leptomeningeal melanoma: concurrent intrathecal and IV nivolumab (category
  2B) may be considered if dexamethasone is stable or decreasing at 4 mg or
  less.

Brain-directed therapy:
- Surgery is preferred for large symptomatic lesions, or a single lesion in a
  resectable area, especially when the diagnosis is uncertain or tissue may
  guide later therapy. Radiation to the resection cavity may be considered to
  lower local recurrence.
- SRS is the preferred radiation and can treat several lesions, depending on
  local experience and technology. Large lesions get fractionated SRS (3-5
  fractions) to lower the risk of radionecrosis.
- Adjuvant whole-brain radiotherapy (WBRT) is not recommended after resection
  or after SRS. WBRT is palliative only: when SRS is not feasible, in patients
  with good performance status whose disease has progressed. It gives lower
  local control and more late neurocognitive impairment; hippocampal avoidance
  and memantine should be considered to reduce it.
- After resection, patients with no evidence of disease may be considered for
  adjuvant systemic therapy; no data guide the choice (the resected stage IV
  adjuvant options apply).

Combining with systemic therapy:
- BRAF/MEK with radiation: hold BRAF/MEK 1 day before and after SRS, and at
  least 3 days before and after fractionated radiation.
- Radiation with checkpoint inhibitors: data are limited, but no concerning
  safety signal so far.
- A patient still benefiting from systemic therapy may have the brain
  metastases treated locally and continue the same systemic therapy.

Symptoms:
- Corticosteroids are the mainstay for symptoms from intracranial disease, at
  the lowest dose that controls them, with a plan to taper. Weigh their effect
  on current or future immunotherapy against the severity of symptoms.
- Seizures: standard first-line anticonvulsants at the lowest effective dose,
  with close monitoring. No prophylactic anticonvulsants without a seizure
  history, though patients with large haemorrhagic lesions could be
  considered.
- Symptomatic lesions after SRS that do not respond to steroids: neurosurgical
  evaluation. If unresectable, a short course of bevacizumab may improve
  quality of life by lowering steroid dose and improving function; it can also
  lower steroid dose when withdrawal fails. Allow at least 2 weeks of washout
  before surgery if feasible, and weigh anti-VEGF risk in haemorrhagic
  melanoma metastases.

## Treatment duration and pseudoprogression

- Responders to combination immunotherapy who stop for grade 3 or higher
  immune-related adverse events and receive no further treatment do about as well as those who continue
  anti-PD-1 maintenance.
- The best duration of anti-PD-1 is unknown. Most patients with a complete or
  partial response who stop anti-PD-1 alone after 2 years keep the response at
  2 years of follow-up. Shorter courses (such as 12 months) may be considered
  for complete or near-complete responses, or complete metabolic response on
  PET/CT.
- Early growth on immunotherapy can precede regression (pseudoprogression).
  Response usually takes 6-12 weeks in asymptomatic patients, so continuing
  immunotherapy past progression for another 6-10 weeks with short-interval
  imaging is reasonable, depending on the clinical situation. Some patients
  have true progression at 16 weeks or sooner, judged on the volume or size
  of progression, number of new lesions, organs involved and tumour-related
  symptoms. Growth still continuing 16 weeks after starting is true
  progression.

## BRAF/MEK toxicity

- Skin: regular dermatology review. BRAF inhibitors cause cutaneous squamous
  cell carcinoma and photosensitivity, less often with a MEK inhibitor added.
  Severe skin toxicity can follow BRAF inhibitors given after checkpoint
  blockade.
- Pyrexia (38.5 C or above): about 55% with BRAF/MEK, about 20% with a BRAF
  inhibitor alone; episodic, median 9 days, often starting 2-4 weeks in. Hold
  both drugs at onset and restart at full dose once it settles. It can recur on
  re-exposure, but grade >3 episodes are uncommon (21%). Low-dose prednisone
  (10 mg/day) for prolonged or refractory cases; antipyretics and fluids as
  needed.
- Checkpoint inhibitor toxicity has its own NCCN guideline, not summarised here.

## Subcutaneous forms

Subcutaneous nivolumab (with hyaluronidase-nvhy) can replace IV nivolumab
given alone, but is not approved alongside IV ipilimumab. Subcutaneous
pembrolizumab and subcutaneous atezolizumab can replace their IV forms. Each
has its own dosing.

## Categories and preference

Every recommendation is category 2A unless stated, and every listed option
is considered appropriate.
- Category 1: high-level evidence (at least one randomised phase 3 trial or
  high-quality meta-analyses) and uniform panel consensus (85% or more).
- Category 2A: lower-level evidence, uniform consensus.
- Category 2B: lower-level evidence, consensus short of uniform (50% to under
  85%).
- Category 3: major panel disagreement that the intervention is appropriate.
- Preferred: superior efficacy, safety and evidence, and affordability where
  relevant. Other recommended: possibly less effective, more toxic, based on
  less mature data, or much less affordable for similar outcomes. Useful in
  certain circumstances: for selected populations named with the
  recommendation.

## Answer shape

Lead with what the guideline says for the question's setting and cite the
version once. If no table was read, skip the coverage count. If
`approved_therapies` and this summary differ (a regimen missing from the
table, a different tier), report both and name the difference; do not pick
one. Never turn guidance into a recommendation for a specific patient.
