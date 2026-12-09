"""Tests for the deterministic checks on extracted ASH values."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))

from ash_checks import (  # noqa: E402
    cell_flags,
    count_mismatch,
    quote_found,
    same_on_arms,
    timepoint_in_quote,
    written_events,
)
from ash_fields import Family, SheetField  # noqa: E402

TEXT = "Median PFS was 30.1 months (HR 0.55; 95% CI 0.41\u20130.74). CRS in 8 of 21 patients."


def _f(name: str, value_type: str, scope: str = "arm") -> SheetField:
    return SheetField(
        name.lower().replace(" ", "_"),
        name,
        "fam",
        scope,
        "abstract",
        value_type,
        (),
        "",
        "",
        "All",
        "",
    )


def _cell(value: str, quote: str, **kw: object) -> dict[str, object]:
    return {
        "value": value,
        "quote": quote,
        "detail": "",
        "derived": False,
        **kw,
    }


def test_quote_found_ignores_whitespace_and_dash_variants():
    assert quote_found("95%  CI 0.41-0.74", TEXT)
    assert not quote_found("95% CI 0.40-0.74", TEXT)
    assert not quote_found("", TEXT)


def test_clean_value_has_no_flags():
    assert (
        cell_flags(
            _f("Median PFS", "months_or_nr"),
            _cell("30.1", "Median PFS was 30.1 months"),
            TEXT,
        )
        == []
    )


def test_flags():
    pfs = _f("Median PFS", "months_or_nr")
    assert cell_flags(pfs, _cell("30.1", "PFS was thirty"), TEXT) == [
        "quote_not_in_abstract",
        "number_not_in_quote",
    ]
    assert "bad_type" in cell_flags(
        pfs, _cell("30.1 months", "Median PFS was 30.1 months"), TEXT
    )
    assert cell_flags(_f("HR PFS", "number"), _cell("0.55", "HR 0.55"), TEXT) == [
        "measure_not_in_quote"
    ]
    crs = _f("CRS any grade", "percent")
    assert cell_flags(crs, _cell("38.1", "CRS in 8 of 21 patients"), TEXT) == [
        "number_not_in_quote"
    ]
    assert (
        cell_flags(crs, _cell("38.1", "CRS in 8 of 21 patients", derived=True), TEXT)
        == []
    )
    assert "bad_type" in cell_flags(
        crs, _cell("138", "CRS in 8 of 21 patients", derived=True), TEXT
    )


def test_same_on_arms():
    fam = Family(
        "fam",
        "Fam",
        (_f("CRS any grade", "percent"), _f("HR PFS", "number", "comparison")),
    )
    cell = _cell("33", "CRS in 33%")
    arms = {"arm_1": {"crs_any_grade": cell}, "arm_2": {"crs_any_grade": dict(cell)}}
    assert same_on_arms(fam, {"arms": arms}) == {
        ("arm_1", "crs_any_grade"),
        ("arm_2", "crs_any_grade"),
    }
    arms["arm_2"]["crs_any_grade"]["value"] = "40"
    assert same_on_arms(fam, {"arms": arms}) == set()


def test_timepoint_in_quote():
    assert timepoint_in_quote("Median PFS", "anything")
    assert timepoint_in_quote("PFS rate 24 mo", "24-month PFS was 71%")
    assert timepoint_in_quote("PFS rate 24 mo", "PFS at 2 years was 71%")
    assert not timepoint_in_quote("PFS rate 24 mo", "30-month PFS was 71%")
    assert not timepoint_in_quote("PFS rate 36 mo", "30-month PFS was 38.1%")
    assert timepoint_in_quote("OS rate 12 mo", "The 1-year OS is 85%")
    assert timepoint_in_quote("PFS rate 60 months / 5 years", "5-year PFS 90%")
    rate = _f("PFS rate 36 mo", "percent")
    assert "timepoint_not_in_quote" in cell_flags(
        rate, _cell("30.1", "Median PFS was 30.1 months"), TEXT
    )


def test_one_event_rate_is_not_an_overall_ae_rate():
    f = _f("Grade >=3 TRAEs", "percent")
    q = "lymphopenia (74%, G3/4 67%)"
    assert "not_overall_ae" in cell_flags(f, _cell("67", q), q)
    q = "Grade >=3 TRAEs occurred in 57%"
    assert "not_overall_ae" not in cell_flags(f, _cell("57", q), q)


def test_a_mean_is_not_a_median():
    f = _f("Median line of therapy", "number")
    q = "a mean of 5.2 prior lines"
    assert "mean_not_median" in cell_flags(f, _cell("5.2", q), q)
    q = "median 4 prior lines (mean 5.2)"
    assert "mean_not_median" not in cell_flags(f, _cell("4", q), q)


def test_ae_class_tag_must_be_fixed_and_worded_in_the_abstract():
    from dataclasses import replace

    field = replace(_f("Grade >=3 neutropenia", "percent"), detail="AE class")
    text = "Grade >=3 treatment-emergent neutropenia occurred in 40%."
    quote = "neutropenia occurred in 40%"

    def flags(detail: str, source: str = text) -> list[str]:
        return cell_flags(field, _cell("40", quote, detail=detail), source)

    assert flags("TEAE") == []
    assert flags("not stated") == []
    assert flags("lymphopenia; TEAE") == []
    assert flags("") == ["bad_ae_class"]
    assert flags("treatment-emergent") == ["bad_ae_class"]
    assert flags("TRAE") == ["ae_class_not_in_abstract"]  # never assumed
    no_class = "Grade >=3 neutropenia occurred in 40%."
    assert flags("TEAE", no_class) == ["ae_class_not_in_abstract"]
    # extras carry no detail, so no class check
    assert cell_flags(field, {"value": "40", "quote": quote}, text) == []


def test_evidence_needs_a_stated_cut_off_per_part():
    f = _f("Evidence", "text", "trial")
    q = "The most common TEAEs (\u2265 20%) were anemia (31%) and grade \u22653 TEAEs in \u22655% of pts"

    def flags(value: str, quote: str = q) -> list[str]:
        return cell_flags(f, _cell(value, quote), quote)

    assert flags("TEAEs >=20%") == []
    assert flags("TEAEs >=20%; grade >=3 TEAEs >=5%") == []
    assert flags("TEAEs in >1 patient", "TEAEs in >1 patient were rash") == []
    listed = "The most common TEAEs were anemia (31%) and nausea (20%)"
    assert flags("TEAEs >=20%", listed) == ["threshold_not_in_quote"]  # a listed rate
    assert flags("most common TEAEs", listed) == ["threshold_not_in_quote"]
    assert flags("TEAEs >=20%; grade 3-4 TEAEs") == ["threshold_not_in_quote"]


def test_an_nct_number_is_not_a_trial_name():
    f = _f("Trial name", "text", "trial")
    q = "CARTITUDE-4 (NCT04181827) randomized patients"
    assert cell_flags(f, _cell("CARTITUDE-4", q), q) == []
    assert cell_flags(f, _cell("NCT04181827", q), q) == ["nct_as_trial_name"]


def test_rmst_needs_rmst_in_quote():
    f = _f("RMST PFS", "months")
    median = "median PFS was 14.2 months"
    rmst = "24-month RMST for PFS was 18.0 months"
    assert "measure_not_in_quote" in cell_flags(f, _cell("14.2", median), median)
    assert "measure_not_in_quote" not in cell_flags(f, _cell("18.0", rmst), rmst)


def test_count_mismatch():
    assert not count_mismatch("38.1", 8, 21)
    assert not count_mismatch("38", 8, 21)  # whole-percent rounding
    assert count_mismatch("45", 8, 21)
    assert count_mismatch("50", 30, 21)  # events above n
    assert not count_mismatch("45", None, 21)  # nothing to compare
    assert not count_mismatch("45", 8, None)
    assert not count_mismatch("NR", 8, 21)
    assert not count_mismatch("0", 0, 0)  # no patients, no rate to compare


def test_event_count_flags():
    crs = _f("CRS any grade", "percent")
    quote = "CRS in 8 of 21 patients"
    wrong_rate = _cell("45", quote, derived=True, n="21", events="8")
    assert "count_mismatch" in cell_flags(crs, wrong_rate, TEXT)
    unwritten = _cell("38.1", quote, derived=True, n="21", events="9")
    assert "events_not_in_quote" in cell_flags(crs, unwritten, TEXT)
    right = _cell("38.1", quote, derived=True, n="21", events="8")
    assert cell_flags(crs, right, TEXT) == []


def test_event_count_must_be_in_its_quote():
    text = "Of 21 patients, CRS occurred in 38.1%. Median follow-up 8 months."
    crs = _f("CRS any grade", "percent")
    cell = _cell("38.1", "CRS occurred in 38.1%", n="21", events="8")
    assert "events_not_in_quote" in cell_flags(crs, cell, text)  # 8 is elsewhere
    assert written_events(cell) == ""
    assert written_events(_cell("38.1", "CRS in 8 of 21", events="8")) == "8"
    assert written_events(_cell("38.1", "CRS in 8 of 21", events="²")) == ""


def test_count_above_n_flags_whatever_the_value():
    assert count_mismatch("<1", 30, 21)
    assert count_mismatch("NR", 30, 21)


def test_counts_checked_on_rates_only():
    count = _f("Patients treated", "count")
    cell = _cell("3", "3 of 21 patients were treated", n="21", events="3")
    assert "count_mismatch" not in cell_flags(count, cell, cell["quote"])


def test_superscript_count_does_not_crash():
    crs = _f("CRS any grade", "percent")
    cell = _cell("38.1", "CRS in 8 of 21²", n="21", events="²")
    assert "events_not_in_quote" in cell_flags(crs, cell, cell["quote"])
