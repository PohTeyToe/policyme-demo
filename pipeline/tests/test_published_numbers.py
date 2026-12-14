"""The drift guard. Every published number is worked out again here from the raw run files.

score_all re-scores data/runs and data/runs-a from the saved model answers, with today's checks
and no model call. The result must equal the saved results files, and those must equal what the
site and the README read (public/data/index.json). src/readme.test.ts then holds the README and
the Results page to index.json, so a number can't change in one place only.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from score import SETS, score_all  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent


def load(p):
    return json.loads((ROOT / p).read_text(encoding="utf-8"))


def test_saved_results_recompute_from_the_raw_runs():
    for runs_dir, out_name, recheck, replay_runs in SETS.values():
        assert score_all(runs_dir, recheck, replay_runs) == load(f"data/{out_name}"), out_name


def test_site_index_matches_the_saved_results():
    index = load("public/data/index.json")
    for key, (_, out_name, _, _) in SETS.items():
        assert index["sets"][key]["summary"] == load(f"data/{out_name}")["summary"]["claude-sonnet-5-5"], key


def test_certificate_count_is_the_cases_on_disk():
    on_disk = sorted(p.stem for p in (ROOT / "data" / "cases").glob("C*.json"))
    assert [c["id"] for c in load("public/data/index.json")["cases"]] == on_disk
    assert sorted(load("data/answer_key.json")) == on_disk


def test_all_exported_reads_boxes_scores_and_counts_match_replay(monkeypatch):
    """Recreate the export in memory, including the exact rows shown on the landing page."""
    import export_site

    written = set()

    def compare(path, value, indent=None):
        name = path.relative_to(ROOT).as_posix()
        written.add(name)
        assert json.loads(json.dumps(value)) == load(name), name

    monkeypatch.setattr(export_site, "dump", compare)
    export_site.main()
    assert "public/data/index.json" in written
    assert "data/check_vectors.json" in written
    assert {f"public/data/{key}.json" for key in load("data/answer_key.json")} <= written


def test_every_run_log_uses_the_original_key():
    import hashlib

    key = json.dumps(load("data/answer_key.json"), sort_keys=True).encode()
    assert {entry["answer_key_sha256"] for entry in load("data/run_log.json")} == {hashlib.sha256(key).hexdigest()}
