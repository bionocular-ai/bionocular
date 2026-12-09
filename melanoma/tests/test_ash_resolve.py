"""Tests for the tracked ASH resolver (resolved.json)."""

import csv
import json
import shutil
import sys
from collections import Counter
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))

import ash_resolve  # noqa: E402
from ash_resolve import resolve_run  # noqa: E402

RUN = Path(__file__).parent / "fixtures" / "ash_supabase" / "run"
KEYS = {
    "abstract", "doi", "indication", "nct_ids", "arm_id", "arm_name", "arm_role",
    "field_key", "context", "value_text", "n", "events", "detail", "derived", "origin", "caveat",
}  # fmt: skip


@pytest.fixture(scope="module")
def records() -> list[dict]:
    return resolve_run(RUN)


def _main(records: list[dict], abstract: str, key: str, arm: str | None) -> list[dict]:
    return [
        r
        for r in records
        if (r["abstract"], r["field_key"], r["arm_id"], r["context"])
        == (abstract, key, arm, "")
    ]


def test_cleared_value_absent(records):
    assert _main(records, "101", "cr_rate", "arm_1") == []
    assert [r["value_text"] for r in _main(records, "101", "cr_rate", "arm_2")] == [
        "50"
    ]


def test_override_applied(records):
    [r] = _main(records, "102", "cr_rate", "arm_1")
    assert r["value_text"] == "42" and r["caveat"] is None
    assert r["nct_ids"] == [] and r["indication"] == "Multiple Myeloma"


def test_caveat_from_note(records):
    [r] = _main(records, "103", "cr_rate", "arm_1")
    assert r["value_text"] == "60"
    assert r["caveat"] == "possible source error, literal value kept: needs a person"


def test_no_quote_key(records):
    assert records and all(set(r) == KEYS for r in records)


def test_registry_origin(records):
    [r] = _main(records, "103", "route", "arm_1")
    assert r["origin"] == "registry" and r["value_text"] == "IV"  # full_v2 beats v1
    assert {r["origin"] for r in records if r["field_key"] != "route"} == {"abstract"}


def test_trial_scope_has_no_arm(records):
    [r] = [r for r in records if r["field_key"] == "response_criteria"]
    assert r["arm_id"] is None and r["arm_name"] is None and r["value_text"] == "iwCLL"
    assert r["indication"] == "Chronic Lymphocytic Leukemia" and r["doi"].endswith(
        "101"
    )


def test_pooled_and_extra(records):
    pooled = [r for r in records if r["abstract"] == "101" and r["arm_id"] is None]
    assert {(r["field_key"], r["context"], r["value_text"]) for r in pooled} == {
        ("response_criteria", "", "iwCLL"),
        ("cr_rate", "all patients", "30"),
    }
    [extra] = [r for r in records if r["context"] == "del17p"]
    assert (extra["arm_id"], extra["value_text"], extra["n"]) == ("arm_1", "90", 10)
    assert extra["events"] == 9
    assert {r["events"] for r in records if r is not extra} == {None}


def test_dose_levels_named_apart(records):
    names = {r["arm_id"]: r["arm_name"] for r in records if r["abstract"] == "104"}
    assert names == {"arm_1": "drug E [10 mg]", "arm_2": "drug E [20 mg]"}


def test_nct_ids_in_citation_order(records):
    # 104 cites NCT00000104 before the numerically lower NCT00000050; NCT00000070
    # is not in the text, so it goes last, in its existing order
    assert {tuple(r["nct_ids"]) for r in records if r["abstract"] == "104"} == {
        ("NCT00000104", "NCT00000050", "NCT00000070")
    }


IMWG = {
    "protocolSection": {
        "outcomesModule": {"primaryOutcomes": [{"measure": "CR rate per IMWG"}]}
    }
}


def _cli(monkeypatch, tmp_path, *flags, studies=None) -> Path:
    """Runs the CLI on a copy of the fixture run, with the registry served from
    `studies` instead of ClinicalTrials.gov. Returns the copy."""
    run = tmp_path / "run"
    if not run.exists():
        shutil.copytree(RUN, run)
    monkeypatch.setattr(
        ash_resolve, "fetch", lambda nct, cache, client: (studies or {}).get(nct)
    )
    monkeypatch.setattr(sys, "argv", ["ash_resolve.py", "--run", str(run), *flags])
    ash_resolve.main()
    return run


def test_registry_criteria_filled_by_default(monkeypatch, tmp_path):
    run = _cli(monkeypatch, tmp_path, studies={"NCT00000103": IMWG})
    out = json.loads((run / "resolved.json").read_text())
    [crit] = [
        r
        for r in out
        if r["origin"] == "registry" and r["field_key"] == "response_criteria"
    ]
    assert (crit["abstract"], crit["value_text"]) == ("103", "IMWG")
    tags = (run / "trial_cancer_types.csv").read_text().splitlines()
    assert tags[0] == "nct_id,cancer_types" and len(tags) > 1
    run = _cli(
        monkeypatch, tmp_path, "--no-registry-criteria", studies={"NCT00000103": IMWG}
    )
    out = json.loads((run / "resolved.json").read_text())
    assert not [
        r
        for r in out
        if r["field_key"] == "response_criteria" and r["origin"] == "registry"
    ]


