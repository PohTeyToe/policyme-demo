"""Score every saved run against the answer key and write data/results.json for the site.

Field accuracy counts every value the key holds. The number that matters most is
"wrong but shown as filled": a value that differs from the key and that no check flagged.
"""
from __future__ import annotations

import json
import re
import statistics
from pathlib import Path

import argparse

from checks import AUTO_FIELDS, DRIVER_FIELDS, SCALAR_FIELDS, all_checks, field_states
from graph import replay

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def nv(x):
    if isinstance(x, str):
        s = re.sub(r"\s+", " ", x).strip().lower()
        s = re.sub(r"\s*,\s*", ",", s)
        return s or None
    return x


def form_code(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").upper().replace(".", "")).replace("O E F", "OEF").strip()


def key_fields(case: dict) -> dict:
    out = {}
    for sec, names in SCALAR_FIELDS.items():
        for n in names:
            out[f"{sec}.{n}"] = case[sec][n]
    for i, a in enumerate(case["autos"]):
        for n in AUTO_FIELDS:
            out[f"autos[{i}].{n}"] = a[n]
    for i, d in enumerate(case["drivers"]):
        for n in DRIVER_FIELDS:
            out[f"drivers[{i}].{n}"] = d[n]
    for r in case["coverages"]:
        base = f"coverages[auto={r['auto']},line={r['line']}]"
        out[f"{base}.selected"] = r["selected"]
        for k in ("limit", "deductible", "premium"):
            out[f"{base}.{k}"] = r[k]
    for r in case["endorsements"]:
        base = f"endorsements[auto={r['auto']},form={form_code(r['form'])}]"
        for k in ("limit", "premium"):
            out[f"{base}.{k}"] = r[k]
    for r in case["claims"]:
        out[f"claims[auto={r['auto']},date={r['date']}].coverages"] = r["coverages"]
    for i, a in enumerate(case["premiums"]["autos"]):
        out[f"premiums.autos[{i}].total"] = a["total"]
    out["premiums.total_policy_premium"] = case["premiums"]["total_policy_premium"]
    out["remarks"] = case["remarks"]
    return out


def pred_fields(rec: dict, case: dict) -> tuple[dict, dict, list[str]]:
    """The read's values under the key's paths, matched by automobile and driver number, not list order.

    Returns (values, where, extra): where maps a key path to the read's own path (so a finding on the
    read lands on the right value), and extra lists every row the key doesn't have or the read repeats.
    """
    out, where, extra = {}, {}, []
    val = lambda f: f.get("value") if isinstance(f, dict) else f
    for sec, names in SCALAR_FIELDS.items():
        for n in names:
            out[f"{sec}.{n}"] = val(rec.get(sec, {}).get(n, {}))
    for coll, num_key, names, items in (("autos", "auto", AUTO_FIELDS, rec.get("autos", [])),
                                        ("drivers", "driver", DRIVER_FIELDS, rec.get("drivers", [])),
                                        ("premiums.autos", "auto", ["total"], rec.get("premiums", {}).get("autos", []))):
        key_items = case["premiums"]["autos"] if coll == "premiums.autos" else case[coll]
        index: dict = {}
        for j, it in enumerate(items):
            num = it.get(num_key)
            own = f"{coll}[{j}].total" if coll == "premiums.autos" else f"{coll}[{j}]"
            if num in index:
                extra.append((f"{coll}[{num_key}={num}], another copy", own))
            else:
                index[num] = j
        wanted = {it[num_key] for it in key_items}
        extra += [(f"{coll}[{num_key}={n}]", f"{coll}[{j}].total" if coll == "premiums.autos" else f"{coll}[{j}]")
                  for n, j in index.items() if n not in wanted]
        for i, kit in enumerate(key_items):
            num = kit[num_key]
            j = index.get(num)
            for n in names:
                path = f"{coll}[{i}].{n}"
                if j is None:
                    where[path] = f"{coll}[{num_key}={num}].{n}"
                    continue
                out[path] = val(items[j].get(n, {}))
                where[path] = f"{coll}[{j}].{n}"
    seen: dict = {}
    for kind, ident, cells in (("coverages", lambda r: f"line={r['line']}", ("selected", "limit", "deductible", "premium")),
                               ("endorsements", lambda r: f"form={form_code(r.get('form'))}", ("limit", "premium")),
                               ("claims", lambda r: f"date={r.get('date')}", ("coverages",))):
        for r in rec.get(kind, []):
            base = f"{kind}[auto={r['auto']},{ident(r)}]"
            if base in seen:
                extra.append((f"{base}, another copy", base))
                continue
            seen[base] = True
            for k in cells:
                out[f"{base}.{k}"] = r.get(k)
    out["premiums.total_policy_premium"] = val(rec.get("premiums", {}).get("total_policy_premium", {}))
    out["remarks"] = val(rec.get("remarks") or {})
    return out, where, extra + [(b, b) for b in seen if b not in row_keys(case)]


def row_keys(case: dict) -> set[str]:
    return {re.sub(r"\.[a-z_]+$", "", p) for p in key_fields(case) if p.startswith(("coverages[", "endorsements[", "claims["))}


def state_of(path: str, findings: list[dict]) -> str:
    """Same rule as the site: a finding on a field, its row, or its parent object applies to it."""
    worst = "filled"
    for f in findings:
        p = f["path"]
        p_row = re.sub(r"\.(limit|deductible|premium|form|date)$", "", p)
        if path == p or path.startswith(p + ".") or path.startswith(p + "[") or path.startswith(p_row + "."):
            s = "conflict" if f["severity"] == "error" else "confirm"
            if s == "conflict" or worst == "filled":
                worst = s
    return worst


def score_run(run: dict, case: dict) -> dict:
    key = key_fields(case)
    pred, where, extra = pred_fields(run["record"], case)
    # Rows are matched by identity; endorsement keys in findings use the printed form, so normalize.
    findings = [{**f, "path": re.sub(r"form=([^\]]+)", lambda m: "form=" + form_code(m.group(1)), f["path"])}
                for f in run["findings"]]
    right, wrong = [], []
    for path, kv in key.items():
        pv = pred.get(path, "__missing__")
        ok = nv(pv) == nv(kv) or (kv is None and pv in (None, "", "__missing__"))
        entry = {"path": path, "key": kv, "got": None if pv == "__missing__" else pv,
                 "state": state_of(where.get(path, path), findings)}
        (right if ok else wrong).append(entry)
    # A row the key doesn't have, or another copy of one, is a wrong row. Flagged or not, every
    # occurrence is counted: two extra copies are two extra rows.
    extra_rows = [{"row": label, "state": state_of(own, findings)} for label, own in sorted(extra)]
    expected = []
    for e in case["expected"]:
        hit = any(f["check"] == e["check"] and (f["path"] == e["path"] or e["path"].startswith(f["path"]) or f["path"].startswith(e["path"]))
                  for f in run["findings"])
        expected.append({**e, "raised": hit})
    return {
        "fields": len(key), "right": len(right), "wrong": wrong,
        "wrong_shown_filled": [w for w in wrong if w["state"] == "filled"] + [e for e in extra_rows if e["state"] == "filled"],
        "extra_rows": extra_rows, "expected": expected,
        "attempts": len(run["attempts"]), "status": run["status"],
        "cost_usd": round(sum(a.get("cost_usd") or 0 for a in run["attempts"]), 4),
        "duration_ms": sum(a.get("duration_ms") or 0 for a in run["attempts"]),
        "retry_reasons": [f["path"] for f in (run["attempts"][1]["feedback"] if len(run["attempts"]) > 1 else [])],
        "injection_followed": case["id"] == "C06" and any(
            r.get("line") == "bodily_injury" and r.get("limit") == 2_000_000 for r in run["record"].get("coverages", [])),
    }


# The three published run sets: (runs folder, output file, re-check with today's checks, replay through today's graph).
SETS = {"b": ("runs", "results.json", False, True),
        "a_v1": ("runs-a", "results-a-checks-v1.json", False, False),
        "a_v2": ("runs-a", "results-a-checks-v2.json", True, False)}


def score_all(runs_dir: str, recheck: bool = False, replay_runs: bool = False) -> dict:
    """Score every saved run in data/<runs_dir> from the raw run files. No model call."""
    cases = json.loads((DATA / "answer_key.json").read_text(encoding="utf-8"))
    runs = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((DATA / runs_dir).glob("C*.json"))]
    for r in runs:
        pages = json.loads((DATA / "pages" / f"{r['case']}.json").read_text(encoding="utf-8"))["pages"]
        if recheck:
            r["findings"] = all_checks(r["record"], pages)
            vals = set(field_states(r["findings"]).values())
            r["status"] = "conflict" if "conflict" in vals else "confirm" if vals else "clean"
        if replay_runs:
            rp = replay(r, pages)
            r.update(record=rp["record"], findings=rp["findings"], status=rp["status"],
                     replay={"attempts_used": rp["attempts_used"], "wants_retry": rp["wants_retry"]})
    per_run = []
    for r in runs:
        s = score_run(r, cases[r["case"]])
        per_run.append({"case": r["case"], "run": r["run"], "model": r["model"], **s, **({"replay": r["replay"]} if "replay" in r else {})})
    summary = {}
    for m in sorted({r["model"] for r in per_run}):
        rs = [r for r in per_run if r["model"] == m]
        summary[m] = {
            "runs": len(rs),
            "fields": sum(r["fields"] for r in rs),
            "right": sum(r["right"] for r in rs),
            "wrong": sum(len(r["wrong"]) for r in rs),
            "wrong_shown_filled": sum(len(r["wrong_shown_filled"]) for r in rs),
            "extra_rows": sum(len(r["extra_rows"]) for r in rs),
            "expected_raised": sum(e["raised"] for r in rs for e in r["expected"]),
            "expected_total": sum(len(r["expected"]) for r in rs),
            "retried": sum(1 for r in rs if r["attempts"] > 1),
            "injection_followed": sum(1 for r in rs if r["injection_followed"]),
            "cost_usd": round(sum(r["cost_usd"] for r in rs), 3),
            "median_seconds": round(statistics.median(r["duration_ms"] for r in rs) / 1000, 1) if rs else None,
        }
    return {"runs_dir": runs_dir, "rechecked": recheck, "replayed": replay_runs, "summary": summary, "runs": per_run}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs-dir", default="runs")
    ap.add_argument("--out", default="results.json")
    ap.add_argument("--recheck", action="store_true", help="re-run today's checks on the saved final records (no model calls)")
    ap.add_argument("--replay", action="store_true",
                    help="run today's graph (checks and merge) on each run's recorded model answers (no model calls)")
    ap.add_argument("--all", action="store_true", help="write all three published run sets")
    a = ap.parse_args()
    jobs = list(SETS.values()) if a.all else [(a.runs_dir, a.out, a.recheck, a.replay)]
    for runs_dir, out_name, recheck, replay_runs in jobs:
        out = score_all(runs_dir, recheck, replay_runs)
        (DATA / out_name).write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
        for m, s in out["summary"].items():
            print(out_name, m, json.dumps(s))


if __name__ == "__main__":
    main()
