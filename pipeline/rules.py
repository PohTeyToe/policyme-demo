"""Domain rules from public sources. No model, no I/O.

Sources (see data/SOURCES.md):
- VIN check digit and model-year code: ISO 3779 / 49 CFR 565 (North American VINs).
- Ontario licence number: AGCO "Tips for checking ID" information sheet.
- $200,000 minimum liability: FSRA "What is in a standard auto insurance policy?".
- DCPD opt-out and Collision: FSRA OAF 1 AF-068 (2026), page 2.
- July 1, 2026 accident benefit changes: FSRA page and insurer Q&A (updated Oct 14, 2026).
"""
from __future__ import annotations

import re
from datetime import date

AS_OF = date(2026, 12, 13)  # every date check is "as of" this day, so results are reproducible
REFORM_DATE = date(2026, 7, 1)
MIN_LIABILITY = 200_000

_VIN_VALUES = {
    **{str(d): d for d in range(10)},
    "A": 1, "B": 2, "C": 3, "D": 4, "E": 5, "F": 6, "G": 7, "H": 8,
    "J": 1, "K": 2, "L": 3, "M": 4, "N": 5, "P": 7, "R": 9,
    "S": 2, "T": 3, "U": 4, "V": 5, "W": 6, "X": 7, "Y": 8, "Z": 9,
}
_VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]
# Position 10 model-year code (49 CFR 565.15, Table VII). The 30 codes repeat every 30 years:
# A is 1980 and 2010, 9 is 2009 and 2039.
_YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789"


def vin_check_digit(vin: str) -> str:
    total = sum(_VIN_VALUES[c] * w for c, w in zip(vin.upper(), _VIN_WEIGHTS))
    r = total % 11
    return "X" if r == 10 else str(r)


def vin_format_ok(vin: str) -> bool:
    return bool(re.fullmatch(r"[A-HJ-NPR-Z0-9]{17}", vin.upper()))


def vin_check_ok(vin: str) -> bool:
    return vin_format_ok(vin) and vin.upper()[8] == vin_check_digit(vin)


# Body words that put a vehicle in the scope of the position 7 rule: passenger cars, and MPVs and
# trucks of 10,000 lb GVWR or less. A pickup's or van's weight rating isn't on the certificate.
# Counting it in scope can only add a warning on a heavy one, never pass a wrong year: in scope it
# is allowed one of the two years the code can mean, out of scope both.
LIGHT_BODY = re.compile(r"\b(SEDAN|COUPE|HATCHBACK|WAGON|CONVERTIBLE|SUV|CUV|CROSSOVER|MINIVAN|VAN|PICKUP|"
                        r"SUPERCREW|SUPERCAB|CREWMAX|(CREW|DOUBLE|QUAD|REGULAR|EXTENDED|KING|ACCESS) CAB|[2345]DR)\b")


def vin_years(vin: str, body: str | None = None) -> list[int]:
    """The model years position 10 can mean, oldest first.

    49 CFR 565.15, note to Table VII: for passenger cars, and MPVs and trucks of 10,000 lb GVWR or
    less, a digit in position 7 means the year code is in 1980 to 2009, a letter means 2010 to 2039.
    The VIN rules for that scope back it from both sides: 565.15(b) makes position 7 a letter, and
    the older alternative rules, 565.25(b), make it a digit. So inside that scope the year is one
    year. Outside it (motorcycles, trailers, buses, heavy trucks, or a body the certificate doesn't
    name), nothing fixes position 7, and the code is ambiguous: both years.
    """
    v = vin.upper()
    i = _YEAR_CODES.find(v[9]) if len(v) == 17 else -1
    if i < 0:
        return []
    if not LIGHT_BODY.search((body or "").upper()):
        return [1980 + i, 2010 + i]
    return [1980 + i] if v[6].isdigit() else [2010 + i]


def with_check_digit(vin16: str) -> str:
    """Take a VIN with '0' at position 9 and return it with the right check digit."""
    v = vin16.upper()
    return v[:8] + vin_check_digit(v) + v[9:]


LICENCE_RE = re.compile(r"^([A-Z])(\d{4})-?(\d{5})-?(\d{5})$")


def licence_findings(licence: str, surname: str, dob: str) -> list[dict]:
    """AGCO: first letter of last name; 9th and 10th digits are the birth year's last two; last two digits the birth day."""
    out: list[dict] = []
    m = LICENCE_RE.match(licence.strip().upper().replace(" ", ""))
    if not m:
        return [{"check": "licence_format", "severity": "error", "message": "Not the Ontario pattern: one letter and 14 digits (A1234-56789-01234)."}]
    letter = m.group(1)
    digits = m.group(2) + m.group(3) + m.group(4)
    if surname and letter != surname.strip()[0].upper():
        out.append({"check": "licence_surname", "severity": "warn", "message": f"Starts with {letter}, last name starts with {surname.strip()[0].upper()}. Some licences use the first name's letter; confirm."})
    try:
        y, _, d = dob.split("-")
    except ValueError:
        return out
    if digits[8:10] != y[2:]:
        out.append({"check": "licence_birth_year", "severity": "error", "message": f"Digits 9 and 10 are {digits[8:10]}; birth year {y} needs {y[2:]}."})
    if digits[12:14] != d:
        out.append({"check": "licence_birth_day", "severity": "error", "message": f"Last two digits are {digits[12:14]}; birth day needs {d}."})
    return out


# FSRA forms list, OPCF endorsements that attach to an OAP 1 owner's policy.
# The OEF forms on the same list belong to the garage policy (OAP 4).
FORMERLY_STANDARD_AB = [
    ("income_replacement", "Income replacement"),
    ("non_earner", "Non-earner"),
    ("caregiver", "Caregiver"),
    ("housekeeping", "Housekeeping and home maintenance"),
    ("lost_educational", "Lost educational expenses"),
    ("visitors", "Expenses of visitors"),
    ("personal_items", "Damage to personal items"),
    ("death", "Death"),
    ("funeral", "Funeral"),
]

COVERAGE_LINES = {
    "bodily_injury": "Bodily injury",
    "property_damage": "Property damage",
    "ab_standard": "Accident benefits (standard)",
    "increased_mrac": "Increased medical, rehab and attendant care",
    "optional_catastrophic": "Optional catastrophic impairment",
    "income_replacement": "Income replacement",
    "non_earner": "Non-earner",
    "caregiver": "Caregiver",
    "housekeeping": "Housekeeping and home maintenance",
    "lost_educational": "Lost educational expenses",
    "visitors": "Expenses of visitors",
    "personal_items": "Damage to personal items",
    "death": "Death",
    "funeral": "Funeral",
    "dependant_care": "Dependant care",
    "indexation": "Indexation",
    "uninsured_automobile": "Uninsured automobile",
    "dcpd": "Direct compensation, property damage",
    "specified_perils": "Specified perils",
    "comprehensive": "Comprehensive",
    "collision": "Collision or upset",
    "all_perils": "All perils",
}