def test_failed_check_leaves_resolved_json(monkeypatch, tmp_path):
    run = tmp_path / "run"
    shutil.copytree(RUN, run)
    (run / "resolved.json").write_text("previous")
    monkeypatch.setattr(
        ash_resolve, "check_xlsx", lambda records, path: (["bad"], Counter())
    )
    with pytest.raises(SystemExit) as e:
        _cli(monkeypatch, tmp_path, "--check-xlsx", "sheet.xlsx")
    assert e.value.code == 1
    assert (run / "resolved.json").read_text() == "previous"


def test_zero_registry_fills(monkeypatch, tmp_path, capsys):
    run = _cli(monkeypatch, tmp_path)
    assert json.loads((run / "resolved.json").read_text()) == resolve_run(RUN)
    with (run / "spot_check.csv").open() as f:
        assert list(csv.reader(f)) == [
            ["abstract", "nct", "set", "indication", "sentence", "ok", "why"]
        ]
    assert "registry criteria: 0 filled" in capsys.readouterr().out


def _study(nct: str) -> dict:  # a cached ClinicalTrials.gov record
    return {"protocolSection": {"identificationModule": {"nctId": nct}}}


def test_alias_swapped_for_current_id():
    recs = [{"abstract": "2469", "nct_ids": ["NCT06681922"]}]
    out = ash_resolve.canonical_ncts(recs, {"NCT06681922": _study("NCT05289167")})
    assert out[0]["nct_ids"] == ["NCT05289167"]


def test_alias_and_current_id_collapse_to_one():
    recs = [{"abstract": "1", "nct_ids": ["NCT06681922", "NCT05289167"]}]
    studies = {
        "NCT06681922": _study("NCT05289167"),
        "NCT05289167": _study("NCT05289167"),
    }
    assert ash_resolve.canonical_ncts(recs, studies)[0]["nct_ids"] == ["NCT05289167"]


def test_uncached_id_kept_as_cited():
    recs = [{"abstract": "1", "nct_ids": ["NCT00000009"]}]
    assert ash_resolve.canonical_ncts(recs, {"NCT00000009": {}})[0]["nct_ids"] == [
        "NCT00000009"
    ]
    assert ash_resolve.canonical_ncts(recs, {})[0]["nct_ids"] == ["NCT00000009"]


def test_trial_tags_cover_every_cited_trial():
    aml, gvhd = "Acute Myeloid Leukemia", "Allogeneic Transplant / GVHD"
    recs = [
        {"abstract": "1", "nct_ids": ["NCT1", "NCT2"], "indication": aml},
        {"abstract": "1", "nct_ids": ["NCT1", "NCT2"], "indication": aml},
        {"abstract": "2", "nct_ids": ["NCT1"], "indication": gvhd},
        {"abstract": "3", "nct_ids": [], "indication": "Multiple Myeloma"},
    ]
    assert ash_resolve.trial_tags(recs) == {"NCT1": [aml, gvhd], "NCT2": [aml]}


def _named(nct: str, acronym: str) -> dict:
    return {
        "protocolSection": {"identificationModule": {"nctId": nct, "acronym": acronym}}
    }


def _abstract(nct_ids: list[str], trial_name: str | None) -> list[dict]:
    rows = [
        {
            "abstract": "3600",
            "nct_ids": nct_ids,
            "field_key": "orr_rate",
            "value_text": "88.9",
        }
    ]
    if trial_name:
        rows.append(
            {
                "abstract": "3600",
                "nct_ids": nct_ids,
                "field_key": "trial_name",
                "value_text": trial_name,
            }
        )
    return rows


def test_primary_is_the_cited_trial_the_abstract_names():
    studies = {
        "NCT06091254": _named("NCT06091254", "OLYMPIA-1"),
        "NCT06097364": _named("NCT06097364", "OLYMPIA-2"),
    }
    out = ash_resolve.primary_first(
        _abstract(["NCT06091254", "NCT06097364"], "OLYMPIA-2"), studies
    )
    assert {tuple(r["nct_ids"]) for r in out} == {("NCT06097364", "NCT06091254")}


def test_primary_stays_first_cited_without_a_name_match():
    studies = {"NCT1": _named("NCT1", "ELM-2"), "NCT2": _named("NCT2", "")}
    for name in (None, "Unrelated"):
        out = ash_resolve.primary_first(_abstract(["NCT1", "NCT2"], name), studies)
        assert {tuple(r["nct_ids"]) for r in out} == {("NCT1", "NCT2")}


def test_name_match_ignores_case_and_punctuation():
    studies = {"NCT1": _named("NCT1", "ACCEPT"), "NCT2": _named("NCT2", "REMoDL A")}
    out = ash_resolve.primary_first(_abstract(["NCT1", "NCT2"], "REMoDL-A"), studies)
    assert out[0]["nct_ids"][0] == "NCT2"


def test_a_patched_value_drops_its_event_count():
    text = "ORR was 62% (31 of 50)."
    row = {"abstract": "1", "arm": "arm_1", "field": "ORR", "kind": "field",
           "context": "", "value": "80", "n": "50", "events": "40",
           "value_ok": "no", "right_value": "62", "right_quote": "ORR was 62%"}  # fmt: skip
    ash_resolve._resolve([row], {}, {}, {"1": text}, Counter())
    assert row["value"] == "62" and row["events"] == ""
