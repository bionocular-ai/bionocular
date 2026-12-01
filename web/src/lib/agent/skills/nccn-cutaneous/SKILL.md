---
name: nccn-cutaneous
description: NCCN Melanoma: Cutaneous guidance - choosing first-line therapy, options after progression, adjuvant by stage, neoadjuvant benefits and candidates, recurrence and metastatic pathways, BRAF/MEK toxicity. Load for treatment choice, sequencing or guideline questions.
---

# NCCN cutaneous guideline

## What this is

A paraphrased summary of NCCN Melanoma: Cutaneous v3.2026: the principles
pages for systemic, adjuvant and neoadjuvant therapy and the recurrence and
metastatic pathways. It is the guideline's reasoning. Which regimens NCCN
lists for each setting, their tier and category, and whether each is
FDA-approved live in `approved_therapies`: for any "which regimens" question
also load `standard-of-care` and read that table.

Cite it once as "NCCN Melanoma: Cutaneous v3.2026". Attribute what it says to
the guideline, never to Bionocular's data or to a trial row. Quote its numbers
as given here.

Acral melanoma is cutaneous for NCCN, so this applies. BRAF V600 is less
common in acral melanoma, so say BRAF/MEK options reach fewer acral patients.
Brain or CNS management (radiation for brain lesions, symptomatic versus
asymptomatic disease) is not in this summary; say so rather than filling it.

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

## Answer shape

Lead with what the guideline says for the question's setting and cite the
version once. If no table was read, skip the coverage count. If
`approved_therapies` and this summary differ (a regimen missing from the
table, a different tier), report both and name the difference; do not pick
one. Never turn guidance into a recommendation for a specific patient.
