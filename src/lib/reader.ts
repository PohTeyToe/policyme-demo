// The in-browser reader for a visitor's own certificate. No model: it reads the PDF's text layer by
// position, following FSRA's 2026 certificate layout (AF-077E), and keeps the box each value came from.
// A value it can't place for certain stays blank; it never guesses. Tested on the nine made-up PDFs
// (reader.test.ts) against the answer key. Claude read those nine in the recorded runs; this reader is
// only for a PDF the visitor brings, where no model runs.
import type { Auto, Box, CertRecord, CoverageRow, Driver, EndorsementRow, Field, Where } from "./types";

export interface Item { page: number; x: number; y: number; w: number; h: number; str: string }
export interface PageSize { page: number; width: number; height: number }
export interface ReadResult { record: CertRecord; where: Record<string, Where>; found: number; layout: "fsra" | "unknown" }

interface Row { page: number; y: number; items: Item[] }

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
  [/^Uninsured Automobile(?!,)/i, "uninsured_automobile"],
  [/^Direct Compensation/i, "dcpd"],
  [/^Specified Perils/i, "specified_perils"],
  [/^Comprehensive/i, "comprehensive"],
  [/^Collision or Upset/i, "collision"],
  [/^All Perils/i, "all_perils"],
];
const PHYSICAL = new Set(["dcpd", "specified_perils", "comprehensive", "collision", "all_perils"]);
const DRIVER_COLS = ["no", "name", "age", "marital_status", "years_licensed", "principal", "secondary", "occasional", "excluded",
  "conv_serious", "conv_major", "conv_minor"] as const;
const DRIVER_HEAD: Record<string, (typeof DRIVER_COLS)[number]> = {
  "No.": "no", "Driver Name": "name", Age: "age", "Marital Status": "marital_status", "Years Lic.": "years_licensed",
  Principal: "principal", Secondary: "secondary", Occasional: "occasional", Excluded: "excluded",
  Serious: "conv_serious", Major: "conv_major", Minor: "conv_minor",
};

