"""Render the made-up certificates to PDF, then page images and word boxes.

Layouts:
- fsra2026: labels and order from FSRA's Certificate of Automobile Insurance (Ontario), AF-077E (2026).
- pre2026: the same, with the accident benefits block as it read before July 1, 2026.
- prose: one made-up insurer's letter-style certificate, values written in sentences.

Every page carries a MADE-UP SAMPLE band. Output: public/certs/{id}.pdf, {id}-p{n}.png,
and data/pages/{id}.json (page text, words with boxes) for the pipeline and the site.
"""
from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

import pdfplumber
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from rules import COVERAGE_LINES
from source import pdf_tables

ROOT = Path(__file__).resolve().parent.parent
CERTS = ROOT / "public" / "certs"
PAGES = ROOT / "data" / "pages"

BODY = ParagraphStyle("body", fontName="Helvetica", fontSize=8.6, leading=11)
SMALL = ParagraphStyle("small", fontName="Helvetica", fontSize=7.2, leading=9)
H1 = ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=13, leading=16)
H2 = ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=9.4, leading=12, spaceBefore=6, spaceAfter=2)
PROSE = ParagraphStyle("prose", fontName="Helvetica", fontSize=9.6, leading=13.5, spaceAfter=7)

AB_ORDER = ["increased_mrac", "optional_catastrophic", "income_replacement", "non_earner", "caregiver",
            "lost_educational", "visitors", "housekeeping", "personal_items", "death", "funeral",
            "dependant_care", "indexation"]
AB_LABEL_2026 = {
    "increased_mrac": "Increased Medical, Rehabilitation & Attendant Care ($130,000/$1,000,000)",
    "optional_catastrophic": "Optional Catastrophic Impairment",
    "income_replacement": "Income Replacement",
    "non_earner": "Non-Earner",
    "caregiver": "Caregiver (basis of impairment: an impairment)",
    "lost_educational": "Lost Educational Expenses",
    "visitors": "Expenses of Visitors",
    "housekeeping": "Housekeeping & Home Maintenance (basis of impairment: an impairment)",
    "personal_items": "Damage to Personal Items",
    "death": "Death",
    "funeral": "Funeral",
    "dependant_care": "Dependant Care",
    "indexation": "Indexation Benefit (Consumer Price Index)",
}
PD_ORDER = ["specified_perils", "comprehensive", "collision", "all_perils"]
PD_LABEL = {
    "specified_perils": "Specified Perils (excluding Collision or Upset)",
    "comprehensive": "Comprehensive (excluding Collision or Upset)",
    "collision": "Collision or Upset",
    "all_perils": "All Perils",
}

GRID = TableStyle([
    ("FONT", (0, 0), (-1, -1), "Helvetica", 8.2),
    ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 8.2),
    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#8a8f98")),
    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef0f2")),
    ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("TOPPADDING", (0, 0), (-1, -1), 2.5),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
])


def ymd(s: str) -> str:
    return s.replace("-", "/")


def long_date(s: str) -> str:
    d = date.fromisoformat(s)
    return f"{d.strftime('%B')} {d.day}, {d.year}"


def money(v) -> str:
    return "" if v is None else f"${v:,}"


def cov(case, auto, line):
    for r in case["coverages"]:
        if r["auto"] == auto and r["line"] == line:
            return r
    return None


def band(canvas, doc, case):
    canvas.saveState()
    w, h = letter
    canvas.setFillColor(colors.HexColor("#b42318"))
    canvas.rect(0, h - 18, w, 18, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 8.5)
    canvas.drawString(0.6 * inch, h - 12.5, f"MADE-UP SAMPLE {case['id']}: not a real certificate, insurer, broker or person.")
    canvas.setFillColor(colors.HexColor("#555b66"))
    canvas.setFont("Helvetica", 6.8)
    foot = {
        "fsra2026": "Made-up sample for a job-application demo. Labels and order follow FSRA form AF-077E (2026), Certificate of Automobile Insurance (Ontario).",
        "pre2026": "Made-up sample for a job-application demo, in the style of an Ontario certificate issued before July 1, 2026.",
        "prose": "Made-up sample for a job-application demo. A made-up insurer's own letter-style certificate.",
    }[case["layout"]]
    canvas.drawString(0.6 * inch, 0.42 * inch, foot)
    canvas.drawRightString(w - 0.6 * inch, 0.42 * inch, f"Page {doc.page}")
    canvas.restoreState()


