"""Known-answer tests for the round 2 review, findings 2 to 7.

Every fixture here is written by hand: two small certificates typed out cell by cell below, not
made by make_certificates.py, and records typed to match them. The expected answers were worked
out by reading those cells, not by calling the helpers under test (source.py's parsers, quote_holds,
vin_years). Only the public entry points are called: all_checks, rule_checks, run_case, score_run.
Each reproduction passed on commit 1c0c476 and fails here.
"""
import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from checks import all_checks, rule_checks  # noqa: E402
from graph import run_case  # noqa: E402
from score import score_run  # noqa: E402

# --- certificate K1: FSRA's table layout, one automobile, one driver, typed by hand ---

DRIVER_HEAD = ["No.", "Driver Name", "Age", "Marital Status", "Years Lic", ". Principal", "Secondary", "Occasional",
               "Excluded", "Serious", "Major", "Minor"]


def k1_tables():
    return [
        [["Policy Number", "Policy Effective Date (yyyy/mm/dd)", "Policy Expiry Date (yyyy/mm/dd)"],
         ["KA-100", "2026/03/01", "2027/03/01 12:01 a.m."]],
        [["Date Prepared", "Broker/Agent", ""], ["2026/02/10", "Test Brokers", ""],
         ["Named Insured and Primary Address", "", "Lessor (if applicable)"], ["Jane Roe, 1 Main St, Toronto ON M1M 1M1", "", "None"]],
        [["", "Automobile 1"], ["Model Year and Make", "2022 Toyota"], ["Model and Body Type", "RAV4 LE 4DR SUV"],
         ["Serial No./V.I.N.", "2T3H1RFVXNW184521"], ["Purchase Price/List Price New", "$36,900"]],
        [["Liability", "Auto 1: Limit / Premium"], ["Liability Limit", "$1,000,000"], ["Bodily Injury", "$600"],
         ["Property Damage", "$100"], ["Accident Benefits (Standard Benefits)", "As stated in Section 4 of Policy $300"]],
        [["Other Coverages", "Auto 1: Deductible / Premium"], ["Direct Compensation - Property Damage", "Deductible $0 Premium $200"],
         ["Comprehensive (excluding Collision or Upset)", "Deductible $500 Premium $176"]],
        [["Auto", "Form", "Name", "Limit", "Premium"], ["", "None", "", "", ""]],
        [["Premium", "Automobile 1"], ["Total Premium for each Automobile", "$1,376"], ["Total Policy Premium", "$1,376"]],
        [DRIVER_HEAD, ["1", "Jane Roe", "40", "Single", "20", "1", "", "", "", "0", "0", "0"]],
        [["Chargeable Claims: Auto", "Date (yyyy/mm/dd)", "Coverage"], ["None", "", ""]],
        [["Auto", "Kilometres Driven Annually", "To Work (One Way)", "Lienholder (to whom loss may be jointly payable)"],
         ["1", "12,000 km", "10 km", "None"]],
    ]


BAND = "MADE-UP SAMPLE K1: not a real certificate, insurer, broker or person.\n"


def page(tables=None, text=BAND + "Test Mutual Insurance\nCertificate of Automobile Insurance (Ontario)"):
    return {"page": 1, "width": 612, "height": 792, "image": "", "text": text, "layout": text, "words": [],
            "tables": tables if tables is not None else []}


def f(value, quote=""):
    return {"value": value, "quote": quote, "page": 1}


def cov(line, premium, limit=None, deductible=None):
    return {"auto": 1, "line": line, "selected": True, "limit": limit, "deductible": deductible, "premium": premium,
            "quote": "", "page": 1}


def k1_record():
    """The right read of K1, typed by hand."""
    return {
        "policy": {"insurer": f("Test Mutual Insurance"), "policy_number": f("KA-100"), "effective_date": f("2026-03-01"),
                   "expiry_date": f("2027-03-01"), "date_prepared": f("2026-02-10"), "broker": f("Test Brokers")},
        "named_insured": {"name": f("Jane Roe"), "address": f("1 Main St, Toronto ON M1M 1M1")},
        "autos": [{"auto": 1, "model_year": f(2022), "make": f("Toyota"), "model_body": f("RAV4 LE 4DR SUV"),
                   "vin": f("2T3H1RFVXNW184521"), "purchase_price": f(36900), "annual_km": f(12000), "commute_km": f(10),
                   "lienholder": f(None)}],
        "drivers": [{"driver": 1, "name": f("Jane Roe"), "age": f(40), "marital_status": f("Single"), "years_licensed": f(20),
                     "principal": f("1"), "secondary": f(""), "occasional": f(""), "excluded": f(""),
                     "conv_serious": f(0), "conv_major": f(0), "conv_minor": f(0)}],
        "coverages": [cov("bodily_injury", 600, limit=1_000_000), cov("property_damage", 100, limit=1_000_000),
                      cov("ab_standard", 300), cov("dcpd", 200, deductible=0), cov("comprehensive", 176, deductible=500)],
        "endorsements": [], "claims": [],
        "premiums": {"autos": [{"auto": 1, "total": f(1376)}], "total_policy_premium": f(1376)},
        "remarks": None,
    }


