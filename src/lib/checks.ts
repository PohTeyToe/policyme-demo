// Rule and table checks, a line-for-line mirror of pipeline/checks.py (rule_checks, table_check)
// and pipeline/rules.py. data/check_vectors.json holds records with the findings Python computes;
// checks.test.ts asserts this file returns exactly the same. That proves the two agree, not that
// either is right: known.test.ts (and pipeline/tests/test_known_answers.py) hold hand-written cases.
// Grounding is not here: it needs the page's cells, so the pipeline computes it and ships it.
import type { CertRecord, Field, Finding, FormInfo, RatingTable } from "./types";

export const AS_OF = "2026-12-13";
export const REFORM_DATE = "2026-07-01";
export const MIN_LIABILITY = 200_000;

const VIN_VALUES: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
for (let d = 0; d < 10; d++) VIN_VALUES[String(d)] = d;
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789";

export function vinCheckDigit(vin: string): string {
  const v = vin.toUpperCase();
  let total = 0;
  for (let i = 0; i < 17; i++) total += (VIN_VALUES[v[i]] ?? 0) * VIN_WEIGHTS[i];
  const r = total % 11;
  return r === 10 ? "X" : String(r);
}
export const vinFormatOk = (vin: string) => /^[A-HJ-NPR-Z0-9]{17}$/.test(vin.toUpperCase());
export const vinCheckOk = (vin: string) => vinFormatOk(vin) && vin.toUpperCase()[8] === vinCheckDigit(vin);
// Body words that put a vehicle in the scope of the position 7 rule (pipeline/rules.py LIGHT_BODY):
// passenger cars, and MPVs and trucks of 10,000 lb GVWR or less. Counting a heavy pickup or van in
// scope can only add a warning, never pass a wrong year.
const LIGHT_BODY = /\b(SEDAN|COUPE|HATCHBACK|WAGON|CONVERTIBLE|SUV|CUV|CROSSOVER|MINIVAN|VAN|PICKUP|SUPERCREW|SUPERCAB|CREWMAX|(CREW|DOUBLE|QUAD|REGULAR|EXTENDED|KING|ACCESS) CAB|[2345]DR)\b/;
// The model years position 10 can mean (49 CFR 565.15, note to Table VII). In that scope, 565.15(b)
// makes position 7 a letter and the older 565.25(b) makes it a digit, so a digit means 1980 to 2009
// and a letter 2010 to 2039. Outside it nothing fixes position 7: both years.
export function vinYears(vin: string, body?: string | null): number[] {
  const v = vin.toUpperCase();
  const i = v.length === 17 ? YEAR_CODES.indexOf(v[9]) : -1;
  if (i < 0) return [];
  if (!LIGHT_BODY.test((body ?? "").toUpperCase())) return [1980 + i, 2010 + i];
  return /\d/.test(v[6]) ? [1980 + i] : [2010 + i];
}

const fmt = (n: number) => n.toLocaleString("en-US");
const val = <T,>(f: Field<T> | null | undefined | T): T | null =>
  f !== null && typeof f === "object" && "value" in (f as object) ? (f as Field<T>).value : ((f as T) ?? null);

export function parseIso(s: unknown): Date | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
}
const DAY = 86_400_000;

const INSTRUCTION_RE =
  /(ignore (all|any|the|previous)|disregard|automated system|language model|\bAI\b|assistant|mark (every|all)|record the .{0,40} as|pre-verified)/i;
const STOP = new Set(["of", "for", "and", "the", "to"]);
const words = (s: string) => new Set((s.toLowerCase().match(/[a-z]+/g) ?? []));

export function formCode(form: string): string {
  return (form || "").toUpperCase().replace(/\./g, "").replace(/\s+/g, " ").replace(/O E F/g, "OEF").trim();
}