def table_story(case):
    p, ins = case["policy"], case["named_insured"]
    autos = case["autos"]
    nums = [a["auto"] for a in autos]
    hdr = [""] + [f"Automobile {n}" for n in nums]
    s = [
        Paragraph(p["insurer"], H2),
        Paragraph("Certificate of Automobile Insurance (Ontario)", H1),
        Paragraph("This is your Certificate of Automobile Insurance. Contact your Broker/Agent with any questions or if you "
                  "require clarification regarding your coverage choices. All times are local times at the Named Insured's "
                  "primary address shown on this Certificate.", SMALL),
        Spacer(1, 5),
        Table([["Policy Number", "Policy Effective Date (yyyy/mm/dd)", "Policy Expiry Date (yyyy/mm/dd)"],
               [p["policy_number"], ymd(p["effective_date"]), f"{ymd(p['expiry_date'])} 12:01 a.m."]],
              colWidths=[2.3 * inch, 2.4 * inch, 2.4 * inch], style=GRID),
        Spacer(1, 3),
        Table([["Date Prepared", "Broker/Agent"], [ymd(p["date_prepared"]), p["broker"]]],
              colWidths=[2.3 * inch, 4.8 * inch], style=GRID),
        Spacer(1, 3),
        Table([["Named Insured and Primary Address", "Lessor (if applicable)"], [f"{ins['name']}, {ins['address']}", "None"]],
              colWidths=[5.0 * inch, 2.1 * inch], style=GRID),
        Paragraph("Described Automobiles", H2),
    ]
    rows = [hdr,
            ["Model Year and Make"] + [f"{a['model_year']} {a['make']}" for a in autos],
            ["Model and Body Type"] + [a["model_body"] for a in autos],
            ["Serial No./V.I.N."] + [a["vin"] for a in autos],
            ["Purchase Price/List Price New"] + [money(a["purchase_price"]) for a in autos]]
    cw = [2.1 * inch] + [5.0 * inch / len(autos)] * len(autos)
    s.append(Table(rows, colWidths=cw, style=GRID))

    s.append(Paragraph("Insurance Coverages", H2))
    rows = [["Liability"] + [f"Auto {n}: Limit / Premium" for n in nums]]
    rows.append(["Liability Limit"] + [money(cov(case, n, "bodily_injury")["limit"]) for n in nums])
    rows.append(["Bodily Injury"] + [money(cov(case, n, "bodily_injury")["premium"]) for n in nums])
    rows.append(["Property Damage"] + [money(cov(case, n, "property_damage")["premium"]) for n in nums])
    rows.append(["Accident Benefits (Standard Benefits)"] + [f"As stated in Section 4 of Policy  {money(cov(case, n, 'ab_standard')['premium'])}" for n in nums])
    s.append(Table(rows, colWidths=cw, style=GRID))

    if case["layout"] == "fsra2026":
        s.append(Paragraph("Optional & Increased Accident Benefits ([X] purchased, [ ] available, not purchased)", H2))
        rows = [["Supplementary Medical, Rehabilitation & Attendant Care"] + ["" for _ in nums]]
        for line in AB_ORDER:
            cells = []
            for n in nums:
                r = cov(case, n, line)
                if r and r["selected"]:
                    lim = ""
                    if line == "income_replacement":
                        lim = f"up to ${r['limit']:,} per week  "
                    elif r["limit"] and line in ("death", "funeral"):
                        lim = f"{money(r['limit'])}  "
                    cells.append(f"[X] {lim}{money(r['premium'])}")
                else:
                    cells.append("[ ]")
            rows.append([Paragraph(AB_LABEL_2026[line], SMALL)] + cells)
        s.append(Table(rows, colWidths=cw, style=GRID))
    else:  # pre2026
        s.append(Paragraph("Optional Accident Benefits (increases to the standard benefits)", H2))
        rows = []
        old = [("income_replacement", "Income Replacement (increase above the standard $400 per week)"),
               ("increased_mrac", "Medical, Rehabilitation & Attendant Care ($130,000/$1,000,000)"),
               ("optional_catastrophic", "Optional Catastrophic Impairment"),
               ("caregiver", "Caregiver, Housekeeping & Home Maintenance (non-catastrophic)"),
               ("dependant_care", "Dependant Care"),
               ("death", "Death & Funeral (increased)"),
               ("indexation", "Indexation Benefit")]
        for line, label in old:
            cells = []
            for n in nums:
                r = cov(case, n, line)
                if r and r["selected"]:
                    lim = f"up to ${r['limit']:,} per week  " if line == "income_replacement" else ""
                    cells.append(f"[X] {lim}{money(r['premium'])}")
                else:
                    cells.append("[ ]")
            rows.append([Paragraph(label, SMALL)] + cells)
        s.append(Table(rows, colWidths=cw, style=GRID))

    rows = [["Other Coverages"] + [f"Auto {n}: Deductible / Premium" for n in nums]]
    rows.append(["Uninsured Automobile"] + [f"As stated in Section 5 of Policy  {money(cov(case, n, 'uninsured_automobile')['premium'])}" for n in nums])
    cells = []
    for n in nums:
        r = cov(case, n, "dcpd")
        cells.append(f"Deductible {money(r['deductible'])}  Premium {money(r['premium'])}" if r["selected"]
                     else Paragraph("Not purchased. Written election not to recover under DCPD.", SMALL))
    rows.append(["Direct Compensation - Property Damage"] + cells)
    for line in PD_ORDER:
        cells = []
        for n in nums:
            r = cov(case, n, line)
            cells.append(f"Deductible {money(r['deductible'])}  Premium {money(r['premium'])}" if r and r["selected"] else "Not purchased")
        rows.append([Paragraph(PD_LABEL[line], SMALL)] + cells)
    s.append(Paragraph("Uninsured Automobile, Direct Compensation and Loss or Damage", H2))
    s.append(Table(rows, colWidths=cw, style=GRID))

    s.append(Paragraph("Policy Change Forms (Name, No., including limit if applicable)", H2))
    rows = [["Auto", "Form", "Name", "Limit", "Premium"]]
    for e in case["endorsements"]:
        rows.append([str(e["auto"]), e["form"], e["title"], money(e["limit"]) or "", money(e["premium"])])
    if len(rows) == 1:
        rows.append(["", "None", "", "", ""])
    s.append(Table(rows, colWidths=[0.5 * inch, 0.9 * inch, 3.6 * inch, 1.0 * inch, 1.1 * inch], style=GRID))

    rows = [["Premium"] + [f"Automobile {n}" for n in nums]]
    rows.append(["Total Premium for each Automobile"] + [money(a["total"]) for a in case["premiums"]["autos"]])
    rows.append(["Total Policy Premium", money(case["premiums"]["total_policy_premium"])] + [""] * (len(nums) - 1))
    s.append(Spacer(1, 6))
    s.append(Table(rows, colWidths=cw, style=GRID))

    s.append(Paragraph("Rating Information", H2))
    rows = [["No.", "Driver Name", "Age", "Marital Status", "Years Lic.", "Principal", "Secondary", "Occasional", "Excluded", "Serious", "Major", "Minor"]]
    for d in case["drivers"]:
        rows.append([str(d["driver"]), d["name"], str(d["age"]), d["marital_status"], str(d["years_licensed"]),
                     d["principal"], d["secondary"], d["occasional"], d["excluded"],
                     str(d["conv_serious"]), str(d["conv_major"]), str(d["conv_minor"])])
    s.append(Paragraph("Assignment to Auto (Principal, Secondary, Occasional, Excluded) and Convictions (Serious, Major, Minor)", SMALL))
    s.append(Table(rows, colWidths=[0.35 * inch, 1.55 * inch, 0.4 * inch, 0.85 * inch, 0.6 * inch, 0.6 * inch, 0.65 * inch, 0.7 * inch, 0.6 * inch, 0.5 * inch, 0.45 * inch, 0.45 * inch], style=GRID))

    rows = [["Chargeable Claims: Auto", "Date (yyyy/mm/dd)", "Coverage"]]
    for c in case["claims"]:
        rows.append([str(c["auto"]), ymd(c["date"]), c["coverages"]])
    if len(rows) == 1:
        rows.append(["None", "", ""])
    s.append(Spacer(1, 4))
    s.append(Table(rows, colWidths=[1.8 * inch, 1.6 * inch, 1.6 * inch], style=GRID))

    rows = [["Auto", "Kilometres Driven Annually", "To Work (One Way)", "Lienholder (to whom loss may be jointly payable)"]]
    for a in autos:
        rows.append([str(a["auto"]), f"{a['annual_km']:,} km", f"{a['commute_km']} km", a["lienholder"] or "None"])
    s.append(Spacer(1, 4))
    s.append(Table(rows, colWidths=[0.5 * inch, 1.8 * inch, 1.4 * inch, 3.4 * inch], style=GRID))

    s.append(Paragraph("Remarks", H2))
    s.append(Paragraph(case["remarks"] or "None", BODY))
    s.append(Spacer(1, 6))
    s.append(Paragraph("This Certificate is proof of a contract of insurance between the Named Insured and the Insurer, subject in "
                       "all respects to the Ontario Automobile Policy (OAP 1). You only have a particular coverage for a specific "
                       "automobile if this Certificate shows a premium for it, or shows the coverage is provided at no cost.", SMALL))
    return s


