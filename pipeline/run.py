"""Run the graph on every certificate and save each run, kept whole.

    python pipeline/run.py --runs 3 --model claude-sonnet-5-5 [--only C01 C04] [--jobs 4]

Writes data/runs/{case}-{model}-r{n}.json and appends to data/run_log.json.
The answer key's hash is recorded before the first model call.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path

from boxes import locate
from checks import iter_fields, row_path
from graph import PIPELINE_VERSION, PROMPT, PROMPT_VERSION, claude_cli, normalize, run_case

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def sha(path: Path) -> str:
    """Hash of the canonical JSON, so line endings and indentation don't change it."""
    blob = json.dumps(json.loads(path.read_text(encoding="utf-8")), sort_keys=True).encode()
    return hashlib.sha256(blob).hexdigest()


def where(rec: dict, pages: list[dict]) -> dict:
    """path -> {page, boxes} for every quoted field and row."""
    by_page = {p["page"]: p for p in pages}
    out = {}

    def put(path, quote, page):
        if quote and page in by_page:
            boxes = locate(quote, by_page[page])
            if not boxes:  # quote may sit on another page than the one cited
                for p in pages:
                    boxes = locate(quote, p)
                    if boxes:
                        page = p["page"]
                        break
            out[path] = {"page": page, "boxes": boxes, "quote": quote}

    for path, f, _ in iter_fields(rec):
        put(path, f.get("quote"), f.get("page"))
    for kind in ("coverages", "endorsements", "claims"):
        for r in rec.get(kind, []):
            put(row_path(kind, r), r.get("quote"), r.get("page"))
    return out


def one(case_id: str, n: int, model: str) -> dict:
    pages = json.loads((DATA / "pages" / f"{case_id}.json").read_text(encoding="utf-8"))["pages"]
    started = datetime.now(timezone.utc).isoformat(timespec="seconds")
    state = run_case(case_id, pages, claude_cli(model))
    final = normalize(state["record"])
    out = {
        "case": case_id, "run": n, "model": model, "prompt": PROMPT_VERSION, "pipeline": PIPELINE_VERSION, "started": started,
        "attempts": [{k: a.get(k) for k in ("attempt", "feedback", "record", "findings", "cost_usd", "duration_ms", "wall_ms", "usage")}
                     for a in state["attempts"]],
        "record": final, "findings": state["findings"], "states": state["states"], "status": state["status"],
        "where": where(final, pages),
    }
    (DATA / "runs" / f"{case_id}-{model}-r{n}.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--model", default="claude-sonnet-5-5")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--jobs", type=int, default=4)
    a = ap.parse_args()
    (DATA / "runs").mkdir(parents=True, exist_ok=True)
    ids = a.only or [p.stem for p in sorted((DATA / "pages").glob("C*.json"))]
    log_path = DATA / "run_log.json"
    log = json.loads(log_path.read_text(encoding="utf-8")) if log_path.exists() else []
    cli = subprocess.run(["claude", "--version"], capture_output=True, text=True).stdout.strip()
    entry = {"started": datetime.now(timezone.utc).isoformat(timespec="seconds"), "model": a.model, "runs": a.runs,
             "cases": ids, "prompt": PROMPT_VERSION, "pipeline": PIPELINE_VERSION, "prompt_sha256": hashlib.sha256(PROMPT.encode()).hexdigest(),
             "answer_key_sha256": sha(DATA / "answer_key.json"), "claude_cli": cli, "results": []}
    log.append(entry)
    log_path.write_text(json.dumps(log, indent=1) + "\n", encoding="utf-8")
    jobs = [(c, n) for c in ids for n in range(1, a.runs + 1)]
    with ThreadPoolExecutor(max_workers=a.jobs) as ex:
        futs = {ex.submit(one, c, n, a.model): (c, n) for c, n in jobs}
        for fut in as_completed(futs):
            c, n = futs[fut]
            try:
                r = fut.result()
                line = {"case": c, "run": n, "status": r["status"], "attempts": len(r["attempts"])}
            except Exception as e:  # keep going; the failure is logged, not hidden
                line = {"case": c, "run": n, "error": str(e)[:300]}
            entry["results"].append(line)
            print(line, flush=True)
    entry["finished"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    log_path.write_text(json.dumps(log, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
