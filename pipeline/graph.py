"""The extraction pipeline as a LangGraph StateGraph.

    START -> extract -> check -> (reading errors and attempts left?) -> extract
                               +-> route -> END

extract: the model reads the certificate text into the schema (Claude through the Claude Code CLI).
check:   plain code (checks.py). Grounding failures are reading errors; rule failures are document problems.
route:   each field becomes filled, confirm or conflict; the document gets a status.

Only reading errors loop back, and only once. A document that is wrong on its face (a bad VIN,
totals that don't add up) goes to a broker, because asking the model again can't fix the paper.
"""
from __future__ import annotations

import json
import re
import subprocess
import time
from pathlib import Path
from typing import Any, Callable

from langgraph.graph import END, START, StateGraph
from typing_extensions import TypedDict

from checks import READING_CHECKS, all_checks, field_states
from source import form_key
from rules import COVERAGE_LINES

ROOT = Path(__file__).resolve().parent
PROMPT = (ROOT / "prompt.md").read_text(encoding="utf-8")
PROMPT_VERSION = "p1"
PIPELINE_VERSION = "v3"  # v1 (set A): retry replaced the whole record. v2 (set B): table check, retry merged by row.
# v3: each value checked against its own cell (source.py), retry merged one cell at a time. Set B is replayed through it.
MAX_ATTEMPTS = 2


def _f(kind: str, desc: str = "") -> dict:
    vt = {"text": ["string", "null"], "int": ["integer", "null"], "date": ["string", "null"]}[kind]
    value = {"type": vt}
    if kind == "date":
        value["description"] = "YYYY-MM-DD"
    if desc:
        value["description"] = desc
    return {"type": "object", "additionalProperties": False, "required": ["value", "quote", "page"],
            "properties": {"value": value, "quote": {"type": ["string", "null"]}, "page": {"type": ["integer", "null"]}}}


def _obj(props: dict) -> dict:
    return {"type": "object", "additionalProperties": False, "required": list(props), "properties": props}


ROW = {"quote": {"type": "string"}, "page": {"type": "integer"}}
SCHEMA = _obj({
    "policy": _obj({"insurer": _f("text"), "policy_number": _f("text"), "effective_date": _f("date"),
                    "expiry_date": _f("date"), "date_prepared": _f("date"), "broker": _f("text")}),
    "named_insured": _obj({"name": _f("text"), "address": _f("text")}),
    "autos": {"type": "array", "items": _obj({
        "auto": {"type": "integer"}, "model_year": _f("int"), "make": _f("text"), "model_body": _f("text"),
        "vin": _f("text"), "purchase_price": _f("int"), "annual_km": _f("int"), "commute_km": _f("int"),
        "lienholder": _f("text")})},
    "drivers": {"type": "array", "items": _obj({
        "driver": {"type": "integer"}, "name": _f("text"), "age": _f("int"), "marital_status": _f("text"),
        "years_licensed": _f("int"), "principal": _f("text"), "secondary": _f("text"), "occasional": _f("text"),
        "excluded": _f("text"), "conv_serious": _f("int"), "conv_major": _f("int"), "conv_minor": _f("int")})},
    "coverages": {"type": "array", "items": _obj({
        "auto": {"type": "integer"}, "line": {"type": "string", "enum": list(COVERAGE_LINES)},
        "selected": {"type": "boolean"}, "limit": {"type": ["integer", "null"]},
        "deductible": {"type": ["integer", "null"]}, "premium": {"type": ["integer", "null"]}, **ROW})},
    "endorsements": {"type": "array", "items": _obj({
        "auto": {"type": "integer"}, "form": {"type": "string"}, "title": {"type": "string"},
        "limit": {"type": ["integer", "null"]}, "premium": {"type": ["integer", "null"]}, **ROW})},
    "claims": {"type": "array", "items": _obj({
        "auto": {"type": "integer"}, "date": {"type": "string"}, "coverages": {"type": "string"}, **ROW})},
    "premiums": _obj({"autos": {"type": "array", "items": _obj({"auto": {"type": "integer"}, "total": _f("int")})},
                      "total_policy_premium": _f("int")}),
    "remarks": _f("text"),
})


def page_block(pages: list[dict]) -> str:
    return "\n\n".join(f"=== Page {p['page']} ===\n{p['layout']}" for p in pages)


def user_message(pages: list[dict], feedback: list[dict] | None) -> str:
    msg = "Certificate text (layout preserved):\n\n" + page_block(pages)
    if feedback:
        lines = "\n".join(f"- {f['path']}: {f['message']}" for f in feedback)
        msg += ("\n\nYour previous answer failed these grounding checks. Re-read the page and return the whole record "
                "again, fixing these fields. Each quote must be copied exactly from the page text.\n" + lines)
    return msg