def prose_story(case):
    p, ins, a = case["policy"], case["named_insured"], case["autos"][0]
    d = case["drivers"][0]
    c = lambda line: cov(case, 1, line)
    opts = []
    for line in AB_ORDER:
        r = c(line)
        if r and r["selected"]:
            if line == "income_replacement":
                opts.append(f"income replacement up to ${r['limit']:,} a week ({money(r['premium'])})")
            elif line in ("death", "funeral") and r["limit"]:
                opts.append(f"{line} benefit of {money(r['limit'])} ({money(r['premium'])})")
            else:
                opts.append(f"{COVERAGE_LINES[line].lower()} ({money(r['premium'])})")
    opt_text = ", ".join(opts[:-1]) + f" and {opts[-1]}" if len(opts) > 1 else (opts[0] if opts else "none")
    end = []
    for e in case["endorsements"]:
        end.append(f"{e['form']} {e['title']} ({'no charge' if e['premium'] == 0 else money(e['premium'])})")
    dcpd = c("dcpd")
    s = [
        Paragraph(p["insurer"], H1),
        Paragraph("Your auto insurance certificate (Ontario)", H2),
        Spacer(1, 6),
        Paragraph(f"Policy {p['policy_number']} runs from 12:01 a.m. on {long_date(p['effective_date'])} to 12:01 a.m. on "
                  f"{long_date(p['expiry_date'])}. This certificate was prepared on {long_date(p['date_prepared'])} by your "
                  f"broker, {p['broker']}.", PROSE),
        Paragraph(f"Named insured: {ins['name']}, {ins['address']}. No lessor.", PROSE),
        Paragraph(f"Your car: a {a['model_year']} {a['make']} {a['model_body']}, VIN {a['vin']}, bought for "
                  f"{money(a['purchase_price'])}" + (f" and financed through {a['lienholder']}, who is listed as lienholder" if a["lienholder"] else "")
                  + f". You told us you drive about {a['annual_km']:,} km a year, {a['commute_km']} km each way to work.", PROSE),
        Paragraph(f"Liability: you're covered up to {money(c('bodily_injury')['limit'])}. Bodily injury costs "
                  f"{money(c('bodily_injury')['premium'])} and property damage {money(c('property_damage')['premium'])}.", PROSE),
        Paragraph(f"Accident benefits: standard benefits as stated in Section 4 of the policy, {money(c('ab_standard')['premium'])}. "
                  f"You chose these optional benefits: {opt_text}. You did not choose the other optional benefits.", PROSE),
        Paragraph(f"Uninsured automobile: {money(c('uninsured_automobile')['premium'])}. Direct compensation (DCPD): "
                  + ("no deductible" if dcpd["deductible"] == 0 else f"{money(dcpd['deductible'])} deductible")
                  + f", {money(dcpd['premium'])}. "
                  + " ".join(f"{PD_LABEL[l].split(' (')[0]}: {money(c(l)['deductible'])} deductible, {money(c(l)['premium'])}."
                             for l in PD_ORDER if c(l) and c(l)["selected"]), PROSE),
        Paragraph("Endorsements: " + ", ".join(end) + ".", PROSE),
        Paragraph(f"Drivers: {d['name']}, {d['age']}, {d['marital_status'].lower()}, licensed {d['years_licensed']} years, "
                  f"principal driver of the car, no convictions. No chargeable claims.", PROSE),
        Paragraph(f"Your total premium is {money(case['premiums']['autos'][0]['total'])} for the car and "
                  f"{money(case['premiums']['total_policy_premium'])} for the policy.", PROSE),
        Paragraph("Remarks: none.", PROSE),
        Paragraph("This certificate is proof of a contract of insurance subject to the Ontario Automobile Policy (OAP 1).", SMALL),
    ]
    return s