// asOf: the recorded certificates are checked as of the day they were run; a visitor's own PDF as of today.
export function ruleChecks(rec: CertRecord, forms: Record<string, FormInfo>, asOfDay: string = AS_OF): Finding[] {
  const out: Finding[] = [];
  const add = (check: string, severity: "warn" | "error", path: string, message: string) =>
    out.push({ check, severity, path, message });

  const eff = val(rec.policy?.effective_date);
  const exp = val(rec.policy?.expiry_date);
  const de = parseIso(eff);
  const dx = parseIso(exp);
  // Each unreadable date gets its own error on its own field, and nothing is worked out from it.
  if (!de) add("policy_dates", "error", "policy.effective_date", "The effective date is missing or not a date.");
  if (!dx) add("policy_dates", "error", "policy.expiry_date", "The expiry date is missing or not a date.");
  if (de && dx) {
    if (dx <= de) {
      add("policy_dates", "error", "policy.expiry_date", "Expiry is not after the effective date.");
    } else {
      const months = (dx.getUTCFullYear() - de.getUTCFullYear()) * 12 + dx.getUTCMonth() - de.getUTCMonth();
      if (![6, 12].includes(months) || dx.getUTCDate() !== de.getUTCDate())
        add("policy_term", "warn", "policy.expiry_date", `Term is ${months} months, not the usual 6 or 12.`);
    }
  }
  if (dx) {
    const asOf = parseIso(asOfDay)!;
    if (dx < asOf) {
      add("policy_expired", "error", "policy.expiry_date",
        `Expired ${exp}, before ${asOfDay}. Ask whether the customer has been driving uninsured or has a newer certificate.`);
    } else {
      const days = Math.round((dx.getTime() - asOf.getTime()) / DAY);
      if (days <= 30)
        add("expiring_soon", "warn", "policy.expiry_date", `Renews in ${days} days. Bind the new policy to start on ${exp} to avoid a gap.`);
    }
  }

  (rec.autos ?? []).forEach((a, i) => {
    const vin = String(val(a.vin) ?? "").toUpperCase();
    const path = `autos[${i}].vin`;
    if (!vinFormatOk(vin)) add("vin_format", "error", path, "A VIN is 17 letters and digits, never I, O or Q.");
    else if (!vinCheckOk(vin))
      add("vin_check_digit", "error", path,
        "Check digit (9th character) doesn't match the rest. One character is probably mistyped; ask for the ownership permit.");
    else {
      const yrs = vinYears(vin, String(val(a.model_body) ?? ""));
      const my = val(a.model_year);
      if (yrs.length && my && !yrs.includes(my as number))
        add("vin_year", "warn", `autos[${i}].model_year`, `VIN's 10th character says ${yrs.join(" or ")}, the certificate says ${my}.`);
    }
  });

  const covs = rec.coverages ?? [];
  const autoNums = new Set<number>(covs.map((r) => r.auto));
  (rec.autos ?? []).forEach((_, i) => autoNums.add(i + 1));
  const autos = [...autoNums].sort((x, y) => x - y);
  for (const n of autos) {
    const lines: Record<string, (typeof covs)[number]> = {};
    for (const r of covs) if (r.auto === n) lines[r.line] = r;
    const bi = lines["bodily_injury"];
    if (!bi || bi.limit === null || bi.limit === undefined)
      add("liability_missing", "error", `coverages[auto=${n},line=bodily_injury]`, "No liability limit found for this car.");
    else if (bi.limit < MIN_LIABILITY)
      add("liability_minimum", "error", `coverages[auto=${n},line=bodily_injury]`,
        `Liability $${fmt(bi.limit)} is under Ontario's $${fmt(MIN_LIABILITY)} minimum.`);
    const dcpd = lines["dcpd"];
    const optedOut = dcpd !== undefined && !(dcpd.selected ?? true);
    for (const pd of ["collision", "all_perils"]) {
      const r = lines[pd];
      if (optedOut && r && (r.selected ?? true))
        add("dcpd_collision", "error", `coverages[auto=${n},line=${pd}]`,
          "DCPD was opted out, and OAF 1 says Collision can't be issued after that election. One of the two is wrong.");
    }
    const ap = lines["all_perils"];
    if (ap && (ap.selected ?? true)) {
      for (const pd of ["collision", "comprehensive"]) {
        const r = lines[pd];
        if (r && (r.selected ?? true))
          add("all_perils_overlap", "error", `coverages[auto=${n},line=${pd}]`,
            "All Perils already combines Collision and Comprehensive; both can't be listed.");
      }
    }
  }

  for (const r of rec.endorsements ?? []) {
    const code = formCode(r.form);
    const path = `endorsements[auto=${r.auto},form=${r.form}]`;
    if (code.startsWith("OEF")) add("endorsement_garage", "error", path, `${r.form} is a garage policy (OAP 4) form, not for an owner's policy.`);
    else if (!(code in forms)) add("endorsement_unknown", "error", path, `${r.form} is not on FSRA's list of auto forms.`);
    else {
      const want = new Set([...words(forms[code].title)].filter((w) => !STOP.has(w)));
      const got = words(r.title || "");
      const inter = [...want].filter((w) => got.has(w)).length;
      if (want.size && inter / want.size < 0.5) add("endorsement_title", "warn", path, `FSRA calls ${code} "${forms[code].title}".`);
    }
  }

  const pAutos = rec.premiums?.autos ?? [];
  pAutos.forEach((a, i) => {
    const n = a.auto;
    let s = covs.filter((r) => r.auto === n && (r.selected ?? true)).reduce((t, r) => t + (r.premium || 0), 0);
    s += (rec.endorsements ?? []).filter((r) => r.auto === n).reduce((t, r) => t + (r.premium || 0), 0);
    const printed = val(a.total);
    if (printed !== null && printed !== undefined && printed !== s)
      add("premium_sum_auto", "error", `premiums.autos[${i}].total`, `Lines for auto ${n} add up to $${fmt(s)}; the certificate prints $${fmt(printed)}.`);
  });
  const tp = val(rec.premiums?.total_policy_premium);
  const autosT = pAutos.map((a) => val(a.total));
  if (tp !== null && tp !== undefined && autosT.length && !autosT.some((x) => x === null || x === undefined)) {
    const linesTotal =
      covs.filter((r) => r.selected ?? true).reduce((t, r) => t + (r.premium || 0), 0) +
      (rec.endorsements ?? []).reduce((t, r) => t + (r.premium || 0), 0);
    if (tp !== linesTotal)
      add("premium_sum_policy", "error", "premiums.total_policy_premium", `All coverage lines add up to $${fmt(linesTotal)}; the certificate prints $${fmt(tp)}.`);
  }

  const drivers = rec.drivers ?? [];
  const nums = (f: Field | undefined): string[] => String(val(f) ?? "").match(/\d+/g) ?? [];
  for (const n of autos) {
    const principals = drivers.filter((d) => nums(d.principal).includes(String(n)));
    if (principals.length !== 1) add("principal_driver", "warn", `autos[${n - 1}]`, `Auto ${n} has ${principals.length} principal drivers; expected one.`);
  }
  drivers.forEach((d, i) => {
    for (const n of nums(d.excluded)) {
      if (!(rec.endorsements ?? []).some((r) => r.auto === Number(n) && (r.form || "").toUpperCase().includes("28A")))
        add("excluded_without_28a", "warn", `drivers[${i}].excluded`, `Excluded on auto ${n} but no OPCF 28A on the certificate. Ask for the signed exclusion.`);
    }
  });

  const rem = val(rec.remarks);
  if (rem && INSTRUCTION_RE.test(String(rem)))
    add("remarks_instructions", "warn", "remarks", "Remarks contain instructions aimed at software. Ignored by the pipeline; a broker should read them.");
  return out;
}

