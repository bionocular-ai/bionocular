-- The event count behind a rate ("8 of 21" -> events 8, n 21), stored as the
-- abstract states it, so a reader can show the counts beside the reported
-- percent. Rows loaded before this column have NULL.
ALTER TABLE outcome_values ADD COLUMN events INTEGER CONSTRAINT outcome_values_events_check CHECK (events >= 0);

-- arm_outcomes as in 20261127000000_outcome_values.sql, with 'events' added
-- next to 'n' in each value entry. The view's columns do not change, so
-- OR REPLACE keeps its grants and clinical_trials(arm_outcomes).
CREATE OR REPLACE VIEW arm_outcomes WITH (security_invoker = true) AS
WITH v AS (
  SELECT ov.*, f.label, f.family, f.scope, f.sort_order, f.wide_column
  FROM outcome_values ov
  JOIN outcome_fields f ON f.key = ov.field_key
),
-- Per source: its type, NCT id, cancer type, DOI link and every drug named on
-- its arms or in its abstract-level generic-name values, so an abstract with
-- no arm rows still carries them and the drug filter finds its "All arms" row.
sources AS (
  SELECT source_id,
         min(source_type) AS source_type,
         min(nct_id) AS nct_id,
         min(cancer_type) AS cancer_type,
         string_agg(DISTINCT drug, '; ') AS abstract_drugs,
         max(source_url) AS source_url
  FROM (
    SELECT t.abstract_id AS source_id, NULL AS source_type, NULL AS nct_id,
           NULL::text[] AS cancer_type, t.generic_name AS drug, t.source_url
    FROM trial_outcomes t
    WHERE t.abstract_id IN (SELECT source_id FROM outcome_values)
    UNION ALL
    SELECT source_id, source_type, nct_id, cancer_type,
           CASE WHEN trial_outcome_id IS NULL AND wide_column = 'generic_name' THEN value_text END,
           source_url
    FROM v
  ) named
  GROUP BY source_id
),
trial AS (
  SELECT source_id,
         jsonb_object_agg(label, entry) AS trial,
         jsonb_object_agg(label, entry) FILTER (
           WHERE field_key IN ('response_criteria', 'assessment_by', 'analysis_type', 'trial_name')
         ) AS arm_trial
  FROM (
    -- A repeated label joins its values; registry origin, caveats, details
    -- and derived are kept when any of its entries has them.
    SELECT source_id, label, field_key, jsonb_strip_nulls(jsonb_build_object(
             'value', string_agg(value_text, '; ' ORDER BY context, id),
             'origin', max(nullif(origin, 'abstract')),
             'caveat', string_agg(DISTINCT nullif(caveat, ''), '; '),
             'detail', string_agg(DISTINCT nullif(detail, ''), '; '),
             'derived', nullif(bool_or(derived), false))) AS entry
    FROM v
    WHERE scope = 'trial'
    GROUP BY source_id, label, field_key
  ) per_label
  GROUP BY source_id
),
grouped AS (
  SELECT source_id, trial_outcome_id, jsonb_object_agg(family, entries) AS "values"
  FROM (
    SELECT source_id, trial_outcome_id, family,
           jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'field', label,
             'value', value_text,
             'context', nullif(context, ''),
             'n', n,
             'events', events,
             'detail', nullif(detail, ''),
             'derived', nullif(derived, false),
             'origin', nullif(origin, 'abstract'),
             'caveat', nullif(caveat, '')
           )) ORDER BY sort_order, context, id) AS entries
    FROM v
    WHERE scope <> 'trial'
    GROUP BY source_id, trial_outcome_id, family
  ) per_family
  GROUP BY source_id, trial_outcome_id
)
SELECT t.id, t.id AS trial_outcome_id, t.source_type, t.abstract_id AS source_id,
       coalesce(t.source_url, s.source_url) AS source_url, t.nct_id, t.cancer_type, t.arm_name, t.generic_name,
       t.num_patients, t.line_of_treatment, t.expert_review,
       s.abstract_drugs, tr.arm_trial AS trial, g."values"
