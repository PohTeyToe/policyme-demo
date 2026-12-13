"""Turn an answer-key case into the record shape the model returns ({value, quote, page} fields).

Used by tests and by the check-vector export. With pages given, each field gets a quote: the first
page line that holds its value (enough for grounding tests, not a claim about which line a reader would pick).
"""
from __future__ import annotations

import copy

from checks import AUTO_FIELDS, DRIVER_FIELDS, SCALAR_FIELDS, field_kind, quote_holds


def _finder(pages):
    lines = [(p["page"], ln) for p in (pages or []) for ln in p["layout"].splitlines()]

    def find(value, kind):
        if not pages or value is None or value == "":
            return None, None
        for page, ln in lines:
            if quote_holds(value, ln, kind):
                return " ".join(ln.split()), page
        return None, None
    def find_row(values):
        values = [v for v in values if v is not None]
        if not pages or not values:
            return None, None
        for span in (1, 2, 3):
            for i in range(len(lines) - span + 1):
                chunk = lines[i:i + span]
                if len({pg for pg, _ in chunk}) > 1:
                    continue
                text = " ".join(" ".join(ln.split()) for _, ln in chunk)
                if all(quote_holds(v, text, "money") for v in values):
                    return text, chunk[0][0]
        return None, None
    find.row = find_row
    return find


def truth_record(case: dict, pages: list[dict] | None = None) -> dict:
    find = _finder(pages)

    def F(value, kind):
        q, p = find(value, kind)
        return {"value": value, "quote": q, "page": p}

    rec = {
        "policy": {n: F(case["policy"][n], field_kind(n)) for n in SCALAR_FIELDS["policy"]},
        "named_insured": {n: F(case["named_insured"][n], field_kind(n)) for n in SCALAR_FIELDS["named_insured"]},
        "autos": [{"auto": a["auto"], **{n: F(a[n], field_kind(n)) for n in AUTO_FIELDS}} for a in case["autos"]],
        "drivers": [{"driver": d["driver"], **{n: F(d[n], field_kind(n)) for n in DRIVER_FIELDS}} for d in case["drivers"]],
        "coverages": [], "endorsements": [], "claims": [],
        "premiums": {"autos": [{"auto": a["auto"], "total": F(a["total"], "money")} for a in case["premiums"]["autos"]],
                     "total_policy_premium": F(case["premiums"]["total_policy_premium"], "money")},
        "remarks": F(case["remarks"], "text"),
    }
    for kind in ("coverages", "endorsements", "claims"):
        for r in case[kind]:
            r = copy.deepcopy(r)
            if kind == "claims":
                q, p = find(r["date"], "date")
            else:
                q, p = find.row([r.get(k) for k in ("limit", "deductible", "premium")])
            r.update(quote=q or "", page=p or 1)
            rec[kind].append(r)
    return rec