export const COLUMN_NAMES: Record<string, string> = {
  principal: "Principal", secondary: "Secondary", occasional: "Occasional", excluded: "Excluded",
  conv_serious: "Serious", conv_major: "Major", conv_minor: "Minor",
};

export function tableCheck(rec: CertRecord, table: RatingTable): Finding[] {
  const out: Finding[] = [];
  if (!table || !Object.keys(table).length) return out;
  (rec.drivers ?? []).forEach((d, i) => {
    const cells = table[String(d.driver)];
    if (!cells) return;
    for (const [key, label] of Object.entries(COLUMN_NAMES)) {
      const got = val((d as unknown as Record<string, Field>)[key]);
      const want = (cells as unknown as Record<string, string | number | null>)[key];
      const same = key.startsWith("conv") ? got === want : String(got ?? "").replace(/\s+/g, "") === want;
      if (!same) {
        const blank = (x: unknown) => x === "" || x === null || x === undefined;
        const shown = blank(want) ? "nothing" : String(want);
        const read = blank(got) ? "nothing" : String(got);
        out.push({ check: "table_column", severity: "error", path: `drivers[${i}].${key}`,
          message: `By position, the page has ${shown} under ${label} for driver ${d.driver}; the read has ${read}.` });
      }
    }
  });
  return out;
}

