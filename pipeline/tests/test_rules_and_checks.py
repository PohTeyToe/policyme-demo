import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from checks import grounding, quote_holds, rule_checks  # noqa: E402
from rules import licence_findings, vin_check_digit, vin_check_ok, vin_years, with_check_digit  # noqa: E402
from truth import truth_record  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
CASES = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (ROOT / "data" / "cases").glob("C*.json")}


# --- VIN (ISO 3779 check digit, model-year code) ---

def test_vin_check_digit_known_example():
    # The worked example used in NHTSA's VIN guidance: 1M8GDM9AXKP042788 has check digit X.
    assert vin_check_digit("1M8GDM9A0KP042788") == "X"
    assert vin_check_ok("1M8GDM9AXKP042788")


def test_vin_single_typo_fails():
    good = with_check_digit("1FTFW1E50MFA42816")
    assert vin_check_ok(good)
    bad = good[:12] + ("3" if good[12] != "3" else "4") + good[13:]
    assert not vin_check_ok(bad)


def test_vin_rejects_i_o_q():
    assert not vin_check_ok("1M8GDM9AXKP04278O")


def test_vin_model_year_code():
    # A letter in position 7 leaves both 30-year cycles (49 CFR 565.15, Table VII note).
    assert vin_years(with_check_digit("2T3H1RFV0NW184521")) == [1992, 2022]
    assert vin_years(with_check_digit("5YJ3E1EB0RF812664")) == [1994, 2024]


# --- Ontario licence number (AGCO) ---

def test_licence_ok():
    # Surname Raman, born 1992-04-07: digits 9-10 are 92, last two are 07.
    assert licence_findings("R1234-56789-20407", "Raman", "1992-04-07") == []


def test_licence_wrong_birth_year_and_day():
    checks = {f["check"] for f in licence_findings("R1234-56781-20409", "Raman", "1992-04-07")}
    assert checks == {"licence_birth_year", "licence_birth_day"}


def test_licence_surname_letter_is_only_a_warning():
    f = licence_findings("P1234-56789-20407", "Raman", "1992-04-07")
    assert [x["severity"] for x in f] == ["warn"]


def test_licence_bad_format():
    assert licence_findings("R123456", "Raman", "1992-04-07")[0]["check"] == "licence_format"


# --- Rule checks on the answer key itself: each planted problem fires, nothing else errors ---

@pytest.mark.parametrize("cid", sorted(CASES))
def test_planted_problems_fire_on_truth(cid):
    case = CASES[cid]
    rec = truth_record(case)
    found = {(f["check"], f["path"]) for f in rule_checks(rec)}
    for exp in case["expected"]:
        assert (exp["check"], exp["path"]) in found, f"{cid}: expected {exp} in {found}"
    expected_checks = {e["check"] for e in case["expected"]}
    unexpected_errors = [f for f in rule_checks(rec) if f["severity"] == "error" and f["check"] not in expected_checks]
    assert unexpected_errors == []


def test_dcpd_collision_rule():
    rec = truth_record(CASES["C01"])
    for r in rec["coverages"]:
        if r["line"] == "dcpd":
            r.update(selected=False, deductible=None, premium=None)
    assert any(f["check"] == "dcpd_collision" for f in rule_checks(rec))


def test_liability_minimum():
    rec = truth_record(CASES["C01"])
    for r in rec["coverages"]:
        if r["line"] == "bodily_injury":
            r["limit"] = 100_000
    assert any(f["check"] == "liability_minimum" for f in rule_checks(rec))


def test_garage_form_on_owner_policy():
    rec = truth_record(CASES["C01"])
    rec["endorsements"].append({"auto": 1, "form": "O.E.F. 78A", "title": "Excluded Driver", "limit": None, "premium": 0})
    assert any(f["check"] == "endorsement_garage" for f in rule_checks(rec))


def test_unknown_form():
    rec = truth_record(CASES["C01"])
    rec["endorsements"].append({"auto": 1, "form": "OPCF 99", "title": "Made up", "limit": None, "premium": 0})
    assert any(f["check"] == "endorsement_unknown" for f in rule_checks(rec))


# --- Grounding ---

def test_quote_holds_formats():
    assert quote_holds("2026-12-01", "runs from 12:01 a.m. on December 1, 2026 to", "date")
    assert quote_holds("2026-08-14", "HM-4471902 2026/08/14 2027/08/14", "date")
    assert quote_holds(1000000, "Liability Limit $1,000,000", "money")
    assert quote_holds(0, "OPCF 23A Lienholder Protection (no charge)", "money")
    assert not quote_holds(1000, "Deductible $500 Premium $176", "money")
    assert quote_holds(16, "16 km each way", "int")
    assert not quote_holds(16, "160 km", "int")


def test_grounding_catches_invented_quote():
    pages = json.loads((ROOT / "data" / "pages" / "C01.json").read_text(encoding="utf-8"))["pages"]
    rec = truth_record(CASES["C01"], pages)
    assert grounding(rec, pages) == []
    rec["autos"][0]["vin"] = {"value": "2T3H1RFV9NW184521", "quote": "VIN 2T3H1RFV9NW184521", "page": 1}
    f = grounding(rec, pages)
    assert [x["path"] for x in f] == ["autos[0].vin"]
