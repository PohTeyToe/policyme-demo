import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from checks import table_check  # noqa: E402
from graph import run_case  # noqa: E402
from layout import rating_table  # noqa: E402
from truth import truth_record  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent


def load(cid):
    case = json.loads((ROOT / "data" / "cases" / f"{cid}.json").read_text(encoding="utf-8"))
    pages = json.loads((ROOT / "data" / "pages" / f"{cid}.json").read_text(encoding="utf-8"))["pages"]
    return case, pages


def scripted(records):
    """A stand-in model that returns the given records in order and remembers what it was asked."""
    calls = []

    def fn(message):
        calls.append(message)
        return {"record": copy.deepcopy(records[len(calls) - 1]), "cost_usd": 0, "duration_ms": 0, "wall_ms": 0, "usage": {}}
    fn.calls = calls
    return fn


def test_clean_read_runs_once():
    case, pages = load("C01")
    fn = scripted([truth_record(case, pages)])
    out = run_case("C01", pages, fn)
    assert len(fn.calls) == 1 and out["status"] == "clean"


def test_document_problem_is_not_retried():
    case, pages = load("C04")  # the printed VIN fails its check digit
    fn = scripted([truth_record(case, pages)])
    out = run_case("C04", pages, fn)
    assert len(fn.calls) == 1
    assert out["status"] == "conflict"
    assert out["states"]["autos[0].vin"] == "conflict"


def test_reading_error_retries_and_merge_keeps_what_passed():
    case, pages = load("C01")
    good = truth_record(case, pages)
    first = copy.deepcopy(good)
    first["autos"][0]["vin"]["value"] = "2T3H1RFVXNW184512"  # two characters swapped: not the printed VIN
    second = copy.deepcopy(good)
    second["named_insured"]["name"] = {"value": "Someone Else", "quote": "Someone Else", "page": 1}  # the retry breaks a field
    fn = scripted([first, second])
    out = run_case("C01", pages, fn)
    assert len(fn.calls) == 2
    assert "autos[0].vin" in fn.calls[1]  # the failed field was fed back
    assert out["record"]["autos"][0]["vin"] == good["autos"][0]["vin"]  # taken from the retry
    assert out["record"]["named_insured"]["name"]["value"] == "Priya Raman"  # kept from the first read
    assert out["status"] == "clean"


def test_retry_happens_once_at_most():
    case, pages = load("C01")
    bad = truth_record(case, pages)
    bad["autos"][0]["vin"]["value"] = "2T3H1RFVXNW184512"
    fn = scripted([bad, bad])
    out = run_case("C01", pages, fn)
    assert len(fn.calls) == 2 and out["status"] == "conflict"


def test_rating_table_by_position():
    case, pages = load("C07")
    t = rating_table(pages)
    assert t[1]["principal"] == "1" and t[1]["occasional"] == ""
    assert t[2]["occasional"] == "1" and t[2]["principal"] == ""
    assert t[3]["excluded"] == "1" and t[3]["conv_serious"] == 1
    _, prose = load("C09")
    assert rating_table(prose) == {}


def test_table_check_catches_shifted_column():
    case, pages = load("C02")
    rec = truth_record(case, pages)
    assert table_check(rec, pages) == []
    rec["drivers"][0]["secondary"]["value"], rec["drivers"][0]["occasional"]["value"] = "2", ""
    paths = {f["path"] for f in table_check(rec, pages)}
    assert paths == {"drivers[0].secondary", "drivers[0].occasional"}


def test_every_table_case_matches_its_key_by_position():
    for cid in ("C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08"):
        case, pages = load(cid)
        t = rating_table(pages)
        for d in case["drivers"]:
            row = t[d["driver"]]
            for k in ("principal", "secondary", "occasional", "excluded", "conv_serious", "conv_major", "conv_minor"):
                assert row[k] == d[k], (cid, d["driver"], k)
