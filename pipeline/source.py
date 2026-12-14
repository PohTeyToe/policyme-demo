"""Read the certificate's own values, cell by cell, with no model.

Grounding (checks.py) compares each value the model returns with its own cell here: the right
coverage, automobile, driver and column.

Two layouts are known:
- FSRA's table layout (AF-077E, 2026, and the older one before July 2026). pdfplumber finds the
  ruled tables and their cells from the lines the PDF draws (pdf_tables, stored in data/pages).
  A row is found by its printed label, an automobile by its column.
- One made-up insurer's letter (C09). Its sentences follow a fixed pattern, read with regexes.

The reader never guesses. Every cell is one of:
- {"v": value, "page": n}    read for certain. Money and counts are whole ints, dates ISO strings,
                             and None means the certificate prints the cell blank.
- {"bad": reason, "page": n} printed, but not readable for certain: an amount with cents, a date
                             in a format the reader doesn't know, a short row, a cell wording it
                             doesn't know, an identity (automobile, driver, coverage, form, claim)
                             printed twice. checks.py turns these into "Could not verify".
It never truncates, rounds or fills in. Problems with no single cell (an empty table, a row with
no label it knows) go to src["problems"].
"""
from __future__ import annotations

import re
from datetime import date, datetime

# --- reading the PDF (run once by make_certificates.py; the result is saved with each page) ---


def pdf_tables(pdf_path) -> list[list[list[list[str]]]]:
    """Per page, every ruled table as rows of cell strings (None cells become "")."""
    import pdfplumber
    out = []
    with pdfplumber.open(pdf_path) as doc:
        for page in doc.pages:
            out.append([[[c or "" for c in row] for row in t] for t in page.extract_tables()])
    return out


# --- strict parsers: a value read for certain, or Unreadable with the reason ---

class Unreadable(ValueError):
    pass


AMOUNT = r"\$ ?\d[\d,]*(?:\.\d+)?"


def flat(s) -> str:
    return re.sub(r"\s+", " ", s or "").strip()


def is_blank(s) -> bool:
    return flat(s).lower() in ("", "none", "none.")


def whole(tok: str) -> int:
    """Digits, with commas only in groups of three: "16,000" is 16000, "1,60,00" is unreadable."""
    t = tok.strip()
    if not re.fullmatch(r"\d{1,3}(?:,\d{3})+|\d+", t):
        raise Unreadable(f'"{tok}" is not a number the reader can read for certain')
    return int(t.replace(",", ""))


def amount(tok: str) -> int:
    """A dollar amount in whole dollars. "$176.00" is 176. "$500.50" is refused, never rounded."""
    t = flat(tok).lstrip("$").strip()
    num, _, cents = t.partition(".")
    if cents and not re.fullmatch(r"0+", cents):
        raise Unreadable(f"the certificate prints {flat(tok)}, with cents. Amounts here are whole dollars, "
                         "so the checker won't round it")
    return whole(num)


MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
          "november", "december"]


def date_of(s: str) -> str:
    """A real date in a format the reader knows: 2026/03/01, 2026-03-01 or March 1, 2026.

    The policy table adds the time of day ("2027/01/09 12:01 a.m."), which is allowed and dropped.
    Anything else is unreadable, which is not the same as blank.
    """
    t = re.sub(r" 12:01 a\.m\.$", "", flat(s))
    m = re.fullmatch(r"(\d{4})([/-])(\d{2})\2(\d{2})", t)
    try:
        if m:
            return date(int(m.group(1)), int(m.group(3)), int(m.group(4))).isoformat()
        m = re.fullmatch(r"([A-Za-z]+) (\d{1,2}), (\d{4})", t)
        if m and m.group(1).lower() in MONTHS:
            return date(int(m.group(3)), MONTHS.index(m.group(1).lower()) + 1, int(m.group(2))).isoformat()
    except ValueError:
        raise Unreadable(f'"{t}" is not a real date') from None
    raise Unreadable(f'"{t}" is not a date format the reader knows (2026/03/01, 2026-03-01 or March 1, 2026)')


