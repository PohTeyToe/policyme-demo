"""Hand-written cases with answers worked out from the certificate by eye, not from the code.

The parity vectors (data/check_vectors.json) only show that Python and TypeScript agree with each
other. These show the checks are right. Each Codex reproduction from the round 1 review
(demo_review_codex_r1.md, findings 2 to 5, 8 and 9) is here: every one passed the old checks
and must fail the new ones.

Only public functions that existed before the redesign are used (run_case, grounding through
all_checks, rule_checks, score_run), so this file also runs against the old code.
"""
import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from checks import all_checks, rule_checks  # noqa: E402
from graph import run_case  # noqa: E402
from score import score_run  # noqa: E402
from truth import truth_record  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent


def load(cid):
    case = json.loads((ROOT / "data" / "cases" / f"{cid}.json").read_text(encoding="utf-8"))
    pages = json.loads((ROOT / "data" / "pages" / f"{cid}.json").read_text(encoding="utf-8"))["pages"]
    return case, pages


def scripted(records):
    calls = []

    def fn(message):
        calls.append(message)
        return {"record": copy.deepcopy(records[len(calls) - 1]), "cost_usd": 0, "duration_ms": 0, "wall_ms": 0, "usage": {}}
    fn.calls = calls
    return fn


def cov(rec, line, auto=1):
    return next(r for r in rec["coverages"] if r["line"] == line and r["auto"] == auto)


def paths(findings, *checks):
    return {f["path"] for f in findings if not checks or f["check"] in checks}


def graph_on(cid, mutate):
    case, pages = load(cid)
    rec = truth_record(case, pages)
    mutate(rec)
    return run_case(cid, pages, scripted([rec, rec]))


# --- Codex finding 2: a number passed when its digits appeared inside another number ---

def test_codex_2_deductible_500_read_as_0():
    # C01 prints "Deductible $500 Premium $176" for Comprehensive. A read of 0 with the same quote is wrong.
    out = graph_on("C01", lambda r: cov(r, "comprehensive").update(deductible=0))
    assert out["status"] != "clean"
    assert "coverages[auto=1,line=comprehensive].deductible" in paths(out["findings"])


def test_codex_2_purchase_price_36900_read_as_36():
    out = graph_on("C01", lambda r: r["autos"][0]["purchase_price"].update(value=36))
    assert out["status"] != "clean"
    assert "autos[0].purchase_price" in paths(out["findings"])


# --- Codex finding 3: purchase state and coverage identity were never checked ---

def test_codex_3_dcpd_flipped_to_bought():
    # C05 prints "Not purchased. Written election not to recover under DCPD." A read that says bought hides
    # the planted DCPD and Collision conflict, so the read itself must be flagged.
    def flip(r):
        cov(r, "dcpd").update(selected=True)
    out = graph_on("C05", flip)
    assert out["status"] != "clean"
    assert any(p.startswith("coverages[auto=1,line=dcpd]") for p in paths(out["findings"], "grounded"))


def test_codex_3_comprehensive_relabelled_specified_perils():
    # C01 prints Specified Perils as "Not purchased" and Comprehensive as bought.
    out = graph_on("C01", lambda r: cov(r, "comprehensive").update(line="specified_perils"))
    assert out["status"] != "clean"
    found = paths(out["findings"])
    assert any(p.startswith("coverages[auto=1,line=specified_perils]") for p in found)
    assert "coverages[auto=1,line=comprehensive]" in found  # bought on the page, missing from the read


# --- Codex finding 4: what the certificate has that the read lacks ---

def test_codex_4_drivers_2_and_3_removed():
    out = graph_on("C07", lambda r: r.update(drivers=r["drivers"][:1]))
    assert out["status"] != "clean"
    assert {"drivers[driver=2]", "drivers[driver=3]"} <= paths(out["findings"])


def test_codex_4_applicant_name_blank():
    out = graph_on("C01", lambda r: r["named_insured"]["name"].update(value=None, quote=None, page=None))
    assert out["status"] != "clean"
    assert "named_insured.name" in paths(out["findings"])


def test_bought_limit_left_blank_is_flagged():
    # C04's label reads "Increased Medical, Rehabilitation & Attendant Care ($130,000/$1,000,000)" with [X].
    out = graph_on("C04", lambda r: cov(r, "increased_mrac").update(limit=None))
    assert "coverages[auto=1,line=increased_mrac].limit" in paths(out["findings"])


def test_claim_missing_from_the_read():
    # C02 prints one chargeable claim, auto 2 on 2024/03/02.
    out = graph_on("C02", lambda r: r.update(claims=[]))
    assert out["status"] != "clean"
    assert any(p.startswith("claims[auto=2,date=2024-03-02]") for p in paths(out["findings"]))


def test_form_the_page_does_not_have():
    def add(r):
        r["endorsements"].append({"auto": 1, "form": "OPCF 20", "title": "Coverage for Transportation Replacement",
                                  "limit": 1500, "premium": 31, "quote": "OPCF 20", "page": 1})
    out = graph_on("C01", add)
    assert out["status"] != "clean"


