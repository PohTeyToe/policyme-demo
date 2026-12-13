"""Read the certificate's Rating Information table by word position, with no model.

Added after the first recorded run set (set A): the model read the driver assignment columns
from flattened text and put numbers under the wrong heading (C02 in 3 of 3 runs, C07 in 3 of 3).
Text alone can't tell a blank column from a filled one; the word positions can.

For each driver row, every number to the right of the "Principal" heading is placed under the
heading whose centre is nearest. Returns {} when the page has no such table (the prose layout).
"""
from __future__ import annotations

from boxes import reading_order

COLUMNS = [("Principal", "principal"), ("Secondary", "secondary"), ("Occasional", "occasional"),
           ("Excluded", "excluded"), ("Serious", "conv_serious"), ("Major", "conv_major"), ("Minor", "conv_minor")]


def rating_table(pages: list[dict]) -> dict[int, dict]:
    for page in pages:
        words = reading_order(page["words"])
        lines: dict[int, list[dict]] = {}
        for w in words:
            lines.setdefault(w["line"], []).append(w)
        header = None
        for n, ws in lines.items():
            texts = [w["t"] for w in ws]
            if all(c in texts for c, _ in COLUMNS):
                header = n
                break
        if header is None:
            continue
        centres = {}
        for w in lines[header]:
            for label, key in COLUMNS:
                if w["t"] == label:
                    centres[key] = (w["x0"] + w["x1"]) / 2
        left = min(w["x0"] for w in lines[header] if w["t"] == "Principal") - 8
        out: dict[int, dict] = {}
        for n in sorted(k for k in lines if k > header):
            ws = lines[n]
            if not ws[0]["t"].isdigit() or len(ws) < 3 or ws[1]["t"].isdigit():
                break  # the table ends at the first line that isn't "<no.> <name> ..."
            row = {key: "" for _, key in COLUMNS}
            for w in ws:
                if w["x0"] < left or not w["t"].isdigit():
                    continue
                cx = (w["x0"] + w["x1"]) / 2
                key = min(centres, key=lambda k: abs(centres[k] - cx))
                row[key] = (row[key] + "," + w["t"]) if row[key] else w["t"]
            for key in ("conv_serious", "conv_major", "conv_minor"):
                row[key] = int(row[key]) if row[key] else None
            out[int(ws[0]["t"])] = {"page": page["page"], **row}
        return out
    return {}