def ok(v, page: int) -> dict:
    return {"v": v, "page": page}


def bad(reason: str, page: int) -> dict:
    return {"bad": reason, "page": page}


def cell(parse, raw, page: int) -> dict:
    """Run a strict parser on one printed cell. Blank is a read value (None), unreadable is not."""
    if is_blank(raw):
        return ok(None, page)
    try:
        return ok(parse(flat(raw)), page)
    except Unreadable as e:
        return bad(str(e), page)


def text(s: str) -> str:
    return flat(s)


def money_cell(s: str) -> int:
    if not re.fullmatch(AMOUNT, s):
        raise Unreadable(f'"{s}" is not an amount the reader knows')
    return amount(s)


def km(s: str) -> int:
    m = re.fullmatch(r"([\d,]+)(?: km)?", s)
    if not m:
        raise Unreadable(f'"{s}" is not a distance the reader knows')
    return whole(m.group(1))


def put_once(d: dict, key, value: dict, what: str):
    """Set d[key]. A second value for the same key makes it unreadable: the reader won't pick one."""
    if key in d:
        d[key] = bad(f"{what} is printed more than once on the certificate, so the reader won't pick one", value.get("page", 0))
    else:
        d[key] = value


# Row labels on FSRA's certificate, matched from the start of the label. The older certificate
# joins some lines into one row; those map to every line they cover.
COVERAGE_LABELS = [
    (r"liability limit", ["bodily_injury", "property_damage"]),
    (r"bodily injury", ["bodily_injury"]),
    (r"property damage", ["property_damage"]),
    (r"accident benefits \(standard", ["ab_standard"]),
    (r"(increased )?medical, rehab", ["increased_mrac"]),
    (r"optional catastrophic", ["optional_catastrophic"]),
    (r"income replacement", ["income_replacement"]),
    (r"non-earner", ["non_earner"]),
    (r"caregiver, housekeeping", ["caregiver", "housekeeping"]),
    (r"caregiver", ["caregiver"]),
    (r"lost educational", ["lost_educational"]),
    (r"expenses of visitors", ["visitors"]),
    (r"housekeeping", ["housekeeping"]),
    (r"damage to personal", ["personal_items"]),
    (r"death & funeral", ["death", "funeral"]),
    (r"death", ["death"]),
    (r"funeral", ["funeral"]),
    (r"dependant care", ["dependant_care"]),
    (r"indexation", ["indexation"]),
    (r"uninsured automobile", ["uninsured_automobile"]),
    (r"direct compensation", ["dcpd"]),
    (r"specified perils", ["specified_perils"]),
    (r"comprehensive", ["comprehensive"]),
    (r"collision or upset", ["collision"]),
    (r"all perils", ["all_perils"]),
]
# Section headings inside the coverage tables. Any other row label is a row the reader doesn't know.
COVERAGE_HEADINGS = ("liability", "supplementary medical", "other coverages")
AB_LINES = ["increased_mrac", "optional_catastrophic", "income_replacement", "non_earner", "caregiver", "housekeeping",
            "lost_educational", "visitors", "personal_items", "death", "funeral", "dependant_care", "indexation"]
PD_LINES = ["specified_perils", "comprehensive", "collision", "all_perils"]


def label_lines(label: str) -> list[str]:
    lab = flat(label).lower()
    for pat, lines in COVERAGE_LABELS:
        if re.match(pat, lab):
            return lines
    return []


def empty() -> dict:
    # "read" names the sections the reader found, so a missing row is only reported where it looked.
    return {"layout": None, "scalars": {}, "autos": {}, "drivers": {}, "coverages": {}, "endorsements": {},
            "claims": {}, "premiums": {}, "read": set(), "problems": []}