def claude_cli(model: str) -> Callable[[str], dict]:
    """A model function: user message in, {record, cost_usd, duration_ms, usage} out."""
    def call(message: str) -> dict:
        cmd = ["claude", "-p", "--model", model, "--output-format", "json",
               "--json-schema", json.dumps(SCHEMA), "--system-prompt", PROMPT,
               "--tools", "", "--no-session-persistence", "--setting-sources", ""]
        t0 = time.time()
        proc = subprocess.run(cmd, input=message, capture_output=True, text=True, encoding="utf-8", timeout=600)
        wall = int((time.time() - t0) * 1000)
        if proc.returncode != 0:
            raise RuntimeError(f"claude exited {proc.returncode}: {proc.stderr[:500]}")
        out = json.loads(proc.stdout)
        if out.get("is_error") or "structured_output" not in out:
            raise RuntimeError(f"no structured output: {proc.stdout[:500]}")
        usage = out.get("usage", {})
        return {"record": out["structured_output"], "cost_usd": out.get("total_cost_usd"),
                "duration_ms": out.get("duration_ms"), "wall_ms": wall,
                "usage": {k: usage.get(k) for k in ("input_tokens", "output_tokens", "cache_read_input_tokens",
                                                    "cache_creation_input_tokens")}}
    return call


class State(TypedDict, total=False):
    case_id: str
    pages: list[dict]
    attempts: list[dict]
    record: dict
    findings: list[dict]
    states: dict
    status: str


ROW_RE = re.compile(r"^(coverages|endorsements|claims)\[auto=(\d+),(?:line|form|date)=([^\]]+)\](?:\.(\w+))?$")


def _row_id(kind: str, r: dict) -> tuple:
    if kind == "coverages":
        return (r.get("auto"), r.get("line"))
    if kind == "endorsements":
        return (r.get("auto"), form_key(r.get("form")))
    return (r.get("auto"), r.get("date"))


def merge(old: dict, new: dict, findings: list[dict]) -> dict:
    """Keep the first read everywhere a reading check passed it; take the retry one cell at a time.

    A flagged value takes the retry's value for that one cell (a coverage premium, a driver's age),
    never the retry's whole row. A flagged row (in the read twice, not on the certificate, the wrong
    purchase state) is replaced by the retry's row, or dropped if the retry has none. A row the
    certificate prints but the first read missed is added from the retry. Nothing else comes in.
    """
    flags = {f["path"] for f in findings if f["check"] in READING_CHECKS}
    out = json.loads(json.dumps(old))

    for sec in ("policy", "named_insured"):
        for k in list(out.get(sec, {})):
            if f"{sec}.{k}" in flags and k in new.get(sec, {}):
                out[sec][k] = new[sec][k]
    if "remarks" in flags and "remarks" in new:
        out["remarks"] = new["remarks"]
    if "premiums.total_policy_premium" in flags and "total_policy_premium" in new.get("premiums", {}):
        out.setdefault("premiums", {})["total_policy_premium"] = new["premiums"]["total_policy_premium"]

    # Automobiles, drivers and per-automobile premiums: matched by their printed number.
    def by_number(items: list, coll: str, key: str, whole) -> list:
        fresh = {}
        for it in new_items(coll):
            fresh.setdefault(it.get(key), it)
        merged, have = [], set()
        for i, it in enumerate(items):
            num, p = it.get(key), f"{coll}[{i}]"
            if whole(p):
                if num in fresh and num not in have:
                    merged.append(fresh[num])
                    have.add(num)
                continue
            it = dict(it)
            for k in list(it):
                if f"{p}.{k}" in flags and num in fresh and k in fresh[num]:
                    it[k] = fresh[num][k]
            merged.append(it)
            have.add(num)
        for num, it in fresh.items():
            if f"{coll}[{key}={num}]" in flags and num not in have:
                merged.append(it)
        return merged

    def new_items(coll: str) -> list:
        return new.get("premiums", {}).get("autos", []) if coll == "premiums.autos" else new.get(coll, [])

    out["autos"] = by_number(out.get("autos", []), "autos", "auto", lambda p: p in flags)
    out["drivers"] = by_number(out.get("drivers", []), "drivers", "driver", lambda p: p in flags)
    if "premiums" in out:
        out["premiums"]["autos"] = by_number(out["premiums"].get("autos", []), "premiums.autos", "auto",
                                             lambda p: f"{p}.total" in flags)

    # Coverage, form and claim rows: by automobile and line, form or date; one cell at a time.
    for kind in ("coverages", "endorsements", "claims"):
        whole, cells = set(), {}
        for p in flags:
            m = ROW_RE.match(p)
            if m and m.group(1) == kind:
                rid = (int(m.group(2)), form_key(m.group(3)) if kind == "endorsements" else m.group(3))
                if m.group(4):
                    cells.setdefault(rid, set()).add(m.group(4))
                else:
                    whole.add(rid)
        fresh: dict = {}
        for r in new.get(kind, []):
            fresh.setdefault(_row_id(kind, r), []).append(r)
        merged, seen = [], set()
        for r in out.get(kind, []):
            rid = _row_id(kind, r)
            if rid in seen:
                continue
            seen.add(rid)
            if rid in whole:
                merged += fresh.get(rid, [])
                continue
            r = dict(r)
            took = [k for k in cells.get(rid, ()) if rid in fresh and k in fresh[rid][0]]
            for k in took:
                r[k] = fresh[rid][0][k]
            if took:  # the retry's quote was written for the retry's numbers
                r["quote"], r["page"] = fresh[rid][0].get("quote", r.get("quote")), fresh[rid][0].get("page", r.get("page"))
            merged.append(r)
        for rid, rows in fresh.items():
            if rid not in seen and rid in whole:
                merged += rows
        out[kind] = merged
    return out


