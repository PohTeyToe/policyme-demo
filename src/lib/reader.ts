// The in-browser reader for a visitor's own certificate. No model: it reads the PDF's text layer by
// position, following FSRA's certificate layout (AF-077E), and keeps the box each value came from.
// It fails closed, like the pipeline's cell reader (pipeline/source.py): a cell it can't read for certain
// (wording it doesn't know, an amount with cents, a value printed twice, a value outside every column)
// is refused with the reason and shows as "Could not verify", never as a value. Tested on the nine
// made-up PDFs against the answer key, and on broken copies of them (reader.test.ts).
import type { Auto, Box, CertRecord, CoverageRow, Driver, Field, Where } from "./types";

export interface Item { page: number; x: number; y: number; w: number; h: number; str: string }
export interface PageSize { page: number; width: number; height: number }
export interface Refused { path: string; page: number; reason: string }
export interface ReadResult { record: CertRecord; where: Record<string, Where>; found: number; layout: "fsra" | "unknown"; refused: Refused[] }

interface Row { page: number; y: number; items: Item[] }
interface Col { x: number; key: string }

const LINES: [RegExp, string][] = [
  [/^Bodily Injury/i, "bodily_injury"],
  [/^Property Damage/i, "property_damage"],
  [/^Accident Benefits/i, "ab_standard"],
  [/^Increased Medical/i, "increased_mrac"],
  [/^Optional Catastrophic/i, "optional_catastrophic"],
  [/^Income Replacement/i, "income_replacement"],
  [/^Non-Earner/i, "non_earner"],
  [/^Caregiver/i, "caregiver"],
  [/^Lost Educational/i, "lost_educational"],
  [/^Expenses of Visitors/i, "visitors"],
  [/^Housekeeping/i, "housekeeping"],
  [/^Damage to Personal/i, "personal_items"],
  [/^Death/i, "death"],
  [/^Funeral/i, "funeral"],
  [/^Dependant Care/i, "dependant_care"],
  [/^Indexation/i, "indexation"],
  [/^Uninsured Automobile$/i, "uninsured_automobile"],
  [/^Direct Compensation/i, "dcpd"],
  [/^Specified Perils/i, "specified_perils"],
  [/^Comprehensive/i, "comprehensive"],
  [/^Collision or Upset/i, "collision"],
  [/^All Perils/i, "all_perils"],
];
const PHYSICAL = new Set(["dcpd", "specified_perils", "comprehensive", "collision", "all_perils"]);
const DRIVER_HEAD: Record<string, string> = {
  "No.": "no", "Driver Name": "name", Age: "age", "Marital Status": "marital_status", "Years Lic.": "years_licensed",
  Principal: "principal", Secondary: "secondary", Occasional: "occasional", Excluded: "excluded",
  Serious: "conv_serious", Major: "conv_major", Minor: "conv_minor",
};