def problem(src: dict, path: str, page: int, reason: str):
    src["problems"].append({"path": path, "page": page, "reason": reason})


# One coverage cell's printed wording, matched whole. Any other wording is unreadable.
A = rf"({AMOUNT})"
COVERAGE_CELLS = [
    (r"\[ \]", lambda m: {"state": "not_purchased"}),
    (r"Not purchased", lambda m: {"state": "not_purchased"}),
    (r"Not purchased\. Written election not to recover under DCPD\.", lambda m: {"state": "opted_out"}),
    (rf"Deductible {A} Premium {A}", lambda m: {"state": "purchased", "deductible": m[1], "premium": m[2]}),
    (rf"As stated in Section \d+ of Policy {A}", lambda m: {"state": "purchased", "premium": m[1]}),
    (rf"\[X\] up to {A} per week {A}", lambda m: {"state": "purchased", "limit": m[1], "premium": m[2]}),
    (rf"\[X\] {A} {A}", lambda m: {"state": "purchased", "limit": m[1], "premium": m[2]}),
    (rf"\[X\] {A}", lambda m: {"state": "purchased", "premium": m[1]}),
    (rf"{A}", lambda m: {"state": "purchased", "premium": m[1]}),
]


def cov_cell(label: str, raw: str, page: int) -> dict:
    """One coverage cell to {state, limit, deductible, premium}, each amount its own cell."""
    # A long label can spill its last letters into the next cell ("Property Damag" | "e Deductible $0").
    c = re.sub(r"^[a-z]{1,3} (?=[A-Z\[])", "", flat(raw))
    for pat, build in COVERAGE_CELLS:
        m = re.fullmatch(pat, c)
        if m:
            got = build(m)
            out = {"state": got["state"], "page": page}
            for k in ("limit", "deductible", "premium"):
                out[k] = cell(amount, got[k], page) if k in got else ok(None, page)
            # A check mark buys the coverage. A menu of limits in the label doesn't select one.
            if out["state"] == "purchased" and "limit" not in got:
                options = re.findall(AMOUNT, flat(label))
                if len(options) > 1:
                    out["limit"] = bad("the label lists " + " and ".join(options) +
                                       " but the checked cell gives no limit. Confirm it with the insurer", page)
            return out
    return bad(f'the cell reads "{c}", wording the reader doesn\'t know', page)


# --- FSRA table layout ---

