// Read and write a record value by the same path strings the checks use:
//   policy.insurer, autos[0].vin, premiums.autos[0].total, remarks,
//   coverages[auto=1,line=collision].deductible, endorsements[auto=1,form=OPCF 43].premium
import type { CertRecord } from "./types";

type Any = Record<string, unknown>;
const ROW = /^(coverages|endorsements|claims)\[auto=(\d+),(line|form|date)=([^\]]+)\]\.(\w+)$/;

function rowOf(rec: CertRecord, path: string): { row: Any; key: string } | null {
  const m = path.match(ROW);
  if (!m) return null;
  const rows = (rec as unknown as Any)[m[1]] as Any[];
  const row = rows.find((r) => r.auto === Number(m[2]) && String(r[m[3]]) === m[4]);
  return row ? { row, key: m[5] } : null;
}

function walk(rec: CertRecord, path: string): { parent: Any; key: string } | null {
  const parts = path.match(/[^.[\]]+|\[\d+\]/g);
  if (!parts) return null;
  let cur: unknown = rec;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    cur = p.startsWith("[") ? (cur as unknown[])[Number(p.slice(1, -1))] : (cur as Any)?.[p];
    if (cur === undefined || cur === null) return null;
  }
  return { parent: cur as Any, key: parts[parts.length - 1] };
}

export function getValue(rec: CertRecord, path: string): unknown {
  const r = rowOf(rec, path);
  if (r) return r.row[r.key];
  const w = walk(rec, path);
  if (!w) return undefined;
  const f = w.parent[w.key];
  return f && typeof f === "object" && "value" in (f as Any) ? (f as Any).value : f;
}

export function setValue(rec: CertRecord, path: string, value: unknown): CertRecord {
  const copy = structuredClone(rec);
  const r = rowOf(copy, path);
  if (r) {
    r.row[r.key] = value;
    return copy;
  }
  const w = walk(copy, path);
  if (!w) return copy;
  const f = w.parent[w.key];
  if (f && typeof f === "object" && "value" in (f as Any)) (f as Any).value = value;
  else w.parent[w.key] = value;
  return copy;
}

// What kind of input a path takes, from the field name.
export function kindOf(path: string): "money" | "int" | "date" | "text" | "bool" {
  const k = path.split(".").pop() ?? "";
  if (["limit", "deductible", "premium", "purchase_price", "total", "total_policy_premium"].includes(k)) return "money";
  if (["model_year", "annual_km", "commute_km", "age", "years_licensed", "conv_serious", "conv_major", "conv_minor"].includes(k)) return "int";
  if (["effective_date", "expiry_date", "date_prepared"].includes(k)) return "date";
  if (k === "selected") return "bool";
  return "text";
}

export type Parsed = { ok: true; value: unknown } | { ok: false; error: string };

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const realDate = (y: number, m: number, d: number): string | null => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
};

// A broker's typed value, checked before it is saved. Same rules as the certificate reader
// (pipeline/source.py): a value is read for certain or refused with the reason. Nothing is rounded,
// cut short or guessed, so a typo never lands in the record as a different value.
export function parseInput(path: string, raw: string): Parsed {
  const kind = kindOf(path);
  const t = raw.trim().replace(/\s+/g, " ");
  if (kind === "money" || kind === "int") {
    if (t === "") return { ok: true, value: null };
    const m = t.match(kind === "money" ? /^\$? ?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/ : /^(\d{1,3}(?:,\d{3})+|\d+)$/);
    if (!m) return { ok: false, error: kind === "money" ? "Enter an amount in dollars, like 58,700." : "Enter a whole number." };
    // Amounts are whole dollars here, like the certificate reader. Cents are refused, never rounded.
    if (m[2] !== undefined && !/^0+$/.test(m[2]))
      return { ok: false, error: `This draft holds whole dollars and won't round ${t}. Enter whole dollars and note the cents for the underwriter.` };
    return { ok: true, value: Number(m[1].replace(/,/g, "")) };
  }
  if (kind === "date") {
    const n = t.match(/^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/);
    const w = t.match(/^([A-Za-z]+) (\d{1,2}), (\d{4})$/);
    const iso = n ? realDate(+n[1], +n[3], +n[4])
      : w && MONTHS.includes(w[1].toLowerCase()) ? realDate(+w[3], MONTHS.indexOf(w[1].toLowerCase()) + 1, +w[2]) : null;
    if (!iso) return { ok: false, error: "Enter a real date as YYYY-MM-DD, YYYY/MM/DD or March 1, 2027, as the certificate prints it." };
    return { ok: true, value: iso };
  }
  if (kind === "bool") return { ok: true, value: t === "true" };
  return { ok: true, value: t };
}