// Amounts: whole dollars only. $176.00 reads as 176; $500.50 is refused, never rounded.
const A = String.raw`\$[\d,]+(?:\.\d\d)?`;
type Amount = { v: number } | { bad: string };
function amount(s: string | undefined): Amount | null {
  if (s === undefined) return null;
  const m = s.trim().match(/^\$([\d,]+)(?:\.(\d\d))?$/);
  if (!m || !/^\d{1,3}(,\d{3})*$|^\d+$/.test(m[1])) return { bad: `"${s}" is not an amount it can read` };
  if (m[2] && m[2] !== "00") return { bad: `${s} has cents; the draft holds whole dollars` };
  return { v: Number(m[1].replace(/,/g, "")) };
}
// The cell wordings the FSRA layout uses. Anything else is refused.
type Cell = { state: "bought" | "not" | "available"; limit?: string; deductible?: string; premium?: string };
const CELLS: [RegExp, (m: RegExpMatchArray) => Cell][] = [
  [/^\[ \]$/, () => ({ state: "available" })],
  [/^Not purchased\b.*$/i, () => ({ state: "not" })],
  [new RegExp(`^\\[X\\]$`), () => ({ state: "bought" })],
  [new RegExp(`^\\[X\\]\\s*(${A})$`), (m) => ({ state: "bought", premium: m[1] })],
  [new RegExp(`^\\[X\\]\\s*(?:up to\\s*)?(${A})(?:\\s*per week)?\\s+(${A})$`, "i"), (m) => ({ state: "bought", limit: m[1], premium: m[2] })],
  [new RegExp(`^As stated in Section \\d+ of Policy\\s+(${A})$`, "i"), (m) => ({ state: "bought", premium: m[1] })],
  [new RegExp(`^Deductible\\s+(${A})\\s+Premium\\s+(${A})$`, "i"), (m) => ({ state: "bought", deductible: m[1], premium: m[2] })],
  [new RegExp(`^(${A})$`), (m) => ({ state: "bought", premium: m[1] })],
];
const ymd = (s: string): string | null => {
  const m = s.trim().match(/^(\d{4})\/(\d{2})\/(\d{2})(?:\s+12:01 a\.m\.)?$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const text = (it: Item) => it.str.trim();

function rowsOf(items: Item[]): Row[] {
  const rows: Row[] = [];
  const sorted = [...items].filter((i) => i.str.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  for (const it of sorted) {
    const r = rows.find((x) => x.page === it.page && Math.abs(x.y - it.y) <= 1.6);
    if (r) r.items.push(it);
    else rows.push({ page: it.page, y: it.y, items: [it] });
  }
  for (const r of rows) r.items.sort((a, b) => a.x - b.x);
  return rows.sort((a, b) => a.page - b.page || b.y - a.y);
}
// Several items read as one cell: their words in order, their box from first to last.
function merge(items: Item[]): Item {
  const x = Math.min(...items.map((i) => i.x));
  const r = Math.max(...items.map((i) => i.x + i.w));
  return { page: items[0].page, x, y: items[0].y, w: r - x, h: Math.max(...items.map((i) => i.h)), str: items.map(text).join(" ") };
}
// Split a row into cells by column starts. A cell runs from its column's start (less a few points of
// slack) to the next column's start. Items left of every column come back under "".
function split(items: Item[], cols: Col[], slack = 3): Map<string, Item> {
  const sorted = [...cols].sort((a, b) => a.x - b.x);
  const groups = new Map<string, Item[]>();
  for (const it of items) {
    let key = "";
    for (const c of sorted) if (it.x >= c.x - slack) key = c.key;
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  return new Map([...groups].map(([k, v]) => [k, merge(v)]));
}

export function readCertificate(items: Item[], sizes: PageSize[]): ReadResult {
  const rows = rowsOf(items);
  const where: Record<string, Where> = {};
  const refused: Refused[] = [];
  const size = (p: number) => sizes.find((s) => s.page === p) ?? { page: p, width: 612, height: 792 };
  const boxOf = (it: Item): Box => {
    const s = size(it.page);
    return { x: it.x / s.width, y: 1 - (it.y + it.h) / s.height, w: it.w / s.width, h: (it.h * 1.25) / s.height };
  };
  const blank = <T,>(): Field<T | null> => ({ value: null, quote: null, page: null });
  const refuse = (path: string, reason: string, page: number) => {
    if (!refused.some((r) => r.path === path)) refused.push({ path, page, reason });
    delete where[path];
  };
  // Every value goes through here. A path set twice is refused, and the first value is taken back.
  const taken = new Set<string>();
  const put = (obj: object, key: string, path: string, value: unknown, it: Item) => {
    const o = obj as Record<string, unknown>;
    if (value === null || value === undefined || value === "") return;
    if (taken.has(path)) { o[key] = blank(); refuse(path, "it is printed twice and the reader won't pick one", it.page); return; }
    taken.add(path);
    if (refused.some((r) => r.path === path)) return;
    o[key] = { value, quote: it.str, page: it.page };
    where[path] = { page: it.page, boxes: [boxOf(it)], quote: it.str };
  };
  const putAmount = (obj: object, key: string, path: string, it: Item | undefined) => {
    if (!it) return;
    const a = amount(text(it));
    if (a && "bad" in a) refuse(path, a.bad, it.page);
    else if (a) put(obj, key, path, a.v, it);
  };

  // Labelled fields at the top: the cell under each label, bounded by the next label in its row.
  const under = (label: RegExp): Item | null => {
    for (let i = 0; i < rows.length - 1; i++) {
      const heads = rows[i].items;
      const head = heads.find((it) => label.test(text(it)));
      if (!head) continue;
      const next = rows[i + 1];
      if (next.page !== rows[i].page || rows[i].y - next.y > 24) return null;
      const cells = split(next.items, heads.map((h, k) => ({ x: h.x, key: String(k) })));
      return cells.get(String(heads.indexOf(head))) ?? null;
    }
    return null;
  };

  const titleRow = rows.findIndex((r) => r.items.some((it) => /^Certificate of Automobile Insurance \(Ontario\)$/i.test(text(it))));
  const layout = titleRow >= 0 ? "fsra" : "unknown";
  const rec: CertRecord = {
    policy: { insurer: blank(), policy_number: blank(), effective_date: blank(), expiry_date: blank(), date_prepared: blank(), broker: blank() },
    named_insured: { name: blank(), address: blank() },
    autos: [], drivers: [], coverages: [], endorsements: [], claims: [],
    premiums: { autos: [], total_policy_premium: blank() },
    remarks: null,
  };
  if (layout === "unknown") return { record: rec, where, found: 0, layout, refused };

  const t = rows[titleRow];
  const above = rows[titleRow - 1];
  const ins = above && above.page === t.page && above.y - t.y < 30 ? above.items.filter((it) => !/^MADE-UP/i.test(text(it))) : [];
  if (ins.length) put(rec.policy, "insurer", "policy.insurer", merge(ins).str, merge(ins));
  const top: [RegExp, keyof CertRecord["policy"], boolean][] = [
    [/^Policy Number$/i, "policy_number", false], [/^Policy Effective Date/i, "effective_date", true],
    [/^Policy Expiry Date/i, "expiry_date", true], [/^Date Prepared$/i, "date_prepared", true], [/^Broker\/Agent$/i, "broker", false],
  ];
  for (const [re, key, isDate] of top) {
    const it = under(re);
    if (!it) continue;
    const v = isDate ? ymd(text(it)) : text(it);
    if (isDate && !v) refuse(`policy.${key}`, `"${text(it)}" is not a date it can read`, it.page);
    else put(rec.policy, key, `policy.${key}`, v, it);
  }
  const ni = under(/^Named Insured and Primary Address$/i);
  if (ni) {
    const [name, ...rest] = text(ni).split(",");
    put(rec.named_insured, "name", "named_insured.name", name.trim(), ni);
    put(rec.named_insured, "address", "named_insured.address", rest.join(",").trim(), ni);
  }

  // Automobile columns: each header names its automobile ("Automobile 2", "Auto 2:"), so a value goes
  // to the automobile its header prints, never to a position in a list. A page with no header of its
  // own keeps the last one (coverages run onto page 2).
  let cols: Col[] = [];
  let section = "";
  const liability: Record<string, number | null> = {};
  const seenRows = new Set<string>();
  let tableCols: Col[] = [];
  const remarks: Item[] = [];
  const autoIdx = (n: number): number => {
    let i = rec.autos.findIndex((a) => a.auto === n);
    if (i < 0) {
      rec.autos.push({ auto: n, model_year: blank(), make: blank(), model_body: blank(), vin: blank(), purchase_price: blank(),
        annual_km: blank(), commute_km: blank(), lienholder: blank() } as Auto);
      rec.autos.sort((a, b) => a.auto - b.auto);
      i = rec.autos.findIndex((a) => a.auto === n);
    }
    return i;
  };
  // A row's cells by automobile number, and its label (the items left of every column).
  const autoCells = (row: Row): { label: string; cells: [number, Item][] } => {
    const parts = split(row.items, cols);
    const left = parts.get("");
    let label = left ? text(left) : "";
    const cells: [number, Item][] = [...parts].filter(([k]) => k).map(([k, v]) => [Number(k), v]);
    // A long label can swallow the first column's value ("Direct Compensation - Property Damage Deductible $0 Premium $233").
    // The spill belongs to Automobile 1, and only if that column's header was read.
    const spill = label.match(/^(.*?)\s+((?:Deductible|Premium|Not purchased|As stated|\[|\$).*)$/);
    if (spill && left && cols.length && !/^Optional &|^Uninsured Automobile,|^Supplementary|^Liability\b(?! Limit)/i.test(label)) {
      label = spill[1];
      if (cols.some((c) => c.key === "1") && !cells.some(([n]) => n === 1)) cells.unshift([1, { ...left, str: spill[2] }]);
    }
    return { label, cells };
  };
  const coverageRow = (row: Row, i: number) => {
    const { label, cells } = autoCells(row);
    if (/^Liability Limit/i.test(label)) {
      for (const [n, it] of cells) {
        const a = amount(text(it));
        const key = `limit:${n}`;
        if (seenRows.has(key) || !a || "bad" in a) { liability[n] = null; refuse(`coverages[auto=${n},line=bodily_injury].limit`, a && "bad" in a ? a.bad : "the liability limit is printed twice", it.page); }
        else liability[n] = a.v;
        seenRows.add(key);
      }
      return;
    }
    const line = LINES.find(([re]) => re.test(label))?.[1];
    if (!line) return;
    // The label can carry the bought limit on its second line: "Attendant Care ($130,000/$1,000,000)",
    // the same reading as pipeline/source.py.
    const nextRow = rows[i + 1];
    const labelMore = nextRow && nextRow.page === row.page && row.y - nextRow.y < 12 && split(nextRow.items, cols).size === 1
      ? text(merge(nextRow.items)) : "";
    const inLabel = `${label} ${labelMore}`.match(/\((\$[\d,]+)\/\$[\d,]+\)/);
    for (const [n, it] of cells) {
      const base = `coverages[auto=${n},line=${line}]`;
      const c = text(it);
      const hit = CELLS.map(([re, build]) => { const m = c.match(re); return m ? build(m) : null; }).find(Boolean);
      if (!hit) { refuse(base, `the cell reads "${c}", wording the reader doesn't know`, it.page); continue; }
      if (hit.state === "available" || (hit.state === "not" && line !== "dcpd")) continue;
      if (seenRows.has(base)) {
        rec.coverages = rec.coverages.filter((r) => !(r.auto === n && r.line === line));
        refuse(base, "this coverage is printed twice and the reader won't pick one", it.page);
        continue;
      }
      seenRows.add(base);
      const row: CoverageRow = { auto: n, line, selected: hit.state === "bought", limit: null, deductible: null, premium: null, quote: c, page: it.page };
      let bad: string | null = null;
      for (const k of ["limit", "deductible", "premium"] as const) {
        const a = amount(hit[k]);
        if (a && "bad" in a) bad = a.bad;
        else if (a) row[k] = a.v;
      }
      if (bad) { refuse(base, bad, it.page); continue; }
      if (hit.state === "bought" && (line === "bodily_injury" || line === "property_damage")) row.limit = liability[n] ?? null;
      if (hit.state === "bought" && row.limit === null && inLabel && line === "increased_mrac") row.limit = Number(inLabel[1].slice(1).replace(/,/g, ""));
      if (!PHYSICAL.has(line)) row.deductible = null;
      rec.coverages.push(row);
      where[base] = { page: it.page, boxes: [boxOf(it)], quote: c };
    }
  };

  for (let i = titleRow + 1; i < rows.length; i++) {
    const row = rows[i];
    const all = row.items.map(text).join(" ");
    if (/^MADE-UP|^Made-up sample/i.test(all)) continue;
    const heads = row.items.map((it) => [it, text(it).match(/^(?:Automobile|Auto)\s+(\d+)\b/)] as const).filter(([, m]) => m);
    if (heads.length && heads.length >= row.items.length - 1) {
      cols = heads.map(([it, m]) => ({ x: it.x, key: m![1] }));
      continue;
    }
    if (/^Described Automobiles$/i.test(all)) { section = "autos"; continue; }
    if (/^Insurance Coverages$/i.test(all)) { section = "coverages"; continue; }
    if (/^Policy Change Forms/i.test(all)) { section = "forms"; tableCols = []; continue; }
    if (/^Rating Information$/i.test(all)) { section = "drivers"; tableCols = []; continue; }
    if (/^Chargeable Claims/i.test(all)) { section = "claims"; tableCols = row.items.map((it, k) => ({ x: it.x, key: ["auto", "date", "coverages"][k] ?? `x${k}` })); continue; }
    if (/^Auto Kilometres Driven/i.test(all)) { section = "km"; tableCols = row.items.map((it, k) => ({ x: it.x, key: ["auto", "annual", "commute", "lien"][k] ?? `x${k}` })); continue; }
    if (/^Remarks$/i.test(all)) { section = "remarks"; continue; }
    if (/^This Certificate is proof|^You only have a particular coverage/i.test(all)) { section = "end"; continue; }

    if (section === "autos") {
      const { label, cells } = autoCells(row);
      for (const [n, it] of cells) {
        const a = rec.autos[autoIdx(n)];
        const p = `autos[${autoIdx(n)}]`;
        const s = text(it);
        if (/^Model Year and Make/i.test(label)) {
          const m = s.match(/^(\d{4})\s+(.+)$/);
          if (!m) { refuse(`${p}.model_year`, `"${s}" is not a year and make`, it.page); continue; }
          put(a, "model_year", `${p}.model_year`, Number(m[1]), it);
          put(a, "make", `${p}.make`, m[2], it);
        } else if (/^Model and Body Type/i.test(label)) put(a, "model_body", `${p}.model_body`, s, it);
        else if (/^Serial No/i.test(label)) put(a, "vin", `${p}.vin`, s.replace(/\s+/g, "").toUpperCase(), it);
        else if (/^Purchase Price/i.test(label)) putAmount(a, "purchase_price", `${p}.purchase_price`, it);
      }
    } else if (section === "coverages") {
      coverageRow(row, i);
    } else if (section === "forms") {
      if (/^Auto Form Name/i.test(all)) { tableCols = row.items.map((it) => ({ x: it.x, key: text(it).toLowerCase() })); continue; }
      if (/^Total Premium for each/i.test(all)) {
        for (const [n, it] of autoCells(row).cells) {
          const p = `premiums.autos[${rec.premiums.autos.length}].total`;
          const tot = { auto: n, total: blank<number>() };
          if (rec.premiums.autos.some((x) => x.auto === n)) { refuse(`premiums.autos[auto=${n}]`, "the total is printed twice", it.page); continue; }
          rec.premiums.autos.push(tot);
          putAmount(tot, "total", p, it);
        }
        continue;
      }
      if (/^Total Policy Premium/i.test(all)) {
        const rest = row.items.filter((it) => !/^Total Policy Premium/i.test(text(it)));
        if (rest.length) putAmount(rec.premiums, "total_policy_premium", "premiums.total_policy_premium", merge(rest));
        continue;
      }
      if (!tableCols.length || /^Premium\b/i.test(all) || /^None$/i.test(all)) continue;
      const c = split(row.items, tableCols);
      const auto = Number(c.get("auto") ? text(c.get("auto")!) : NaN);
      const form = c.get("form");
      if (!Number.isInteger(auto) || !form) continue;
      const path = `endorsements[auto=${auto},form=${text(form)}]`;
      if (rec.endorsements.some((e) => e.auto === auto && e.form === text(form))) {
        rec.endorsements = rec.endorsements.filter((e) => !(e.auto === auto && e.form === text(form)));
        refuse(path, "this form is printed twice", row.page);
        continue;
      }
      const lim = c.get("limit") ? amount(text(c.get("limit")!)) : null;
      const pr = c.get("premium") ? amount(text(c.get("premium")!)) : null;
      const bad = [lim, pr].find((x) => x && "bad" in x) as { bad: string } | undefined;
      if (bad) { refuse(path, bad.bad, row.page); continue; }
      const quote = row.items.map(text).join(" ");
      rec.endorsements.push({ auto, form: text(form), title: c.get("name") ? text(c.get("name")!) : "",
        limit: lim ? (lim as { v: number }).v : null, premium: pr ? (pr as { v: number }).v : null, quote, page: row.page });
      where[path] = { page: row.page, boxes: row.items.map(boxOf), quote };
    } else if (section === "drivers") {
      if (/^No\.\s/.test(all)) {
        // A header item can hold two labels ("Years Lic. Principal"); each label starts where its characters do.
        tableCols = [];
        for (const it of row.items) {
          const s = text(it);
          for (const [label, key] of Object.entries(DRIVER_HEAD)) {
            const at = s.indexOf(label);
            if (at >= 0 && (at === 0 || s[at - 1] === " ")) tableCols.push({ x: it.x + (it.w * at) / s.length, key });
          }
        }
        continue;
      }
      if (!tableCols.length) continue;
      // Header starts are estimated from character widths, so these cells get more slack.
      const c = split(row.items, tableCols, 8);
      const no = c.get("no");
      if (!no || !/^\d+$/.test(text(no))) continue;
      const n = Number(text(no));
      if (rec.drivers.some((d) => d.driver === n)) {
        rec.drivers = rec.drivers.filter((d) => d.driver !== n);
        refuse(`drivers[driver=${n}]`, "this driver is printed twice", row.page);
        continue;
      }
      const i2 = rec.drivers.length;
      const d = { driver: n, name: blank(), age: blank(), marital_status: blank(), years_licensed: blank(),
        principal: { value: "", quote: null, page: row.page }, secondary: { value: "", quote: null, page: row.page },
        occasional: { value: "", quote: null, page: row.page }, excluded: { value: "", quote: null, page: row.page },
        conv_serious: blank(), conv_major: blank(), conv_minor: blank() } as unknown as Driver;
      for (const [key, it] of c) {
        if (!key || key === "no") continue;
        const s = text(it);
        const p = `drivers[${i2}].${key}`;
        const numeric = ["age", "years_licensed", "conv_serious", "conv_major", "conv_minor"].includes(key);
        if (numeric && !/^\d+$/.test(s)) { refuse(p, `"${s}" is not a number`, it.page); continue; }
        if (["principal", "secondary", "occasional", "excluded"].includes(key) && !/^\d+(,\s*\d+)*$/.test(s)) { refuse(p, `"${s}" is not an automobile number`, it.page); continue; }
        put(d, key, p, numeric ? Number(s) : s, it);
      }
      rec.drivers.push(d);
    } else if (section === "claims") {
      if (/^None$/i.test(all)) continue;
      const c = split(row.items, tableCols);
      const auto = c.get("auto") ? Number(text(c.get("auto")!)) : NaN;
      const date = c.get("date") ? ymd(text(c.get("date")!)) : null;
      const cov = c.get("coverages") ? text(c.get("coverages")!) : "";
      const quote = row.items.map(text).join(" ");
      if (!Number.isInteger(auto) || !date || !cov) { refuse(`claims[row=${rec.claims.length + 1}]`, `the claim row reads "${quote}"`, row.page); continue; }
      rec.claims.push({ auto, date, coverages: cov, quote, page: row.page });
      where[`claims[auto=${auto},date=${date}]`] = { page: row.page, boxes: row.items.map(boxOf), quote };
    } else if (section === "km") {
      const c = split(row.items, tableCols);
      const n = c.get("auto") ? Number(text(c.get("auto")!)) : NaN;
      if (!Number.isInteger(n)) continue;
      const k = autoIdx(n);
      const a = rec.autos[k];
      for (const [key, field] of [["annual", "annual_km"], ["commute", "commute_km"]] as const) {
        const it = c.get(key);
        if (!it) continue;
        const m = text(it).match(/^([\d,]+) km$/);
        if (m) put(a, field, `autos[${k}].${field}`, Number(m[1].replace(/,/g, "")), it);
        else refuse(`autos[${k}].${field}`, `"${text(it)}" is not a distance`, it.page);
      }
      const lien = c.get("lien");
      if (lien && !/^None$/i.test(text(lien))) put(a, "lienholder", `autos[${k}].lienholder`, text(lien), lien);
    } else if (section === "remarks") {
      if (!/^None$/i.test(all)) remarks.push(...row.items);
    }
  }
  if (remarks.length) {
    const s = remarks.map(text).join(" ");
    rec.remarks = { value: s, quote: s, page: remarks[0].page };
    where.remarks = { page: remarks[0].page, boxes: remarks.map(boxOf), quote: s };
  }
  return { record: rec, where, found: Object.keys(where).length, layout, refused };
}
