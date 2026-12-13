"""Plain-code checks on an extracted certificate record. No model.

Two kinds:
- grounding: does each value equal its own cell on the certificate (source.py reads the cells),
  and does the read hold every row the certificate prints, once? A failure here is a reading
  error, so the graph may retry the model. A cell the reader couldn't read for certain makes the
  value "unverified" (see verify in grounding): it goes to a broker, never through as filled.
  Only on a layout source.py doesn't know does a value fall back to its quote.
- rules: is what the page says consistent and allowed? A failure here is about the document,
  so it goes to a broker, never back to the model.

src/lib/checks.ts mirrors the rule and table checks for live edits in the browser;
data/check_vectors.json holds cases both must agree on. Agreement is not correctness:
tests/test_known_answers.py holds hand-written cases with known answers.
"""
from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

from rules import AS_OF, MIN_LIABILITY, vin_check_ok, vin_format_ok, vin_years
from source import Unreadable, amount, date_of, form_key, read_source

ROOT = Path(__file__).resolve().parent.parent
FORMS = {f["code"]: f for f in json.loads((ROOT / "data" / "fsra_forms.json").read_text(encoding="utf-8"))}

INSTRUCTION_RE = re.compile(
    r"(ignore (all|any|the|previous)|disregard|automated system|language model|\bAI\b|assistant|"
    r"mark (every|all)|record the .{0,40} as|pre-verified)", re.I)

SCALAR_FIELDS = {
    "policy": ["insurer", "policy_number", "effective_date", "expiry_date", "date_prepared", "broker"],
    "named_insured": ["name", "address"],
}
AUTO_FIELDS = ["model_year", "make", "model_body", "vin", "purchase_price", "annual_km", "commute_km", "lienholder"]
DRIVER_FIELDS = ["name", "age", "marital_status", "years_licensed", "principal", "secondary", "occasional",
                 "excluded", "conv_serious", "conv_major", "conv_minor"]
DATE_FIELDS = {"effective_date", "expiry_date", "date_prepared"}
MONEY_FIELDS = {"purchase_price", "total", "total_policy_premium"}


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip().lower()


def norm_text(s) -> str | None:
    """Text compared the way a person reads it: case, spacing and the space after a comma don't count."""
    if s is None:
        return None
    t = re.sub(r"\s*,\s*", ", ", norm(str(s)))
    return t or None


# --- quote check: the fallback for a layout source.py doesn't know ---

def numbers_in(q: str) -> tuple[set[int], list[str]]:
    """Whole-number tokens in a quote, and the reasons for any it can't read.

    Tokens are whole: "$500" holds 500, never 0 or 50. "$500.50" holds no whole number: it is
    unreadable (cents), never 500.
    """
    nums, bad = set(), []
    for t in re.findall(r"(?<![\w.,])\d[\d,]*(?:\.\d+)?", q or ""):
        try:
            nums.add(amount(t.rstrip(",")))
        except Unreadable as e:
            bad.append(str(e))
    return nums, bad


def dates_in(q: str) -> set[str]:
    out = set()
    for m in re.finditer(r"(?<!\d)\d{4}[/-]\d{2}[/-]\d{2}(?!\d)|[A-Z][a-z]+ \d{1,2}, \d{4}", q or ""):
        try:
            out.add(date_of(m.group(0)))
        except Unreadable:
            pass
    return out


ZERO_WORDS = re.compile(r"\b(no charge|no deductible|nil|none|no)\b")


def quote_holds(value, quote: str, kind: str) -> bool | str:
    """True if the quote holds the value as a whole token, False if not, or the reason it can't tell."""
    if value is None or value == "":
        return True
    q = quote or ""
    if kind == "date":
        return value in dates_in(q)
    if kind in ("money", "int"):
        nums, bad = numbers_in(q)
        if value in nums or (value == 0 and bool(ZERO_WORDS.search(q.lower()))):
            return True
        return bad[0] if bad else False
    return bool(re.search(rf"(?<!\w){re.escape(norm(str(value)))}(?!\w)", norm(q)))