def scripted(records):
    calls = []

    def fn(message):
        calls.append(message)
        return {"record": copy.deepcopy(records[min(len(calls), len(records)) - 1]), "cost_usd": 0, "duration_ms": 0,
                "wall_ms": 0, "usage": {}}
    return fn


def status(findings):
    sev = {x["severity"] for x in findings}
    return "conflict" if "error" in sev else "confirm" if sev else "clean"


def on(findings, path, check=None):
    return [x for x in findings if x["path"] == path and (check is None or x["check"] == check)]


def with_cell(tables, t, r, c, value):
    tables = copy.deepcopy(tables)
    tables[t][r][c] = value
    return tables


def test_k1_right_read_is_clean():
    # The control: every cell typed above, read right, passes every check.
    assert all_checks(k1_record(), [page(k1_tables())]) == []


# --- Finding 3: decimal amounts were cut to whole dollars and passed ---

def test_finding_3_deductible_with_cents_is_not_verified():
    # "Deductible $500.50 Premium $176.00": the deductible has cents, so a read of 500 can't be called right.
    tables = with_cell(k1_tables(), 4, 2, 1, "Deductible $500.50 Premium $176.00")
    out = all_checks(k1_record(), [page(tables)])
    assert [x["check"] for x in on(out, "coverages[auto=1,line=comprehensive].deductible")] == ["unverified"]
    assert "$500.50" in on(out, "coverages[auto=1,line=comprehensive].deductible")[0]["message"]
    # $176.00 is exactly $176, so the premium is verified and gets no finding.
    assert on(out, "coverages[auto=1,line=comprehensive].premium") == []
    assert status(out) != "clean"


def test_finding_3_graph_does_not_route_cents_as_clean():
    tables = with_cell(k1_tables(), 4, 2, 1, "Deductible $500.50 Premium $176")
    out = run_case("K1", [page(tables)], scripted([k1_record()]))
    assert out["status"] != "clean"


def test_finding_3_quote_fallback_does_not_find_500_in_500_50():
    # A layout the reader doesn't know (no tables, not the letter): only the quote check runs.
    text = "Comprehensive Deductible $500.50 Premium $176"
    rec = k1_record()
    c = next(r for r in rec["coverages"] if r["line"] == "comprehensive")
    c["quote"] = text
    out = all_checks(rec, [page([], text=BAND + text)])
    assert on(out, "coverages[auto=1,line=comprehensive].deductible") != []
    assert on(out, "coverages[auto=1,line=comprehensive].premium") == []


# --- Finding 5: malformed tables crashed, repeated drivers were merged and passed ---

def test_finding_5_empty_table_does_not_crash_and_needs_a_person():
    out = all_checks(k1_record(), [page(k1_tables() + [[]])])
    assert [x["check"] for x in on(out, "certificate")] == ["unverified"]
    out = all_checks(k1_record(), [page(k1_tables() + [[[]]])])
    assert [x["check"] for x in on(out, "certificate")] == ["unverified"]
    assert status(out) == "confirm"


def test_empty_premium_row_does_not_crash_and_needs_a_person():
    # Review round 3: a row with no cells inside the premium table raised IndexError.
    tables = k1_tables()
    tables[6].append([])
    out = all_checks(k1_record(), [page(tables)])
    assert [x["check"] for x in on(out, "premiums")] == ["unverified"]
    assert "no cells" in on(out, "premiums")[0]["message"]
    # The two printed premium rows still read and match, so nothing else is flagged.
    assert [x for x in out if x["path"] != "premiums"] == []
    assert status(out) == "confirm"


def test_finding_5_short_policy_row_does_not_crash():
    tables = k1_tables()
    tables[0][1] = ["KA-100", "2026/03/01"]  # the expiry cell is gone
    out = all_checks(k1_record(), [page(tables)])
    for p in ("policy.policy_number", "policy.effective_date", "policy.expiry_date"):
        assert [x["check"] for x in on(out, p)] == ["unverified"], p