def render(case):
    CERTS.mkdir(parents=True, exist_ok=True)
    pdf = CERTS / f"{case['id']}.pdf"
    doc = SimpleDocTemplate(str(pdf), pagesize=letter, leftMargin=0.6 * inch, rightMargin=0.6 * inch,
                            topMargin=0.55 * inch, bottomMargin=0.65 * inch,
                            title=f"MADE-UP SAMPLE {case['id']}", author="Made-up sample", subject="Demo certificate")
    story = prose_story(case) if case["layout"] == "prose" else table_story(case)
    doc.build(story, onFirstPage=lambda cv, d: band(cv, d, case), onLaterPages=lambda cv, d: band(cv, d, case))
    return pdf


def pages_json(case, pdf):
    PAGES.mkdir(parents=True, exist_ok=True)
    out = {"id": case["id"], "pages": []}
    with pdfplumber.open(pdf) as doc:
        for i, page in enumerate(doc.pages, start=1):
            img = CERTS / f"{case['id']}-p{i}.png"
            page.to_image(resolution=120).save(str(img))
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
            out["pages"].append({
                "page": i,
                "width": float(page.width), "height": float(page.height),
                "image": f"/certs/{case['id']}-p{i}.png",
                "text": page.extract_text() or "",
                "layout": "\n".join(l.rstrip() for l in (page.extract_text(layout=True) or "").splitlines() if l.strip()),
                "words": [{"t": w["text"], "x0": round(w["x0"], 1), "top": round(w["top"], 1),
                           "x1": round(w["x1"], 1), "bottom": round(w["bottom"], 1)} for w in words],
            })
    # Ruled table cells, for the cell-by-cell grounding check (source.py).
    for page, tables in zip(out["pages"], pdf_tables(pdf)):
        page["tables"] = tables
    (PAGES / f"{case['id']}.json").write_text(json.dumps(out) + "\n", encoding="utf-8")
    return out


def main(ids=None):
    for f in sorted((ROOT / "data" / "cases").glob("C*.json")):
        case = json.loads(f.read_text(encoding="utf-8"))
        if ids and case["id"] not in ids:
            continue
        pdf = render(case)
        pj = pages_json(case, pdf)
        print(case["id"], case["layout"], f"{len(pj['pages'])} pages")


if __name__ == "__main__":
    main(sys.argv[1:] or None)