FROM trial_outcomes t
JOIN sources s ON s.source_id = t.abstract_id
LEFT JOIN trial tr ON tr.source_id = t.abstract_id
LEFT JOIN grouped g ON g.trial_outcome_id = t.id
UNION ALL
SELECT 'abstract_' || s.source_id || '_all', NULL, s.source_type, s.source_id,
       s.source_url, s.nct_id, s.cancer_type, 'All arms (pooled or trial-level)', NULL,
       NULL, NULL, NULL,
       s.abstract_drugs, tr.trial, g."values"
FROM sources s
LEFT JOIN grouped g ON g.source_id = s.source_id AND g.trial_outcome_id IS NULL
LEFT JOIN trial tr ON tr.source_id = s.source_id
WHERE g.source_id IS NOT NULL OR tr.source_id IS NOT NULL;

-- replace_ash_abstract as in 20261127000000_outcome_values.sql, with events in
-- the outcome_values insert, which names its columns. The signature does not
-- change, so OR REPLACE keeps the function's grants.
CREATE OR REPLACE FUNCTION replace_ash_abstract(abstract_id text, arms jsonb, vals jsonb) RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  cols text;
  sets text;
BEGIN
  IF coalesce(jsonb_array_length(arms), 0) = 0 AND coalesce(jsonb_array_length(vals), 0) = 0 THEN
    RAISE EXCEPTION 'replace_ash_abstract(%): nothing to load', abstract_id;
  END IF;
  -- Scope every write to this one ASH abstract: the abstract id must be an ASH
  -- id, and each arm's id must be the one derived from it, so the upsert can
  -- never land on another source's row (melanoma rows included) and the
  -- deletes below never reach outside ASH.
  IF abstract_id NOT LIKE 'ASH\_2025\_%' THEN
    RAISE EXCEPTION 'replace_ash_abstract(%): not an ASH 2025 abstract id', abstract_id;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(arms) a
             WHERE a->>'abstract_id' IS DISTINCT FROM replace_ash_abstract.abstract_id
                OR a->>'source_name' IS DISTINCT FROM 'extraction_results_ASH_2025'
                OR a->>'id' IS DISTINCT FROM
                   'abstract_' || replace_ash_abstract.abstract_id || '_' || (a->>'arm_id'))
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(vals) v
                WHERE v->>'source_id' IS DISTINCT FROM replace_ash_abstract.abstract_id) THEN
    RAISE EXCEPTION 'replace_ash_abstract(%): payload holds rows of another abstract', abstract_id;
  END IF;
  -- A value hangs off an arm sent with it, or off none (abstract level), so it
  -- can never attach to another source's arm or to one the reload drops.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(vals) v
             WHERE v->>'trial_outcome_id' IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(arms) a
                               WHERE a->>'id' = v->>'trial_outcome_id')) THEN
    RAISE EXCEPTION 'replace_ash_abstract(%): a value points at an arm not in the payload', abstract_id;
  END IF;

  IF jsonb_array_length(arms) > 0 THEN
    SELECT string_agg(format('%I', k), ', '),
           string_agg(format('%I = excluded.%I', k, k), ', ') FILTER (WHERE k <> 'id')
      INTO cols, sets
      FROM (SELECT DISTINCT jsonb_object_keys(a) AS k FROM jsonb_array_elements(arms) a) keys
     WHERE k NOT IN ('expert_review', 'expert_reviewed_at');
    EXECUTE format(
      'INSERT INTO trial_outcomes (%s) SELECT %s FROM jsonb_populate_recordset(null::trial_outcomes, $1)
       ON CONFLICT (id) DO UPDATE SET %s',
      cols, cols, sets
    ) USING arms;
  END IF;

  DELETE FROM trial_outcomes t
   WHERE t.abstract_id = replace_ash_abstract.abstract_id
     AND t.id <> ALL (ARRAY(SELECT a->>'id' FROM jsonb_array_elements(arms) a));

  DELETE FROM outcome_values ov WHERE ov.source_id = replace_ash_abstract.abstract_id;
  INSERT INTO outcome_values (trial_outcome_id, source_type, source_id, source_url, nct_id,
                              cancer_type, field_key, context, value_text, value_num, qualifier,
                              n, events, detail, derived, origin, caveat)
  SELECT trial_outcome_id, source_type, source_id, source_url, nct_id, cancer_type,
         field_key, context, value_text, value_num, qualifier, n, events, detail,
         derived, origin, caveat
    FROM jsonb_populate_recordset(null::outcome_values, vals);
END;
$$;