def test_finding_5_repeated_driver_row_is_not_merged():
    tables = k1_tables()
    tables[7].append(["1", "John Roe", "52", "Married", "30", "1", "", "", "", "0", "0", "0"])
    out = all_checks(k1_record(), [page(tables)])
    assert [x["check"] for x in on(out, "drivers[0]")] == ["unverified"]
    assert "more than once" in on(out, "drivers[0]")[0]["message"]
    assert status(out) != "clean"


def test_finding_5_short_driver_row_needs_a_person():
    tables = k1_tables()
    tables[7][1] = ["1", "Jane Roe", "40", "Single", "20", "1"]
    out = all_checks(k1_record(), [page(tables)])
    assert [x["check"] for x in on(out, "drivers[0]")] == ["unverified"]


def test_repeated_coverage_row_is_not_merged():
    tables = k1_tables()
    tables[4].append(["Comprehensive (excluding Collision or Upset)", "Deductible $1,000 Premium $90"])
    out = all_checks(k1_record(), [page(tables)])
    assert [x["check"] for x in on(out, "coverages[auto=1,line=comprehensive]")] == ["unverified"]


def test_unknown_coverage_wording_needs_a_person():
    tables = with_cell(k1_tables(), 4, 2, 1, "Deductible $500 Premium $176 (see schedule)")
    out = all_checks(k1_record(), [page(tables)])
    assert [x["check"] for x in on(out, "coverages[auto=1,line=comprehensive]")] == ["unverified"]


# --- Finding 7: a valid date in another format was reported as a blank cell ---

def test_finding_7_iso_dates_on_the_certificate_are_read_as_dates():
    tables = with_cell(k1_tables(), 0, 1, 1, "2026-03-01")
    tables = with_cell(tables, 0, 1, 2, "2027-03-01")
    assert all_checks(k1_record(), [page(tables)]) == []


def test_finding_7_unknown_date_format_is_unreadable_not_blank():
    tables = with_cell(k1_tables(), 0, 1, 1, "03/01/2026")
    out = on(all_checks(k1_record(), [page(tables)]), "policy.effective_date")
    assert [x["check"] for x in out] == ["unverified"]
    assert "blank" not in out[0]["message"]


def test_finding_7_impossible_date_is_unreadable():
    tables = with_cell(k1_tables(), 0, 1, 1, "2026/02/30")
    assert [x["check"] for x in on(all_checks(k1_record(), [page(tables)]), "policy.effective_date")] == ["unverified"]


def test_blank_date_cell_is_still_reported_as_blank():
    tables = with_cell(k1_tables(), 0, 1, 1, "")
    out = on(all_checks(k1_record(), [page(tables)]), "policy.effective_date", "grounded")
    assert len(out) == 1 and "leaves this blank" in out[0]["message"]


# --- Finding 2: C09-style letter, the make decided where make and model split ---

LETTER = (
    "Larkfield Test Insurance\n"
    "Policy LT-1 runs from 12:01 a.m. on March 1, 2026 to 12:01 a.m. on March 1, 2027. This certificate was\n"
    "prepared on February 10, 2026 by your broker, Test Brokers.\n"
    "Named insured: Jane Roe, 1 Main St, Toronto ON M1M 1M1. No lessor.\n"
    "Your car: a 2024 {car}, VIN 5YJ3E1EB3RF812664, bought for $61,990. You told us you drive about 13,000 km a year, 16 km\n"
    "each way to work.\n"
)


def letter_record(make, model_body):
    rec = k1_record()
    rec["policy"].update(insurer=f("Larkfield Test Insurance"), policy_number=f("LT-1"), date_prepared=f("2026-02-10"))
    rec["autos"] = [{"auto": 1, "model_year": f(2024), "make": f(make), "model_body": f(model_body),
                     "vin": f("5YJ3E1EB3RF812664"), "purchase_price": f(61990), "annual_km": f(13000), "commute_km": f(16),
                     "lienholder": f(None)}]
    return rec


def letter(car):
    return [page([], text=BAND + LETTER.format(car=car))]


def test_finding_2_letter_right_split_passes():
    out = all_checks(letter_record("Tesla", "MODEL 3 LONG RANGE AWD 4DR SEDAN"), letter("Tesla MODEL 3 LONG RANGE AWD 4DR SEDAN"))
    assert on(out, "autos[0].make") == [] and on(out, "autos[0].model_body") == []