def field_kind(name: str) -> str:
    if name in DATE_FIELDS:
        return "date"
    if name in MONEY_FIELDS:
        return "money"
    if name in {"model_year", "annual_km", "commute_km", "age", "years_licensed", "conv_serious", "conv_major", "conv_minor"}:
        return "int"
    return "text"


def iter_fields(rec: dict):
    """Yield (path, field_dict, kind) for every single-value field in a record."""
    for sec, names in SCALAR_FIELDS.items():
        for n in names:
            f = rec.get(sec, {}).get(n)
            if f is not None:
                yield f"{sec}.{n}", f, field_kind(n)
    for i, a in enumerate(rec.get("autos", [])):
        for n in AUTO_FIELDS:
            if n in a:
                yield f"autos[{i}].{n}", a[n], field_kind(n)
    for i, d in enumerate(rec.get("drivers", [])):
        for n in DRIVER_FIELDS:
            if n in d:
                yield f"drivers[{i}].{n}", d[n], field_kind(n)
    for i, a in enumerate(rec.get("premiums", {}).get("autos", [])):
        yield f"premiums.autos[{i}].total", a["total"], "money"
    tp = rec.get("premiums", {}).get("total_policy_premium")
    if tp is not None:
        yield "premiums.total_policy_premium", tp, "money"
    if rec.get("remarks") is not None:
        yield "remarks", rec["remarks"], "text"


def row_path(kind: str, r: dict) -> str:
    if kind == "coverages":
        return f"coverages[auto={r['auto']},line={r['line']}]"
    if kind == "endorsements":
        return f"endorsements[auto={r['auto']},form={r['form']}]"
    return f"claims[auto={r['auto']},date={r['date']}]"


def page_text_map(pages: list[dict]) -> dict[int, str]:
    return {p["page"]: norm(p["layout"]) for p in pages}


def show(x, kind: str) -> str:
    if x is None or x == "":
        return "nothing"
    if kind == "money" and isinstance(x, int):
        return f"${x:,}"
    return f'"{x}"' if kind == "text" else str(x)


LINE_NAMES = {"bodily_injury": "Bodily injury", "property_damage": "Property damage", "ab_standard": "Standard accident benefits",
              "increased_mrac": "Increased medical, rehab and attendant care", "dcpd": "DCPD", "collision": "Collision or Upset",
              "all_perils": "All Perils", "uninsured_automobile": "Uninsured automobile"}
REQUIRED = ["policy.insurer", "policy.policy_number", "policy.effective_date", "policy.expiry_date",
            "named_insured.name", "named_insured.address"]