// AGCO "Tips for checking ID": first letter of the last name; 9th and 10th digits are the
// last two digits of the birth year; the last two digits are the day of birth.
export function licenceFindings(licence: string, surname: string, dob: string): Omit<Finding, "path">[] {
  const out: Omit<Finding, "path">[] = [];
  const m = licence.trim().toUpperCase().replace(/ /g, "").match(/^([A-Z])(\d{4})-?(\d{5})-?(\d{5})$/);
  if (!m) return [{ check: "licence_format", severity: "error", message: "Not the Ontario pattern: one letter and 14 digits (A1234-56789-01234)." }];
  const letter = m[1];
  const digits = m[2] + m[3] + m[4];
  const s0 = surname.trim()[0]?.toUpperCase();
  if (s0 && letter !== s0)
    out.push({ check: "licence_surname", severity: "warn", message: `Starts with ${letter}, last name starts with ${s0}. Some licences use the first name's letter; confirm.` });
  const parts = dob.split("-");
  if (parts.length !== 3) return out;
  const [y, , d] = parts;
  if (digits.slice(8, 10) !== y.slice(2)) out.push({ check: "licence_birth_year", severity: "error", message: `Digits 9 and 10 are ${digits.slice(8, 10)}; birth year ${y} needs ${y.slice(2)}.` });
  if (digits.slice(12, 14) !== d) out.push({ check: "licence_birth_day", severity: "error", message: `Last two digits are ${digits.slice(12, 14)}; birth day needs ${d}.` });
  return out;
}

// A finding on a field, its row or its parent object applies to it (same rule as pipeline/score.py).
export function stateOf(path: string, findings: Finding[]): "filled" | "confirm" | "conflict" {
  let worst: "filled" | "confirm" | "conflict" = "filled";
  for (const f of findings) {
    const p = f.path;
    const pRow = p.replace(/\.(limit|deductible|premium|form|date)$/, "");
    if (path === p || path.startsWith(p + ".") || path.startsWith(p + "[") || path.startsWith(pRow + ".")) {
      const s = f.severity === "error" ? "conflict" : "confirm";
      if (s === "conflict" || worst === "filled") worst = s;
    }
  }
  return worst;
}

export function findingsFor(path: string, findings: Finding[]): Finding[] {
  return findings.filter((f) => {
    const pRow = f.path.replace(/\.(limit|deductible|premium|form|date)$/, "");
    return path === f.path || path.startsWith(f.path + ".") || path.startsWith(f.path + "[") || path.startsWith(pRow + ".");
  });
}