def read_tables(pages: list[dict]) -> dict:
    src = empty()
    src["layout"] = "table"
    S, A_, D = src["scalars"], src["autos"], src["drivers"]
    autos: list[int] = []
    states: dict = {}       # (auto, line) -> the coverage cell that sets its state
    limits: dict = {}       # (auto, line) -> the liability limit row's cell

    def short(t, width, what, n) -> bool:
        rows = [r for r in t[1:] if len(r) != width]
        for r in rows:
            first = flat(r[0]) if r else ""
            problem(src, what, n, f"a row in the {what} table on page {n} has {len(r)} cells, not {width} "
                                  f"(starts \"{first}\"), so the reader won't guess which cell is which")
        return bool(rows)

    for page in pages:
        n = page["page"]
        for t in page.get("tables", []):
            if not t or not t[0] or not any(flat(c) for row in t for c in row):
                problem(src, "certificate", n, f"a table on page {n} has no cells the reader can read")
                continue
            head = [flat(c) for c in t[0]]
            h0 = head[0].lower()
            if h0 == "policy number":
                fields = ("policy.policy_number", "policy.effective_date", "policy.expiry_date")
                if len(t) != 2 or len(t[1]) != 3 or len(head) != 3:
                    for f in fields:
                        put_once(S, f, bad(f"the policy table on page {n} isn't one row of three cells", n), f)
                    continue
                r = t[1]
                put_once(S, "policy.policy_number", cell(text, r[0], n), "The policy number")
                put_once(S, "policy.effective_date", cell(date_of, r[1], n), "The effective date")
                put_once(S, "policy.expiry_date", cell(date_of, r[2], n), "The expiry date")
            elif h0 == "date prepared":
                if len(t) < 4 or len(t[1]) < 2 or not t[3]:
                    for f in ("policy.date_prepared", "policy.broker", "named_insured.name", "named_insured.address"):
                        put_once(S, f, bad(f"the broker and insured table on page {n} is missing a row or cell", n), f)
                    continue
                put_once(S, "policy.date_prepared", cell(date_of, t[1][0], n), "The date prepared")
                put_once(S, "policy.broker", cell(text, t[1][1], n), "The broker")
                who = flat(t[3][0])
                # The insured's name ends where the street address starts: ", " then a street number.
                m = re.fullmatch(r"(.+?), (\d.+)", who)
                if m:
                    put_once(S, "named_insured.name", ok(m.group(1), n), "The insured's name")
                    put_once(S, "named_insured.address", ok(m.group(2), n), "The insured's address")
                else:
                    why = f'"{who}" has no ", <street number>" where the name ends, so the reader won\'t split it'
                    put_once(S, "named_insured.name", bad(why, n), "The insured's name")
                    put_once(S, "named_insured.address", bad(why, n), "The insured's address")
            elif h0 == "" and len(head) > 1 and all(re.fullmatch(r"Automobile \d+", c) for c in head[1:]):
                autos = [int(c.split()[1]) for c in head[1:]]
                src["read"].add("autos")
                for num in autos:
                    if autos.count(num) > 1:
                        A_[num] = bad(f"Automobile {num} is printed more than once on the certificate", n)
                    else:
                        A_.setdefault(num, {})
                short(t, len(head), "automobile", n)
                for row in t[1:]:
                    if len(row) != len(head):
                        continue
                    lab = flat(row[0]).lower()
                    for num, raw in zip(autos, row[1:]):
                        a = A_[num]
                        if "bad" in a:
                            continue
                        if lab.startswith("model year and make"):
                            m = re.fullmatch(r"(\d{4}) (.+)", flat(raw))
                            if m:
                                put_once(a, "model_year", ok(int(m.group(1)), n), "The model year")
                                put_once(a, "make", ok(m.group(2), n), "The make")
                            else:
                                why = f'"{flat(raw)}" is not a four-digit year then a make'
                                put_once(a, "model_year", bad(why, n), "The model year")
                                put_once(a, "make", bad(why, n), "The make")
                        elif lab.startswith("model and body"):
                            put_once(a, "model_body", cell(text, raw, n), "The model and body")
                        elif lab.startswith("serial no"):
                            put_once(a, "vin", cell(text, raw, n), "The VIN")
                        elif lab.startswith("purchase price"):
                            put_once(a, "purchase_price", cell(money_cell, raw, n), "The purchase price")
                        else:
                            problem(src, "autos", n, f'the automobile table has a row the reader doesn\'t know: "{flat(row[0])}"')
            elif head == ["Auto", "Form", "Name", "Limit", "Premium"]:
                src["read"].add("endorsements")
                short(t, 5, "endorsements", n)
                for row in t[1:]:
                    if len(row) != 5:
                        continue
                    if not flat(row[0]).isdigit():
                        if [flat(c).lower() for c in row] in (["", "none", "", "", ""], ["none", "", "", "", ""]):
                            continue  # the printed "None": no forms
                        problem(src, "endorsements", n, f'a form row with no automobile number: "{" | ".join(flat(c) for c in row)}"')
                        continue
                    form = flat(row[1])
                    prem = ok(0, n) if flat(row[4]).lower() == "no charge" else cell(money_cell, row[4], n)
                    put_once(src["endorsements"], (int(flat(row[0])), form_key(form)), {
                        "form": form, "title": ok(flat(row[2]), n), "limit": cell(money_cell, row[3], n),
                        "premium": prem, "page": n}, f"{form} for automobile {flat(row[0])}")
            elif h0 == "premium":
                src["read"].add("premiums")
                for row in t[1:]:
                    if not row:
                        problem(src, "premiums", n, f"a row in the premium table on page {n} has no cells")
                        continue
                    lab = flat(row[0]).lower()
                    if lab.startswith("total premium for each"):
                        if len(row) != len(autos) + 1:
                            problem(src, "premiums", n, f"the premium row on page {n} has {len(row) - 1} cells for {len(autos)} automobiles")
                            continue
                        for num, raw in zip(autos, row[1:]):
                            put_once(src["premiums"], num, cell(money_cell, raw, n), f"Automobile {num}'s total premium")
                    elif lab.startswith("total policy premium"):
                        put_once(S, "premiums.total_policy_premium", cell(money_cell, row[1], n) if len(row) > 1
                                 else bad("the total policy premium row has no amount cell", n), "The total policy premium")
                    else:
                        problem(src, "premiums", n, f'the premium table has a row the reader doesn\'t know: "{flat(row[0])}"')
            elif h0 == "no.":
                src["read"].add("drivers")
                for row in t[1:]:
                    num = flat(row[0]) if row else ""
                    if not num.isdigit():
                        problem(src, "drivers", n, f'a driver row with no driver number: "{" | ".join(flat(c) for c in row)}"')
                        continue
                    if len(row) != 12:
                        put_once(D, int(num), bad(f"driver {num}'s row has {len(row)} cells, not 12, so the reader "
                                                  "won't guess which cell is which", n), f"Driver {num}")
                        continue
                    c = [flat(x) for x in row]
                    put_once(D, int(num), {
                        "name": cell(text, c[1], n), "age": cell(whole, c[2], n), "marital_status": cell(text, c[3], n),
                        "years_licensed": cell(whole, c[4], n), "principal": ok(c[5], n), "secondary": ok(c[6], n),
                        "occasional": ok(c[7], n), "excluded": ok(c[8], n), "conv_serious": cell(whole, c[9], n),
                        "conv_major": cell(whole, c[10], n), "conv_minor": cell(whole, c[11], n)}, f"Driver {num}")
            elif h0.startswith("chargeable claims"):
                src["read"].add("claims")
                short(t, 3, "claims", n)
                for row in t[1:]:
                    if len(row) != 3:
                        continue
                    if not flat(row[0]).isdigit():
                        if flat(row[0]).lower() == "none" and not flat(row[1]) and not flat(row[2]):
                            continue  # the printed "None": no claims
                        problem(src, "claims", n, f'a claim row with no automobile number: "{" | ".join(flat(c) for c in row)}"')
                        continue
                    d = cell(date_of, row[1], n)
                    if "bad" in d or d["v"] is None:
                        problem(src, "claims", n, f"a claim for automobile {flat(row[0])} has no readable date: "
                                                  f"{d.get('bad', 'the date is blank')}")
                        continue
                    put_once(src["claims"], (int(flat(row[0])), d["v"]),
                             {"coverages": ok(flat(row[2]), n), "page": n}, f"The claim on {d['v']}")
            elif h0 == "auto" and len(head) > 1 and head[1].lower().startswith("kilometres"):
                short(t, 4, "kilometres", n)
                for row in t[1:]:
                    if len(row) != 4:
                        continue
                    if not flat(row[0]).isdigit():
                        problem(src, "autos", n, f'a kilometres row with no automobile number: "{flat(row[0])}"')
                        continue
                    a = A_.setdefault(int(flat(row[0])), {})
                    if "bad" in a:
                        continue
                    put_once(a, "annual_km", cell(km, row[1], n), "The annual kilometres")
                    put_once(a, "commute_km", cell(km, row[2], n), "The kilometres to work")
                    put_once(a, "lienholder", cell(text, row[3], n), "The lienholder")
            else:
                # Coverage rows, in any table and on either page: found by label, automobile by column.
                for row in t:
                    label = flat(row[0]) if row else ""
                    lines = label_lines(label)
                    if not lines:
                        if not label.lower().startswith(COVERAGE_HEADINGS):
                            problem(src, "coverages", n, f'a row the reader doesn\'t know: "{label}"')
                        continue
                    if len(row) != len(autos) + 1:
                        for num in autos:
                            for line in lines:
                                states.setdefault((num, line), []).append(
                                    bad(f'the "{label}" row on page {n} has {len(row) - 1} cells for {len(autos)} automobiles', n))
                        continue
                    src["read"].add("coverages")
                    for num, raw in zip(autos, row[1:]):
                        c = cov_cell(label, raw, n)
                        for line in lines:
                            if label.lower().startswith("liability limit"):
                                limits.setdefault((num, line), []).append(c)
                            else:
                                states.setdefault((num, line), []).append({**c, "group": lines} if len(lines) > 1 else c)
    # One state cell per automobile and line. Two is a repeated identity: unreadable, never merged.
    for key, cs in states.items():
        name = key[1].replace("_", " ")
        if len(cs) > 1:
            src["coverages"][key] = bad(f"{name} for automobile {key[0]} is printed more than once on the certificate", cs[0]["page"])
            continue
        c = dict(cs[0])
        lim = limits.get(key, [])
        if lim and "bad" not in c:
            if len(lim) > 1:
                c["limit"] = bad("the liability limit is printed more than once on the certificate", lim[0]["page"])
            elif "bad" in lim[0]:
                c["limit"] = bad(lim[0]["bad"], lim[0]["page"])
            else:
                c["limit"] = lim[0]["premium"]  # the limit row's one amount is the limit
        src["coverages"][key] = c
    for key, lim in limits.items():
        if key not in states:
            src["coverages"][key] = bad("the liability limit is printed with no line for it", lim[0]["page"])
    first = body_lines(pages[0]) if pages else []
    if first:
        S["policy.insurer"] = ok(first[0], pages[0]["page"])
    rem = remarks_text(pages)
    if rem is not None:
        S["remarks"] = rem
    return src