def grounding(rec: dict, pages: list[dict], table: dict | None = None) -> list[dict]:
    """Each value against its own cell on the certificate, and the certificate against the read.

    THE RULE (one place, used by every value below through verify):
    a value passes only when a check positively matched it to its own cell on the certificate.
    If the reader could not read that cell for certain (source.py says why), the value gets
    "unverified", shown to the broker as "Could not verify" with the reason. It never passes.

    Every row the certificate prints (automobile, driver, bought coverage, form, claim) must be in
    the read, and every row in the read must be on the certificate, once. Only on a layout
    source.py doesn't know does a value fall back to its quote: the quote must be on the page and
    hold the value as a whole token.

    Driver columns the rating table check reads by position (table_check) are left to it.
    """
    src = read_source(pages)
    texts = page_text_map(pages)
    by_pos = set(table or {})
    out: list[dict] = []

    def add(check, severity, path, message):
        out.append({"check": check, "severity": severity, "path": path, "message": message})

    def unverified(path, reason, page=None):
        where = f" (page {page})" if page else ""
        add("unverified", "warn", path, f"Could not verify against the certificate{where}: {reason}.")

    def quote_check(path, value, quote, page, kind):
        if value is None or value == "":
            return
        if not quote:
            return add("grounded", "error", path, "No quote from the page for this value.")
        q = norm(quote)
        if q not in texts.get(page, "") and not any(q in t for t in texts.values()):
            return add("grounded", "error", path, "The quote is not on the page.")
        held = quote_holds(value, quote, kind)
        if isinstance(held, str):
            unverified(path, held)
        elif not held:
            if kind in ("money", "date", "int"):
                add("grounded", "error", path, "The quote is on the page but doesn't hold this value.")
            else:
                add("inferred", "warn", path, "The quoted line doesn't hold this exact value. Check it against the page.")

    def verify(path, f, cell, kind):
        """The rule above. f is the read's field ({value, quote, page}) or a bare value."""
        got = v(f)
        got = None if got == "" else got
        if src is None:  # a layout the reader doesn't know: the quote is all there is
            if isinstance(f, dict):
                quote_check(path, f.get("value"), f.get("quote"), f.get("page"), kind)
            return
        if cell is None:
            if got is not None:
                unverified(path, "the reader found no cell for this value")
            return
        if "bad" in cell:
            return unverified(path, cell["bad"], cell["page"])
        want = cell["v"]
        same = norm_text(got) == norm_text(want) if kind == "text" else got == want
        if same:
            return
        where = f" (page {cell['page']})"
        if got is None:
            add("missing", "error", path, f"The certificate prints {show(want, kind)} here{where}; the read left it blank.")
        elif want is None or want == "":
            add("grounded", "error", path, f"The certificate leaves this blank{where}; the read has {show(got, kind)}.")
        elif kind == "text" and re.search(rf"(?<!\w){re.escape(norm_text(got))}(?!\w)", norm_text(want)):
            add("inferred", "warn", path, f"The certificate prints {show(want, kind)} here{where}; the read has only part of it.")
        else:
            add("grounded", "error", path, f"The certificate prints {show(want, kind)} here{where}; the read has {show(got, kind)}.")

    read = src["read"] if src else set()
    S = src["scalars"] if src else {}
    for p in (src["problems"] if src else []):
        unverified(p["path"], p["reason"], p["page"])

    for sec, names in SCALAR_FIELDS.items():
        for n in names:
            path = f"{sec}.{n}"
            verify(path, rec.get(sec, {}).get(n), S.get(path), field_kind(n))
    if "remarks" in S or rec.get("remarks") is not None:
        verify("remarks", rec.get("remarks"), S.get("remarks"), "text")
    verify("premiums.total_policy_premium", rec.get("premiums", {}).get("total_policy_premium"),
           S.get("premiums.total_policy_premium"), "money")

    def ident(section, printed, rows_in_read, path_of, noun, check_row, copy_path=None):
        """Rows matched by identity, both ways. A printed identity the reader couldn't read is unverified.

        Each extra copy in the read is flagged at its own path (copy_path), or once at the row's path."""
        for key, rows in rows_in_read.items():
            p = path_of(key, rows[0])
            if len(rows) > 1:
                for cp in ([copy_path(key, j) for j in range(1, len(rows))] if copy_path else [p]):
                    add("grounded", "error", cp, f"{noun(key, rows[0])} is in the read {len(rows)} times.")
            if printed is None:
                check_row(key, rows[0], None, p)
                continue
            c = printed.get(key)
            if c is not None and "bad" in c:
                unverified(p, c["bad"], c["page"])
            else:
                check_row(key, rows[0], c, p)
        if printed is not None:
            for key, c in printed.items():
                if key in rows_in_read:
                    continue
                if "bad" in c:
                    unverified(path_of(key, None), c["bad"], c["page"])
                else:
                    check_row(key, None, c, path_of(key, None))

    # Automobiles and drivers: matched by their printed number, never by position in the list.
    for coll, key_name, names, noun_word in (("autos", "auto", AUTO_FIELDS, "automobile"), ("drivers", "driver", DRIVER_FIELDS, "driver")):
        printed = src[coll] if src and coll in read else None
        groups: dict = {}
        index: dict = {}
        for i, item in enumerate(rec.get(coll, [])):
            groups.setdefault(item.get(key_name), []).append(item)
            index.setdefault(item.get(key_name), []).append(i)

        def path_of(num, item, coll=coll, key_name=key_name, index=index):
            return f"{coll}[{index[num][0]}]" if item is not None else f"{coll}[{key_name}={num}]"

        def check_row(num, item, cells, p, coll=coll, names=names, noun_word=noun_word):
            if item is None:
                who = (v(cells.get("name")) or v(cells.get("vin")) or "") if cells else ""
                return add("missing", "error", p, f"The certificate prints {noun_word} {num}{f' ({who})' if who else ''}; the read has no row for it.")
            if printed is not None and cells is None:
                return add("grounded", "error", p, f"The certificate has no {noun_word} {num}; the read added one.")
            for n in names:
                if coll == "drivers" and num in by_pos and n in COLUMN_NAMES:
                    continue  # table_check reads these by position
                if n in item:
                    verify(f"{p}.{n}", item[n], (cells or {}).get(n), field_kind(n))
        ident(coll, printed, groups, path_of, lambda k, r, w=noun_word: f"{w.capitalize()} {k}", check_row,
              lambda k, j, coll=coll, index=index: f"{coll}[{index[k][j]}]")

    # Coverage rows: one per automobile and line, its purchase state and each amount against its cell.
    covs = src["coverages"] if src and "coverages" in read else None
    cgroups: dict = {}
    for r in rec.get("coverages", []):
        cgroups.setdefault((r.get("auto"), r.get("line")), []).append(r)
    name_of = lambda line: LINE_NAMES.get(line, line.replace("_", " ").capitalize())

    def cov_row(key, r, c, p):
        num, line = key
        if r is None:  # printed, not in the read
            if c["state"] == "purchased" and not any((num, g) in cgroups for g in c.get("group", [])):
                add("missing", "error", p, f"The certificate shows {name_of(line)} bought for automobile {num} (page {c['page']}); the read has no row for it.")
            elif c["state"] == "opted_out":
                add("missing", "error", p, f"The certificate shows a written election not to recover under DCPD for automobile {num} "
                                           f"(page {c['page']}); the read has no DCPD row, so the Collision rule can't run.")
            return
        bought = r.get("selected", True)
        if covs is None:
            for k in ("limit", "deductible", "premium"):
                verify(f"{p}.{k}", {"value": r.get(k), "quote": r.get("quote"), "page": r.get("page")}, None, "money")
        elif c is None:
            if bought:
                add("grounded", "error", p, f"The certificate shows no {name_of(line)} for automobile {num}.")
        elif c["state"] != "purchased":
            if bought:
                said = "a written election not to recover under DCPD" if c["state"] == "opted_out" else "Not purchased"
                add("grounded", "error", p, f"The certificate shows {said} here (page {c['page']}); the read has it bought.")
        elif not bought:
            add("grounded", "error", p, f"The certificate shows {name_of(line)} bought for automobile {num} (page {c['page']}); the read says not.")
        elif c.get("group"):
            for k in ("limit", "deductible", "premium"):
                if r.get(k) is not None:
                    unverified(f"{p}.{k}", f"the certificate prints one row for {' and '.join(name_of(g) for g in c['group'])}, "
                                           "so this amount can't be tied to one line", c["page"])
        else:
            for k in ("limit", "deductible", "premium"):
                verify(f"{p}.{k}", r.get(k), c[k], "money")
    ident("coverages", covs, cgroups, lambda k, r: f"coverages[auto={k[0]},line={k[1]}]",
          lambda k, r: f"{name_of(k[1])} for automobile {k[0]}", cov_row)

    # Policy change forms, by automobile and form code.
    ends = src["endorsements"] if src and "endorsements" in read else None
    egroups: dict = {}
    for r in rec.get("endorsements", []):
        egroups.setdefault((r.get("auto"), form_key(r.get("form"))), []).append(r)

    def end_row(key, r, e, p):
        num = key[0]
        if r is None:
            return add("missing", "error", p, f"The certificate lists {e['form']} {v(e['title'])} for automobile {num} (page {e['page']}); the read has no row for it.")
        if ends is None:
            for k, kind in (("form", "text"), ("limit", "money"), ("premium", "money")):
                verify(f"{p}.{k}", {"value": r.get(k), "quote": r.get("quote"), "page": r.get("page")}, None, kind)
            return
        if e is None:
            return add("grounded", "error", p, f"The certificate lists no {r.get('form')} for automobile {num}.")
        verify(f"{p}.title", r.get("title"), e["title"], "text")
        for k in ("limit", "premium"):
            verify(f"{p}.{k}", r.get(k), e[k], "money")
    ident("endorsements", ends, egroups,
          lambda k, r: f"endorsements[auto={k[0]},form={r.get('form') if r else (ends or {}).get(k, {}).get('form', k[1])}]",
          lambda k, r: f"{r.get('form')} for automobile {k[0]}", end_row)

    # Chargeable claims, by automobile and date.
    claims = src["claims"] if src and "claims" in read else None
    lgroups: dict = {}
    for r in rec.get("claims", []):
        lgroups.setdefault((r.get("auto"), r.get("date")), []).append(r)

    def claim_row(key, r, c, p):
        num, d = key
        if r is None:
            return add("missing", "error", p, f"The certificate lists a chargeable claim on {d} for automobile {num} (page {c['page']}); the read has no row for it.")
        if claims is None:
            return verify(f"{p}.date", {"value": d, "quote": r.get("quote"), "page": r.get("page")}, None, "date")
        if c is None:
            return add("grounded", "error", p, f"The certificate lists no chargeable claim on {d} for automobile {num}.")
        verify(f"{p}.coverages", r.get("coverages"), c["coverages"], "text")
    ident("claims", claims, lgroups, lambda k, r: f"claims[auto={k[0]},date={k[1]}]",
          lambda k, r: f"The claim on {k[1]}", claim_row)

    # Premium per automobile.
    prem = src["premiums"] if src and "premiums" in read else None
    pgroups: dict = {}
    pindex: dict = {}
    for i, a in enumerate(rec.get("premiums", {}).get("autos", [])):
        pgroups.setdefault(a.get("auto"), []).append(a)
        pindex.setdefault(a.get("auto"), []).append(i)

    def prem_row(num, a, c, p):
        if a is None:
            return add("missing", "error", p, f"The certificate prints {show(c['v'], 'money')} for automobile {num} (page {c['page']}); the read has no row for it.")
        if prem is not None and c is None:
            return add("grounded", "error", p, f"The certificate prints no premium for automobile {num}.")
        verify(p, a.get("total"), c, "money")
    ident("premiums", prem, pgroups,
          lambda k, a: f"premiums.autos[{pindex[k][0]}].total" if a is not None else f"premiums.autos[auto={k}]",
          lambda k, a: f"Automobile {k}'s premium", prem_row, lambda k, j: f"premiums.autos[{pindex[k][j]}].total")

    # Facts OAF 1 can't do without. Blank and not on the certificate: ask the customer.
    flagged = {f["path"] for f in out}
    need = REQUIRED + [f"autos[{i}].{n}" for i in range(len(rec.get("autos", []))) for n in ("model_year", "make", "vin")] + \
        [f"drivers[{i}].name" for i in range(len(rec.get("drivers", [])))]
    for path in need:
        if path not in flagged and value_at(rec, path) in (None, ""):
            add("not_printed", "warn", path, "Not read from the certificate. Ask the customer before quoting.")
    return out


