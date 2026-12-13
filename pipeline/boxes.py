"""Find where a quote sits on the page, as boxes the site can draw over the page image.

Words come from pdfplumber with their positions. Words are grouped into lines by their top
edge, read left to right, and the quote's words are matched as one contiguous run.
Boxes are fractions of the page size, one box per line the quote touches.
"""
from __future__ import annotations

import re


def _clean(t: str) -> str:
    return t.strip(",.;:()").lower()


def _tok(s: str) -> list[str]:
    return [_clean(t) for t in re.split(r"\s+", s.strip()) if _clean(t)]


def reading_order(words: list[dict]) -> list[dict]:
    ws = sorted(words, key=lambda w: (w["top"], w["x0"]))
    lines: list[list[dict]] = []
    for w in ws:
        if lines and abs(lines[-1][0]["top"] - w["top"]) <= 2.5:
            lines[-1].append(w)
        else:
            lines.append([w])
    out = []
    for i, line in enumerate(lines):
        for w in sorted(line, key=lambda w: w["x0"]):
            out.append({**w, "line": i})
    return out


def locate(quote: str | None, page: dict) -> list[dict]:
    if not quote:
        return []
    q = _tok(quote)
    words = reading_order(page["words"])
    words = [w for w in words if _clean(w["t"])]
    toks = [_clean(w["t"]) for w in words]
    n = len(q)
    for i in range(len(toks) - n + 1):
        if toks[i:i + n] == q:
            return _boxes(words[i:i + n], page)
    # Layout text can join a wrapped label with the next column's value; fall back to an
    # in-order match inside a short window so the box still lands on the right words.
    for i in range(len(toks)):
        if toks[i] != q[0]:
            continue
        j, hit = i, []
        for t in q:
            while j < len(toks) and j < i + 3 * n and toks[j] != t:
                j += 1
            if j >= len(toks) or j >= i + 3 * n:
                break
            hit.append(words[j])
            j += 1
        if len(hit) == n:
            return _boxes(hit, page)
    return []


def _boxes(ws: list[dict], page: dict) -> list[dict]:
    by_line: dict[int, list[dict]] = {}
    for w in ws:
        by_line.setdefault(w["line"], []).append(w)
    W, H = page["width"], page["height"]
    out = []
    for line in by_line.values():
        x0 = min(w["x0"] for w in line) - 1.5
        x1 = max(w["x1"] for w in line) + 1.5
        top = min(w["top"] for w in line) - 1.5
        bottom = max(w["bottom"] for w in line) + 1.5
        out.append({"x": round(x0 / W, 4), "y": round(top / H, 4), "w": round((x1 - x0) / W, 4), "h": round((bottom - top) / H, 4)})
    return out