def test_letter_layout_deductible_changed():
    # C09's letter reads "Collision or Upset: $1,000 deductible, $966." A read of $100 is wrong.
    out = graph_on("C09", lambda r: cov(r, "collision").update(deductible=100))
    assert "coverages[auto=1,line=collision].deductible" in paths(out["findings"])


# --- Codex finding 5: a retry must replace only the failed cell ---

def test_codex_5_retry_does_not_erase_a_correct_cell():
    case, pages = load("C01")
    good = truth_record(case, pages)
    first = copy.deepcopy(good)
    cov(first, "collision")["premium"] = 999  # the page prints $498
    second = copy.deepcopy(good)
    cov(second, "collision").update(premium=498, deductible=None)  # premium fixed, the right $1,000 deductible erased
    fn = scripted([first, second])
    out = run_case("C01", pages, fn)
    assert len(fn.calls) == 2
    row = cov(out["record"], "collision")
    assert (row["premium"], row["deductible"]) == (498, 1000)
    assert out["status"] == "clean"


# --- Codex finding 8: the scorer must count rows the key doesn't have ---

def score(cid, mutate):
    case, pages = load(cid)
    rec = truth_record(case, pages)
    mutate(rec)
    run = {"record": rec, "findings": all_checks(rec, pages), "attempts": [{}], "status": "x"}
    return score_run(run, case)


def test_codex_8_extra_driver_99_is_counted():
    def add(r):
        d = copy.deepcopy(r["drivers"][0])
        d["driver"] = 99
        r["drivers"].append(d)
    s = score("C01", add)
    assert len(s["extra_rows"]) == 1


def test_duplicate_driver_and_coverage_are_counted():
    def add(r):
        r["drivers"].append(copy.deepcopy(r["drivers"][0]))
        r["coverages"].append(copy.deepcopy(cov(r, "collision")))
    s = score("C01", add)
    assert len(s["extra_rows"]) == 2


def test_clean_key_scores_full_with_nothing_extra():
    s = score("C01", lambda r: None)
    assert s["right"] == s["fields"] and s["extra_rows"] == []


# --- Codex finding 9: the VIN model year cycle (49 CFR 565.15, Table VII and its note) ---

def vin_year_findings(vin, year):
    case, _ = load("C01")
    rec = truth_record(case)
    rec["autos"][0]["vin"]["value"] = vin
    rec["autos"][0]["model_year"]["value"] = year
    return [f for f in rule_checks(rec) if f["check"] == "vin_year"]


def test_codex_9_2003_vin_is_not_flagged():
    # 1HGCM82633A004352: position 7 is the digit 3, so position 10 ("3") is 2003, not 2033.
    assert vin_year_findings("1HGCM82633A004352", 2003) == []


def test_2003_vin_read_as_2033_is_flagged():
    assert len(vin_year_findings("1HGCM82633A004352", 2033)) == 1


def test_letter_in_position_7_accepts_the_2022_car():
    # 2T3H1RFVXNW184521 (C01): position 7 is F, position 10 is N, so 2022 (or 1992 for an older VIN).
    assert vin_year_findings("2T3H1RFVXNW184521", 2022) == []
    assert len(vin_year_findings("2T3H1RFVXNW184521", 2023)) == 1


# --- Finding 7 (Python side): an unreadable date is an error on that date ---

def test_bad_expiry_is_an_error_on_expiry():
    case, _ = load("C01")
    rec = truth_record(case)
    rec["policy"]["expiry_date"]["value"] = "zzz"
    bad = [f for f in rule_checks(rec) if f["check"] == "policy_dates"]
    assert [f["path"] for f in bad] == ["policy.expiry_date"]


# --- A layout with no cells: the quote check, on whole tokens ---

def test_unknown_layout_falls_back_to_whole_token_quotes():
    case, pages = load("C01")
    bare = [{k: v for k, v in p.items() if k != "tables"} for p in pages]  # no ruled cells, not the letter either
    rec = truth_record(case, bare)
    assert [f for f in all_checks(rec, bare) if f["check"] in ("grounded", "missing")] == []
    for wrong in (0, 50, 5000):
        r = copy.deepcopy(rec)
        cov(r, "comprehensive")["deductible"] = wrong
        assert "coverages[auto=1,line=comprehensive].deductible" in paths(all_checks(r, bare), "grounded"), wrong


def test_checked_coverage_with_two_printed_alternatives_never_selects_one():
    # Even a value matching the hidden key isn't grounded. Neither option nor the blank may pass.
    for value in (130_000, 1_000_000, None):
        out = graph_on("C04", lambda r: cov(r, "increased_mrac").update(limit=value))
        f, = [item for item in out["findings"] if item["path"] == "coverages[auto=1,line=increased_mrac].limit"]
        assert f["check"] == "unverified" and f["severity"] == "warn"
        assert "$130,000" in f["message"] and "$1,000,000" in f["message"]


def test_explicit_selection_wins_over_menu_order():
    from source import cov_cell

    for label in ("Limit ($100/$200)", "Limit ($200/$100)"):
        assert "bad" in cov_cell(label, "[X] $57", 1)["limit"]
        assert cov_cell(label, "[X] $200 $57", 1)["limit"]["v"] == 200
        assert cov_cell(label, "[ ]", 1)["limit"]["v"] is None