def form_key(form: str) -> str:
    return re.sub(r"\s+", " ", (form or "").upper().replace(".", "")).replace("O E F", "OEF").strip()


def body_lines(page: dict) -> list[str]:
    """Page text without the MADE-UP band and the footer."""
    out = []
    for ln in page.get("text", "").splitlines():
        s = ln.strip()
        if s and not s.startswith("MADE-UP SAMPLE") and not s.startswith("Made-up sample for a job-application demo"):
            out.append(s)
    return out


def remarks_text(pages: list[dict]) -> dict | None:
    for page in pages:
        ls = body_lines(page)
        if "Remarks" in ls:
            i = ls.index("Remarks")
            body = []
            for ln in ls[i + 1:]:
                if ln.startswith("This Certificate is proof"):
                    break
                body.append(ln)
            return cell(text, " ".join(body), page["page"])
    return None


# --- the made-up insurer's letter (C09) ---

# Makes the letter's "a 2024 Tesla MODEL 3 ..." can start with. The letter runs make and model
# together, so the split comes from this fixed list, never from the model's answer. A make not
# on the list leaves both unreadable.
MAKES = ["Acura", "Alfa Romeo", "Aston Martin", "Audi", "Bentley", "BMW", "Buick", "Cadillac", "Chevrolet",
         "Chrysler", "Dodge", "Ferrari", "Fiat", "Ford", "Genesis", "GMC", "Honda", "Hyundai", "Infiniti", "Jaguar",
         "Jeep", "Kia", "Lamborghini", "Land Rover", "Lexus", "Lincoln", "Lucid", "Maserati", "Mazda", "McLaren",
         "Mercedes-Benz", "Mini", "Mitsubishi", "Nissan", "Polestar", "Porsche", "Ram", "Rivian", "Rolls-Royce",
         "Subaru", "Tesla", "Toyota", "Volkswagen", "Volvo"]