const money = (s: string): number | null => {
  const m = s.match(/^\$?([\d,]+)(?:\.00)?$/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
};
const dollars = (s: string): number[] => [...s.matchAll(/\$([\d,]+)(?:\.\d\d)?/g)].map((m) => Number(m[1].replace(/,/g, "")));
const ymd = (s: string): string | null => {
  const m = s.match(/\b(\d{4})\/(\d{2})\/(\d{2})\b/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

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

export function readCertificate(items: Item[], sizes: PageSize[]): ReadResult {
  const rows = rowsOf(items);
  const where: Record<string, Where> = {};
  const size = (p: number) => sizes.find((s) => s.page === p) ?? { page: p, width: 612, height: 792 };
  const boxOf = (it: Item): Box => {
    const s = size(it.page);
    return { x: it.x / s.width, y: 1 - (it.y + it.h) / s.height, w: it.w / s.width, h: (it.h * 1.25) / s.height };
  };
  let found = 0;
  const field = <T,>(path: string, value: T | null, it: Item | null): Field<T | null> => {
    if (value === null || value === undefined || value === "" || !it) return { value: null, quote: null, page: null } as Field<T | null>;
    where[path] = { page: it.page, boxes: [boxOf(it)], quote: it.str };
    found++;
    return { value, quote: it.str, page: it.page };
  };
  const blank = <T,>(): Field<T | null> => ({ value: null, quote: null, page: null });
  const text = (it: Item) => it.str.trim();

  // A value under a label: the next row down whose item starts at the label's x.
  const under = (label: RegExp): Item | null => {
    for (let i = 0; i < rows.length; i++) {
      const head = rows[i].items.find((it) => label.test(text(it)));
      if (!head) continue;
      for (let j = i + 1; j < rows.length && j <= i + 2; j++) {
        if (rows[j].page !== rows[i].page || rows[i].y - rows[j].y > 24) break;
        const it = rows[j].items.find((x) => Math.abs(x.x - head.x) <= 3);
        if (it) return it;
      }
      return null;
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

  if (layout === "fsra") {
    const t = rows[titleRow];
    const above = rows[titleRow - 1];
    const ins = above && above.page === t.page && above.y - t.y < 30 ? above.items.find((it) => !/^MADE-UP/i.test(text(it))) : undefined;
    rec.policy.insurer = field("policy.insurer", ins ? text(ins) : null, ins ?? null);
    const pn = under(/^Policy Number$/i);
    rec.policy.policy_number = field("policy.policy_number", pn ? text(pn) : null, pn);
    const eff = under(/^Policy Effective Date/i);
    rec.policy.effective_date = field("policy.effective_date", eff ? ymd(text(eff)) : null, eff);
    const exp = under(/^Policy Expiry Date/i);
    rec.policy.expiry_date = field("policy.expiry_date", exp ? ymd(text(exp)) : null, exp);
    const dp = under(/^Date Prepared$/i);
    rec.policy.date_prepared = field("policy.date_prepared", dp ? ymd(text(dp)) : null, dp);
    const br = under(/^Broker\/Agent$/i);
    rec.policy.broker = field("policy.broker", br ? text(br) : null, br);
    const ni = under(/^Named Insured and Primary Address$/i);
    if (ni) {
      const [name, ...rest] = text(ni).split(",");
      rec.named_insured.name = field("named_insured.name", name.trim() || null, ni);
      rec.named_insured.address = field("named_insured.address", rest.join(",").trim() || null, ni);
    }

    // Auto columns start where the "Automobile N" or "Auto N:" headers start; a page without its own
    // header keeps the last one seen (coverages run onto page 2).
    let cols: number[] = [];
    let section = "";
    let lastLimit: Record<number, { v: number; it: Item }> = {};
    const kmRows: Item[][] = [];
    const driverHead: { key: (typeof DRIVER_COLS)[number]; x: number }[] = [];
    const formHead: Record<string, number> = {};
    const remarks: Item[] = [];
    const autoOf = (it: Item) => {
      let n = 0;
      cols.forEach((x, i) => { if (it.x >= x - 2) n = i + 1; });
      return n;
    };
    const ensureAuto = (n: number): Auto => {
      let a = rec.autos.find((x) => x.auto === n);
      if (!a) {
        a = { auto: n, model_year: blank(), make: blank(), model_body: blank(), vin: blank(), purchase_price: blank(), annual_km: blank(),
          commute_km: blank(), lienholder: blank() } as Auto;
        rec.autos.push(a);
        rec.autos.sort((x, y) => x.auto - y.auto);
      }
      return a;
    };
    const ai = (n: number) => rec.autos.findIndex((a) => a.auto === n);

    for (const row of rows.slice(titleRow + 1)) {
      const first = row.items[0];
      const head = text(first);
      if (/^MADE-UP|^Made-up sample/i.test(head)) continue;
      const colHeads = row.items.filter((it) => /^(Automobile|Auto) \d\b/.test(text(it)));
      if (colHeads.length && colHeads.length === row.items.length - (row.items[0] === colHeads[0] ? 0 : 1)) {
        cols = colHeads.map((it) => it.x);
        continue;
      }
      if (/^Described Automobiles$/i.test(head)) { section = "autos"; continue; }
      if (/^Insurance Coverages$/i.test(head)) { section = "coverages"; continue; }
      if (/^Policy Change Forms/i.test(head)) { section = "forms"; continue; }
      if (/^Rating Information$/i.test(head)) { section = "drivers"; continue; }
      if (/^Chargeable Claims/i.test(head)) { section = "claims"; continue; }
      if (/^Auto$/i.test(head) && row.items.some((it) => /^Kilometres Driven/i.test(text(it)))) { section = "km"; continue; }
      if (/^Remarks$/i.test(head)) { section = "remarks"; continue; }
      if (/^This Certificate is proof|^You only have a particular coverage/i.test(head)) { section = "end"; continue; }

      if (section === "autos") {
        const vals = row.items.slice(1);
        for (const it of vals) {
          const n = autoOf(it);
          if (!n) continue;
          const a = ensureAuto(n);
          const i = ai(n);
          const s = text(it);
          if (/^Model Year and Make/i.test(head)) {
            const m = s.match(/^(\d{4})\s+(.+)$/);
            if (m) { a.model_year = field(`autos[${i}].model_year`, Number(m[1]), it); a.make = field(`autos[${i}].make`, m[2], it); }
          } else if (/^Model and Body Type/i.test(head)) a.model_body = field(`autos[${i}].model_body`, s, it);
          else if (/^Serial No/i.test(head)) a.vin = field(`autos[${i}].vin`, s.replace(/\s+/g, "").toUpperCase(), it);
          else if (/^Purchase Price/i.test(head)) a.purchase_price = field(`autos[${i}].purchase_price`, money(s), it);
        }
      } else if (section === "coverages") {
        // The left label can swallow the first column's value ("Direct Compensation - Property Damage Deductible $0 Premium $233").
        let label = head;
        const cells: Item[] = row.items.slice(1);
        const merged = head.match(/^(.*?)\s+((?:Deductible|Premium|Not purchased|As stated|\[|\$).*)$/);
        if (merged && cols.length && !/^Optional &|^Uninsured Automobile,|^Supplementary/i.test(head)) {
          label = merged[1];
          cells.unshift({ ...first, x: cols[0], str: merged[2] });
        }
        if (/^Liability Limit/i.test(label)) {
          for (const it of cells) { const v = money(text(it)); const n = autoOf(it); if (v !== null && n) lastLimit[n] = { v, it }; }
          continue;
        }
        const line = LINES.find(([re]) => re.test(label))?.[1];
        if (!line) continue;
        for (const it of cells) {
          const n = autoOf(it);
          if (!n) continue;
          const s = text(it);
          if (/^\[\s\]$/.test(s)) continue;
          const base = `coverages[auto=${n},line=${line}]`;
          if (/Not purchased|declined|opted out/i.test(s)) {
            if (line === "dcpd") rec.coverages.push({ auto: n, line, selected: false, limit: null, deductible: null, premium: null, quote: s, page: it.page });
            if (line === "dcpd") { where[base] = { page: it.page, boxes: [boxOf(it)], quote: s }; found++; }
            continue;
          }
          const ded = s.match(/Deductible\s+\$([\d,]+)/i);
          const prem = s.match(/Premium\s+\$([\d,]+)/i);
          const all = dollars(s);
          let limit: number | null = null;
          let deductible = ded ? Number(ded[1].replace(/,/g, "")) : null;
          let premium = prem ? Number(prem[1].replace(/,/g, "")) : null;
          if (!ded && !prem) {
            if (/^\[X\]/i.test(s) || /As stated/i.test(s) || all.length) {
              premium = all.length ? all[all.length - 1] : null;
              if (all.length > 1) limit = all[0];
            }
          }
          if (line === "bodily_injury" || line === "property_damage") limit = lastLimit[n]?.v ?? null;
          if (line === "increased_mrac" && /^\[X\]/i.test(s) && limit === null) limit = 130000;
          if (!PHYSICAL.has(line)) deductible = null;
          const row: CoverageRow = { auto: n, line, selected: true, limit, deductible, premium, quote: s, page: it.page };
          rec.coverages.push(row);
          where[base] = { page: it.page, boxes: [boxOf(it)], quote: s };
          found++;
        }
      } else if (section === "forms") {
        if (/^Auto$/i.test(head) && row.items.some((it) => /^Form$/i.test(text(it)))) {
          for (const it of row.items) formHead[text(it).toLowerCase()] = it.x;
          continue;
        }
        if (/^Premium$/i.test(head) || /^None$/i.test(head)) continue;
        if (/^Total Premium for each/i.test(head)) {
          for (const it of row.items.slice(1)) {
            const n = autoOf(it); const v = money(text(it));
            if (n && v !== null) {
              const i = rec.premiums.autos.length;
              rec.premiums.autos.push({ auto: n, total: field(`premiums.autos[${i}].total`, v, it) });
            }
          }
          continue;
        }
        if (/^Total Policy Premium/i.test(head)) {
          const it = row.items[1];
          rec.premiums.total_policy_premium = field("premiums.total_policy_premium", it ? money(text(it)) : null, it ?? null);
          continue;
        }
        const col = (name: string) => row.items.find((it) => formHead[name] !== undefined && Math.abs(it.x - formHead[name]) <= 3);
        const auto = Number(text(first));
        const form = col("form");
        if (!Number.isInteger(auto) || !form) continue;
        const lim = col("limit");
        const pr = col("premium");
        const e: EndorsementRow = { auto, form: text(form), title: col("name") ? text(col("name")!) : "", limit: lim ? money(text(lim)) : null,
          premium: pr ? money(text(pr)) : null, quote: row.items.map(text).join(" "), page: row.page };
        rec.endorsements.push(e);
        where[`endorsements[auto=${auto},form=${e.form}]`] = { page: row.page, boxes: row.items.map(boxOf), quote: e.quote };
        found++;
      } else if (section === "drivers") {
        if (/^No\.$/i.test(head)) {
          driverHead.length = 0;
          // A header item can hold two labels ("Years Lic. Principal"); each label starts where its characters do.
          for (const it of row.items) {
            const s = text(it);
            for (const [label, key] of Object.entries(DRIVER_HEAD)) {
              const at = s.indexOf(label);
              if (at >= 0 && (at === 0 || s[at - 1] === " ")) driverHead.push({ key, x: it.x + (it.w * at) / s.length });
            }
          }
          continue;
        }
        if (!driverHead.length || !/^\d+$/.test(head)) continue;
        // Cells start where their column's label starts. Each value goes to the nearest column start, and a
        // value more than a few points from every start is left out, so an empty column stays empty.
        const cells: Partial<Record<(typeof DRIVER_COLS)[number], Item>> = {};
        for (const it of row.items) {
          const near = driverHead.reduce((b, h) => (Math.abs(h.x - it.x) < Math.abs(b.x - it.x) ? h : b));
          if (Math.abs(near.x - it.x) <= 6 && !cells[near.key]) cells[near.key] = it;
        }
        const i = rec.drivers.length;
        const p = (k: string) => `drivers[${i}].${k}`;
        const num = (k: (typeof DRIVER_COLS)[number]) => { const it = cells[k]; return it && /^\d+$/.test(text(it)) ? Number(text(it)) : null; };
        const str = (k: (typeof DRIVER_COLS)[number]) => (cells[k] ? text(cells[k]!) : "");
        const roleField = (k: "principal" | "secondary" | "occasional" | "excluded"): Field =>
          cells[k] ? field(p(k), str(k), cells[k]!) as Field : { value: "", quote: null, page: row.page };
        const convField = (k: "conv_serious" | "conv_major" | "conv_minor") =>
          cells[k] ? field(p(k), num(k), cells[k]!) : blank<number>();
        const d: Driver = {
          driver: Number(head),
          name: cells.name ? field(p("name"), str("name"), cells.name) as Field : blank(),
          age: cells.age ? field(p("age"), num("age"), cells.age) : blank(),
          marital_status: cells.marital_status ? field(p("marital_status"), str("marital_status"), cells.marital_status) as Field : blank(),
          years_licensed: cells.years_licensed ? field(p("years_licensed"), num("years_licensed"), cells.years_licensed) : blank(),
          principal: roleField("principal"), secondary: roleField("secondary"), occasional: roleField("occasional"), excluded: roleField("excluded"),
          conv_serious: convField("conv_serious"), conv_major: convField("conv_major"), conv_minor: convField("conv_minor"),
        };
        rec.drivers.push(d);
      } else if (section === "claims") {
        if (/^None$/i.test(head)) continue;
        const date = row.items.find((it) => ymd(text(it)));
        const auto = Number(head);
        if (!date || !Number.isInteger(auto)) continue;
        const cov = row.items.filter((it) => it !== first && it !== date).map(text).join(" ");
        const d = ymd(text(date))!;
        rec.claims.push({ auto, date: d, coverages: cov, quote: row.items.map(text).join(" "), page: row.page });
        where[`claims[auto=${auto},date=${d}]`] = { page: row.page, boxes: row.items.map(boxOf), quote: row.items.map(text).join(" ") };
        found++;
      } else if (section === "km") {
        if (/^\d+$/.test(head)) kmRows.push(row.items);
      } else if (section === "remarks") {
        if (!/^None$/i.test(head)) remarks.push(...row.items);
      }
    }
    for (const r of kmRows) {
      const n = Number(text(r[0]));
      const i = ai(n);
      if (i < 0) continue;
      const a = rec.autos[i];
      const km = r.filter((it) => /^[\d,]+ km$/.test(text(it)));
      if (km[0]) a.annual_km = field(`autos[${i}].annual_km`, Number(text(km[0]).replace(/[^\d]/g, "")), km[0]);
      if (km[1]) a.commute_km = field(`autos[${i}].commute_km`, Number(text(km[1]).replace(/[^\d]/g, "")), km[1]);
      const lien = r.slice(1).filter((it) => !km.includes(it)).map(text).join(" ");
      if (lien && !/^None$/i.test(lien)) a.lienholder = field(`autos[${i}].lienholder`, lien, r[r.length - 1]);
    }
    if (remarks.length) {
      const s = remarks.map(text).join(" ");
      rec.remarks = { value: s, quote: s, page: remarks[0].page };
      where.remarks = { page: remarks[0].page, boxes: remarks.map(boxOf), quote: s };
      found++;
    }
  }
  return { record: rec, where, found, layout };
}
