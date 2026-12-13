"""Parse the public FSRA material in data/raw into JSON the pipeline and site use.

- data/raw/fsra-forms.html  -> data/fsra_forms.json  (every OPCF on FSRA's auto forms list)
- data/text/cert-b.txt      -> data/fsra_certificate_elements.json  (certificate data elements, July 1, 2026)

Raw files were downloaded 2026-12-13; see data/SOURCES.md.
"""
from __future__ import annotations

import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"


def forms() -> list[dict]:
    t = (RAW / "fsra-forms.html").read_text(encoding="utf-8")
    out = []
    for row in re.findall(r"<tr.*?</tr>", t, re.S)[1:]:
        cells = [" ".join(html.unescape(re.sub(r"<[^>]+>", " ", c)).replace("​", "").split())
                 for c in re.findall(r"<t[dh].*?</t[dh]>", row, re.S)]
        if len(cells) < 4:
            continue
        title, number, updated = cells[1], cells[2], cells[3]
        m = re.match(r"(OPCF|O\.E\.F\.)\s*([0-9]+[A-Z]?)\s*[:\-]?\s*(.*)", title)
        if not m:
            continue
        code = ("OPCF " if m.group(1) == "OPCF" else "OEF ") + m.group(2)
        name = re.sub(r"\s*\((for|applicable|Effective|O\.E\.F|used).*$", "", m.group(3)).strip(" -")
        out.append({"code": code, "title": name, "form_number": number, "last_updated": updated,
                    "policy": "OAP 1 (owner)" if code.startswith("OPCF") else "OAP 4 (garage)"})
    return out


def certificate_elements() -> list[dict]:
    t = (ROOT / "data" / "text" / "cert-b.txt").read_text(encoding="utf-8")
    out = []
    pat = re.compile(r"^(No change|Renumbered|New|Amended)\s+Data element #([\d.]+)\s*(.*)$")
    for line in t.splitlines():
        m = pat.match(line.strip())
        if m:
            desc = m.group(3)
            kind = None
            for k in ("Static text", "Free form"):
                if k in desc:
                    kind = k
                    desc = desc.split(k)[0].strip()
            out.append({"element": m.group(2), "change": m.group(1), "description": desc, "type": kind})
    return out


def main():
    f = forms()
    (ROOT / "data" / "fsra_forms.json").write_text(json.dumps(f, indent=1) + "\n", encoding="utf-8")
    e = certificate_elements()
    (ROOT / "data" / "fsra_certificate_elements.json").write_text(json.dumps(e, indent=1) + "\n", encoding="utf-8")
    print(f"{len(f)} OPCF/OEF forms, {len(e)} certificate data elements "
          f"({sum(1 for x in e if x['change'] in ('New', 'Amended'))} new or amended on July 1, 2026)")


if __name__ == "__main__":
    main()