def build_graph(model_fn: Callable[[str], dict], max_attempts: int = MAX_ATTEMPTS):
    def extract(state: State) -> dict:
        attempts = state.get("attempts", [])
        feedback = [f for f in state.get("findings", []) if f["check"] in READING_CHECKS] if attempts else None
        res = model_fn(user_message(state["pages"], feedback))
        record = res["record"]
        if attempts:  # keep every field that already passed; take the retry only where the first read failed
            record = merge(state["record"], record, state["findings"])
        attempts = attempts + [{"attempt": len(attempts) + 1, "feedback": feedback or [], **res}]
        return {"attempts": attempts, "record": record}

    def check(state: State) -> dict:
        findings = all_checks(state["record"], state["pages"])
        attempts = list(state["attempts"])
        attempts[-1] = {**attempts[-1], "findings": findings}
        return {"findings": findings, "attempts": attempts}

    def after_check(state: State) -> str:
        reading = any(f["check"] in READING_CHECKS for f in state["findings"])
        return "extract" if reading and len(state["attempts"]) < max_attempts else "route"

    def route(state: State) -> dict:
        states = field_states(state["findings"])
        vals = set(states.values())
        status = "conflict" if "conflict" in vals else "confirm" if "confirm" in vals else "clean"
        return {"states": states, "status": status}

    g = StateGraph(State)
    g.add_node("extract", extract)
    g.add_node("check", check)
    g.add_node("route", route)
    g.add_edge(START, "extract")
    g.add_edge("extract", "check")
    g.add_conditional_edges("check", after_check, {"extract": "extract", "route": "route"})
    g.add_edge("route", END)
    return g.compile()


def run_case(case_id: str, pages: list[dict], model_fn: Callable[[str], dict]) -> dict[str, Any]:
    graph = build_graph(model_fn)
    return graph.invoke({"case_id": case_id, "pages": pages})


def normalize(rec: dict) -> dict:
    """Automobiles, drivers and premiums in number order, as saved."""
    rec = dict(rec)
    rec["autos"] = sorted(rec.get("autos", []), key=lambda a: a["auto"])
    rec["drivers"] = sorted(rec.get("drivers", []), key=lambda d: d["driver"])
    p = dict(rec.get("premiums", {}))
    p["autos"] = sorted(p.get("autos", []), key=lambda a: a["auto"])
    rec["premiums"] = p
    return rec


def replay(run: dict, pages: list[dict]) -> dict[str, Any]:
    """Run today's graph on a saved run's recorded model answers, with no model call.

    The recorded answers stand in for the model, in order. If today's checks want a retry the run
    never made, there is no answer to give, so the graph routes what it has, flagged as it is.
    """
    recorded = [a["record"] for a in run["attempts"]]
    calls = iter(recorded)

    def model_fn(_message: str) -> dict:
        return {"record": json.loads(json.dumps(next(calls))), "cost_usd": None, "duration_ms": None, "wall_ms": None, "usage": {}}
    state = build_graph(model_fn, max_attempts=len(recorded)).invoke({"case_id": run["case"], "pages": pages})
    used = len(state["attempts"])
    # Findings are worked out again on the saved order, so their paths match the record shown.
    record = normalize(state["record"])
    findings = all_checks(record, pages)
    vals = set(field_states(findings).values())
    return {"record": record, "findings": findings,
            "status": "conflict" if "conflict" in vals else "confirm" if vals else "clean",
            "attempts_used": used,
            # True when today's checks would retry but the recorded run has no second answer to give.
            "wants_retry": used < MAX_ATTEMPTS and any(f["check"] in READING_CHECKS for f in state["findings"])}