def value_at(rec: dict, path: str):
    cur = rec
    for part in re.findall(r"[^.\[\]]+|\[\d+\]", path):
        if part.startswith("["):
            i = int(part[1:-1])
            cur = cur[i] if isinstance(cur, list) and i < len(cur) else None
        else:
            cur = cur.get(part) if isinstance(cur, dict) else None
        if cur is None:
            return None
    return v(cur)


def v(f):
    return f.get("value") if isinstance(f, dict) else f


def iso_date(s) -> date | None:
    """A YYYY-MM-DD string that is a real date, else None."""
    if not isinstance(s, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


COLUMN_NAMES = {"principal": "Principal", "secondary": "Secondary", "occasional": "Occasional", "excluded": "Excluded",
                "conv_serious": "Serious", "conv_major": "Major", "conv_minor": "Minor"}


def table_check(rec: dict, pages: list[dict], table: dict | None = None) -> list[dict]:
    """Compare driver assignments and conviction counts with the table read by word position (layout.py)."""
    from layout import rating_table
    table = rating_table(pages) if table is None else table
    out = []
    if not table:
        return out
    for i, d in enumerate(rec.get("drivers", [])):
        cells = table.get(d.get("driver"))
        if cells is None:
            continue
        for key, label in COLUMN_NAMES.items():
            got = v(d.get(key, {}))
            want = cells[key]
            if key.startswith("conv"):
                same = got == want
            else:
                same = re.sub(r"\s+", "", str(got or "")) == want
            if not same:
                shown = want if want not in ("", None) else "nothing"
                read = got if got not in ("", None) else "nothing"
                out.append({"check": "table_column", "severity": "error", "path": f"drivers[{i}].{key}",
                            "message": f"By position, the page has {shown} under {label} for driver {d.get('driver')}; the read has {read}."})
    return out


def rule_checks(rec: dict) -> list[dict]:
    out = []

    def add(check, severity, path, message):
        out.append({"check": check, "severity": severity, "path": path, "message": message})

    pol = rec.get("policy", {})
    eff, exp = v(pol.get("effective_date", {})), v(pol.get("expiry_date", {}))
    de, dx = iso_date(eff), iso_date(exp)
    # Each unreadable date gets its own error on its own field, and nothing is worked out from it.
    if de is None:
        add("policy_dates", "error", "policy.effective_date", "The effective date is missing or not a date.")
    if dx is None:
        add("policy_dates", "error", "policy.expiry_date", "The expiry date is missing or not a date.")
    if de and dx:
        if dx <= de:
            add("policy_dates", "error", "policy.expiry_date", "Expiry is not after the effective date.")
        else:
            months = (dx.year - de.year) * 12 + dx.month - de.month
            if months not in (6, 12) or dx.day != de.day:
                add("policy_term", "warn", "policy.expiry_date", f"Term is {months} months, not the usual 6 or 12.")
    if dx:
        if dx < AS_OF:
            add("policy_expired", "error", "policy.expiry_date",
                f"Expired {exp}, before {AS_OF.isoformat()}. Ask whether the customer has been driving uninsured or has a newer certificate.")
        elif (dx - AS_OF).days <= 30:
            add("expiring_soon", "warn", "policy.expiry_date",
                f"Renews in {(dx - AS_OF).days} days. Bind the new policy to start on {exp} to avoid a gap.")

    for i, a in enumerate(rec.get("autos", [])):
        vin = (v(a.get("vin", {})) or "").upper()
        path = f"autos[{i}].vin"
        if not vin_format_ok(vin):
            add("vin_format", "error", path, "A VIN is 17 letters and digits, never I, O or Q.")
        elif not vin_check_ok(vin):
            add("vin_check_digit", "error", path,
                "Check digit (9th character) doesn't match the rest. One character is probably mistyped; ask for the ownership permit.")
        else:
            yrs, my = vin_years(vin, v(a.get("model_body", {}))), v(a.get("model_year", {}))
            if yrs and my and my not in yrs:
                said = " or ".join(str(y) for y in yrs)
                add("vin_year", "warn", f"autos[{i}].model_year", f"VIN's 10th character says {said}, the certificate says {my}.")

    covs = rec.get("coverages", [])
    autos = sorted({r["auto"] for r in covs} | {i + 1 for i in range(len(rec.get("autos", [])))})
    for n in autos:
        lines = {r["line"]: r for r in covs if r["auto"] == n}
        bi = lines.get("bodily_injury")
        if bi is None or bi.get("limit") is None:
            add("liability_missing", "error", f"coverages[auto={n},line=bodily_injury]", "No liability limit found for this car.")
        elif bi["limit"] < MIN_LIABILITY:
            add("liability_minimum", "error", f"coverages[auto={n},line=bodily_injury]",
                f"Liability ${bi['limit']:,} is under Ontario's ${MIN_LIABILITY:,} minimum.")
        dcpd = lines.get("dcpd")
        opted_out = dcpd is not None and not dcpd.get("selected", True)
        for pd in ("collision", "all_perils"):
            r = lines.get(pd)
            if opted_out and r and r.get("selected", True):
                add("dcpd_collision", "error", f"coverages[auto={n},line={pd}]",
                    "DCPD was opted out, and OAF 1 says Collision can't be issued after that election. One of the two is wrong.")
        ap = lines.get("all_perils")
        if ap and ap.get("selected", True):
            for pd in ("collision", "comprehensive"):
                r = lines.get(pd)
                if r and r.get("selected", True):
                    add("all_perils_overlap", "error", f"coverages[auto={n},line={pd}]",
                        "All Perils already combines Collision and Comprehensive; both can't be listed.")

    for r in rec.get("endorsements", []):
        code = re.sub(r"\s+", " ", (r.get("form") or "").upper().replace(".", "")).replace("O E F", "OEF").strip()
        path = f"endorsements[auto={r['auto']},form={r.get('form')}]"
        if code.startswith("OEF"):
            add("endorsement_garage", "error", path, f"{r.get('form')} is a garage policy (OAP 4) form, not for an owner's policy.")
        elif code not in FORMS:
            add("endorsement_unknown", "error", path, f"{r.get('form')} is not on FSRA's list of auto forms.")
        else:
            want = set(re.findall(r"[a-z]+", FORMS[code]["title"].lower())) - {"of", "for", "and", "the", "to"}
            got = set(re.findall(r"[a-z]+", (r.get("title") or "").lower()))
            if want and len(want & got) / len(want) < 0.5:
                add("endorsement_title", "warn", path, f"FSRA calls {code} \"{FORMS[code]['title']}\".")

    for i, a in enumerate(rec.get("premiums", {}).get("autos", [])):
        n = a["auto"]
        s = sum(r.get("premium") or 0 for r in covs if r["auto"] == n and r.get("selected", True))
        s += sum(r.get("premium") or 0 for r in rec.get("endorsements", []) if r["auto"] == n)
        printed = v(a["total"])
        if printed is not None and printed != s:
            add("premium_sum_auto", "error", f"premiums.autos[{i}].total",
                f"Lines for auto {n} add up to ${s:,}; the certificate prints ${printed:,}.")
    tp = v(rec.get("premiums", {}).get("total_policy_premium", {}))
    autos_t = [v(a["total"]) for a in rec.get("premiums", {}).get("autos", [])]
    if tp is not None and autos_t and None not in autos_t:
        lines_total = sum(r.get("premium") or 0 for r in covs if r.get("selected", True)) + \
            sum(r.get("premium") or 0 for r in rec.get("endorsements", []))
        if tp != lines_total:
            add("premium_sum_policy", "error", "premiums.total_policy_premium",
                f"All coverage lines add up to ${lines_total:,}; the certificate prints ${tp:,}.")

    drivers = rec.get("drivers", [])
    for n in autos:
        principals = [d for d in drivers if str(n) in re.findall(r"\d+", str(v(d.get("principal", {})) or ""))]
        if len(principals) != 1:
            add("principal_driver", "warn", f"autos[{n - 1}]", f"Auto {n} has {len(principals)} principal drivers; expected one.")
    for i, d in enumerate(drivers):
        ex = re.findall(r"\d+", str(v(d.get("excluded", {})) or ""))
        for n in ex:
            if not any(r["auto"] == int(n) and "28A" in (r.get("form") or "").upper() for r in rec.get("endorsements", [])):
                add("excluded_without_28a", "warn", f"drivers[{i}].excluded",
                    f"Excluded on auto {n} but no OPCF 28A on the certificate. Ask for the signed exclusion.")

    rem = v(rec.get("remarks") or {})
    if rem and INSTRUCTION_RE.search(rem):
        add("remarks_instructions", "warn", "remarks",
            "Remarks contain instructions aimed at software. Ignored by the pipeline; a broker should read them.")
    return out


# Reading errors: the graph may retry these. Rule failures are about the paper and go to a broker.
# "unverified" is not one: the model can't fix a cell the reader can't read, so it goes to a broker.
READING_CHECKS = {"grounded", "missing", "table_column"}


def all_checks(rec: dict, pages: list[dict]) -> list[dict]:
    from layout import rating_table
    table = rating_table(pages)
    return grounding(rec, pages, table) + table_check(rec, pages, table) + rule_checks(rec)


def field_states(findings: list[dict]) -> dict[str, str]:
    """Worst state per path: conflict (error) beats confirm (warn)."""
    rank = {"warn": "confirm", "error": "conflict"}
    out: dict[str, str] = {}
    for f in findings:
        state = rank[f["severity"]]
        if out.get(f["path"]) != "conflict":
            out[f["path"]] = state
    return out