def split_make(phrase: str, page: int) -> tuple[dict, dict]:
    hits = [mk for mk in MAKES if phrase.lower().startswith(mk.lower() + " ")]
    if len(hits) != 1:
        why = (f'the letter runs make and model together ("{phrase}") and the make is not on the reader\'s list, '
               "so it can't tell where one ends") if not hits else f'"{phrase}" starts with more than one listed make'
        return bad(why, page), bad(why, page)
    mk = hits[0]
    return ok(phrase[:len(mk)], page), ok(phrase[len(mk):].strip(), page)


def read_letter(pages: list[dict]) -> dict | None:
    text_all = " ".join(" ".join(body_lines(p)) for p in pages)
    m = re.search(r"Policy (\S+) runs from 12:01 a\.m\. on (\w+ \d+, \d{4}) to 12:01 a\.m\. on (\w+ \d+, \d{4})\.", text_all)
    if not m:
        return None
    src = empty()
    src["layout"] = "letter"
    S = src["scalars"]
    p1 = 1
    money = lambda s: cell(amount, s, p1)
    S["policy.policy_number"], S["policy.effective_date"], S["policy.expiry_date"] = (
        ok(m.group(1), p1), cell(date_of, m.group(2), p1), cell(date_of, m.group(3), p1))
    S["policy.insurer"] = ok(body_lines(pages[0])[0], p1)
    if m := re.search(r"prepared on (\w+ \d+, \d{4}) by your broker, (.+?)\.", text_all):
        S["policy.date_prepared"], S["policy.broker"] = cell(date_of, m.group(1), p1), ok(m.group(2), p1)
    if m := re.search(r"Named insured: (.+?), (.+?)\. No lessor\.", text_all):
        S["named_insured.name"], S["named_insured.address"] = ok(m.group(1), p1), ok(m.group(2), p1)
    if m := re.search(rf"Your car: a (\d{{4}}) (.+?), VIN (\w+), bought for ({AMOUNT})"
                      r"( and financed through (.+?), who is listed as lienholder)?\.(?!\d)", text_all):
        src["read"].add("autos")
        make, model_body = split_make(m.group(2), p1)
        src["autos"][1] = {"model_year": ok(int(m.group(1)), p1), "make": make, "model_body": model_body,
                           "vin": ok(m.group(3), p1), "purchase_price": money(m.group(4)), "lienholder": ok(m.group(6), p1)}
    if m := re.search(r"drive about ([\d,]+) km a year, (\d+) km each way to work", text_all):
        a = src["autos"].setdefault(1, {})
        a.update(annual_km=cell(whole, m.group(1), p1), commute_km=cell(whole, m.group(2), p1))
    covs = src["coverages"]

    def put(line, **kw):
        covs[(1, line)] = {"state": "purchased", "page": p1, "limit": ok(None, p1), "deductible": ok(None, p1),
                           "premium": ok(None, p1), **kw}
    nothing = lambda: {"state": "not_purchased", "page": p1, **{k: ok(None, p1) for k in ("limit", "deductible", "premium")}}
    if m := re.search(rf"Liability: you're covered up to ({AMOUNT})\. Bodily injury costs ({AMOUNT}) and property damage ({AMOUNT})\.(?!\d)", text_all):
        src["read"].add("coverages")
        put("bodily_injury", limit=money(m.group(1)), premium=money(m.group(2)))
        put("property_damage", limit=money(m.group(1)), premium=money(m.group(3)))
    if m := re.search(rf"standard benefits as stated in Section 4 of the policy, ({AMOUNT})\.(?!\d)", text_all):
        put("ab_standard", premium=money(m.group(1)))
    if m := re.search(r"You chose these optional benefits: (.+?)\. You did not choose", text_all):
        chosen, unknown = {}, []
        for item in re.split(r", | and (?=[a-z])", m.group(1)):
            im = re.fullmatch(rf"(.+?)(?: (?:up to|benefit of) ({AMOUNT})(?: a week)?)? \(({AMOUNT})\)", item.strip())
            name = im.group(1).strip().lower() if im else ""
            line = next((ln for pat, lns in COVERAGE_LABELS for ln in lns if re.match(pat, name) and len(lns) == 1), None)
            if not im or not line:
                unknown.append(item.strip())
            else:
                chosen[line] = {"limit": money(im.group(2)) if im.group(2) else ok(None, p1), "premium": money(im.group(3))}
        for line in AB_LINES:
            if line in chosen:
                put(line, **chosen[line])
            elif unknown:  # one benefit it can't place means it can't say the others weren't bought
                covs[(1, line)] = bad(f'the letter lists a benefit the reader doesn\'t know ("{unknown[0]}")', p1)
            else:
                covs[(1, line)] = nothing()
    if m := re.search(rf"Uninsured automobile: ({AMOUNT})\.(?!\d)", text_all):
        put("uninsured_automobile", premium=money(m.group(1)))
    if m := re.search(rf"Direct compensation \(DCPD\): (no deductible|({AMOUNT}) deductible), ({AMOUNT})\.(?!\d)", text_all):
        put("dcpd", deductible=ok(0, p1) if m.group(2) is None else money(m.group(2)), premium=money(m.group(3)))
        for line in PD_LINES:  # the letter names only what was bought
            covs.setdefault((1, line), nothing())
        for pm in re.finditer(rf"(Specified Perils|Comprehensive|Collision or Upset|All Perils): ({AMOUNT}) deductible, ({AMOUNT})\.(?!\d)", text_all):
            put(label_lines(pm.group(1))[0], deductible=money(pm.group(2)), premium=money(pm.group(3)))
    if m := re.search(r"Endorsements: (.+?)\. Drivers:", text_all):
        src["read"].add("endorsements")
        for em in re.finditer(rf"((?:OPCF|O\.?E\.?F\.?) ?\w+) (.+?) \((no charge|{AMOUNT})\)", m.group(1)):
            put_once(src["endorsements"], (1, form_key(em.group(1))), {
                "form": em.group(1), "title": ok(em.group(2), p1), "limit": ok(None, p1),
                "premium": ok(0, p1) if em.group(3) == "no charge" else money(em.group(3)), "page": p1}, em.group(1))
    if m := re.search(r"Drivers: (.+?), (\d+), (\w+), licensed (\d+) years?, (principal|occasional) driver of the car, no convictions\.", text_all):
        role = m.group(5)
        src["read"].add("drivers")
        src["drivers"][1] = {"name": ok(m.group(1), p1), "age": ok(int(m.group(2)), p1), "marital_status": ok(m.group(3), p1),
                             "years_licensed": ok(int(m.group(4)), p1),
                             **{k: ok("1" if k == role else "", p1) for k in ("principal", "secondary", "occasional", "excluded")},
                             **{k: ok(0, p1) for k in ("conv_serious", "conv_major", "conv_minor")}}
    if "No chargeable claims." in text_all:
        src["read"].add("claims")
    if m := re.search(rf"Your total premium is ({AMOUNT}) for the car and ({AMOUNT}) for the policy\.(?!\d)", text_all):
        src["read"].add("premiums")
        src["premiums"][1] = money(m.group(1))
        S["premiums.total_policy_premium"] = money(m.group(2))
    if m := re.search(r"Remarks: (.+?)\. This certificate is proof", text_all):
        S["remarks"] = cell(text, m.group(1), p1)
    return src


def read_source(pages: list[dict]) -> dict | None:
    """The certificate's own cells, or None for a layout this file doesn't know."""
    if any(p.get("tables") for p in pages):
        return read_tables(pages)
    return read_letter(pages)