def test_finding_2_letter_wrong_split_is_caught():
    rec = letter_record("Tesla MODEL", "3 LONG RANGE AWD 4DR SEDAN")
    pages = letter("Tesla MODEL 3 LONG RANGE AWD 4DR SEDAN")
    out = all_checks(rec, pages)
    assert on(out, "autos[0].make") != [] and on(out, "autos[0].model_body") != []
    assert run_case("L1", pages, scripted([rec]))["status"] != "clean"


def test_finding_2_make_not_on_the_list_is_never_clean():
    # "Zephyr Motors" is no make the reader knows, so it can't place the split: confirm, whatever the read says.
    out = all_checks(letter_record("Zephyr Motors", "ROADSTER 2DR COUPE"), letter("Zephyr Motors ROADSTER 2DR COUPE"))
    assert [x["check"] for x in on(out, "autos[0].make")] == ["unverified"]
    assert [x["check"] for x in on(out, "autos[0].model_body")] == ["unverified"]


# --- Finding 4: the VIN year cycle (49 CFR 565.15 note to Table VII, 565.15(b), 565.25(b)) ---
# 2T3H1RFVXNW184521: position 7 is R (a letter), position 10 is N. N is 1992 or 2022; a letter in
# position 7 on a car, MPV or light truck means 2010 to 2039, so 2022 only.

def vin_rec(vin, year, body):
    rec = k1_record()
    rec["autos"][0].update(vin=f(vin), model_year=f(year), model_body=f(body))
    return rec


def vin_year_findings(vin, year, body):
    return [x for x in rule_checks(vin_rec(vin, year, body)) if x["check"] == "vin_year"]


def test_finding_4_letter_in_position_7_rules_out_1992():
    assert len(vin_year_findings("2T3H1RFVXNW184521", 1992, "RAV4 LE 4DR SUV")) == 1
    assert vin_year_findings("2T3H1RFVXNW184521", 2022, "RAV4 LE 4DR SUV") == []


def test_finding_4_digit_in_position_7_means_the_older_cycle():
    # 1HGCM82633A004352: position 7 is 2 (a digit), position 10 is 3: 2003, never 2033.
    assert vin_year_findings("1HGCM82633A004352", 2003, "ACCORD EX 4DR SEDAN") == []
    assert len(vin_year_findings("1HGCM82633A004352", 2033, "ACCORD EX 4DR SEDAN")) == 1


def test_finding_4_outside_the_scope_both_years_stay_open():
    # A motorcycle is outside the position 7 rule, so N can still mean 1992.
    assert vin_year_findings("2T3H1RFVXNW184521", 1992, "TOURING MOTORCYCLE") == []


# --- Finding 6: two extra copies of a row were counted as one ---

def tiny_case():
    rec = k1_record()
    return {
        "id": "K1", "policy": {k: v["value"] for k, v in rec["policy"].items()},
        "named_insured": {k: v["value"] for k, v in rec["named_insured"].items()},
        "autos": [], "drivers": [],
        "coverages": [{"auto": 1, "line": "bodily_injury", "selected": True, "limit": 1_000_000, "deductible": None, "premium": 600}],
        "endorsements": [{"auto": 1, "form": "OPCF 44R", "limit": None, "premium": 27}],
        "claims": [], "premiums": {"autos": [], "total_policy_premium": 627}, "remarks": None, "expected": [],
    }


def tiny_run(extra_bi=0, extra_44r=0):
    rec = {"policy": k1_record()["policy"], "named_insured": k1_record()["named_insured"], "autos": [], "drivers": [],
           "coverages": [cov("bodily_injury", 600, limit=1_000_000)] * (1 + extra_bi),
           "endorsements": [{"auto": 1, "form": "OPCF 44R", "title": "Family Protection Coverage", "limit": None,
                             "premium": 27, "quote": "", "page": 1}] * (1 + extra_44r),
           "claims": [], "premiums": {"autos": [], "total_policy_premium": f(627)}, "remarks": None}
    return {"case": "K1", "record": rec, "findings": [], "attempts": [{"cost_usd": 0, "duration_ms": 0, "feedback": []}],
            "status": "clean"}


def test_finding_6_every_extra_copy_is_counted():
    assert score_run(tiny_run(), tiny_case())["extra_rows"] == []
    assert len(score_run(tiny_run(extra_bi=2), tiny_case())["extra_rows"]) == 2
    assert len(score_run(tiny_run(extra_44r=2), tiny_case())["extra_rows"]) == 2
    # Unflagged, both copies are wrong rows shown as filled.
    assert len(score_run(tiny_run(extra_bi=2, extra_44r=2), tiny_case())["wrong_shown_filled"]) == 4
