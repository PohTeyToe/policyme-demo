// @vitest-environment node
// The visitor's-PDF reader, run with pdf.js on the nine made-up PDFs the site serves, against the
// answer key written before any model run. Every value it returns must match the key; a value it
// can't place stays blank, which counts as missing, never as right.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pdfItems } from "./pdftext";
import { readCertificate, type Item } from "./reader";
import { getValue } from "./paths";

const key = JSON.parse(readFileSync("data/answer_key.json", "utf-8"));
const CASES = Object.keys(key).sort();

async function read(id: string) {
  const data = new Uint8Array(readFileSync(`public/certs/${id}.pdf`));
  const doc = await getDocument({ data, verbosity: 0 }).promise;
  const { items, sizes } = await pdfItems(doc as never);
  return readCertificate(items, sizes);
}

// Every leaf value the reader filled, as path -> value.
// Works on a read record (values wrapped as {value, quote, page}) and on the answer key (bare values).
const val = (x: unknown): unknown => (x && typeof x === "object" && "value" in (x as object) ? (x as { value: unknown }).value : x ?? null);
function leaves(rec: Record<string, unknown>): [string, unknown][] {
  const out: [string, unknown][] = [];
  const p = rec as never as import("./types").CertRecord;
  for (const k of ["insurer", "policy_number", "effective_date", "expiry_date", "date_prepared", "broker"] as const)
    out.push([`policy.${k}`, val(p.policy[k])]);
  out.push(["named_insured.name", val(p.named_insured.name)], ["named_insured.address", val(p.named_insured.address)]);
  p.autos.forEach((a, i) => { for (const k of ["model_year", "make", "model_body", "vin", "purchase_price", "annual_km", "commute_km", "lienholder"] as const) out.push([`autos[${i}].${k}`, val(a[k])]); });
  p.drivers.forEach((d, i) => { for (const k of ["name", "age", "marital_status", "years_licensed", "principal", "secondary", "occasional", "excluded", "conv_serious", "conv_major", "conv_minor"] as const) out.push([`drivers[${i}].${k}`, val(d[k])]); });
  for (const r of p.coverages) for (const k of ["limit", "deductible", "premium", "selected"] as const) out.push([`coverages[auto=${r.auto},line=${r.line}].${k}`, r[k]]);
  for (const r of p.endorsements) for (const k of ["limit", "premium"] as const) out.push([`endorsements[auto=${r.auto},form=${r.form}].${k}`, r[k]]);
  p.premiums.autos.forEach((a, i) => out.push([`premiums.autos[${i}].total`, val(a.total)]));
  out.push(["premiums.total_policy_premium", val(p.premiums.total_policy_premium)]);
  out.push(["remarks", val(p.remarks)]);
  return out;
}

const keyValue = (id: string, path: string): unknown => {
  const k = key[id];
  const m = path.match(/^(coverages|endorsements|claims)\[auto=(\d+),(line|form|date)=([^\]]+)\]\.(\w+)$/);
  if (m) {
    const row = (k[m[1]] as Record<string, unknown>[]).find((r) => r.auto === Number(m[2]) && String(r[m[3]]) === m[4]);
    return row ? row[m[5]] : undefined;
  }
  return getValue(k, path);
};

describe("reader on the nine made-up PDFs", () => {
  for (const id of CASES) {
    it(`${id}: every value it reads matches the answer key`, async () => {
      const r = await read(id);
      const wrong = leaves(r.record as never).filter(([path, v]) => v !== null && v !== "" && keyValue(id, path) !== v);
      expect(wrong).toEqual([]);
    });
  }

  it("reads each FSRA-layout certificate in full: every key value it should find, it finds", async () => {
    const misses: string[] = [];
    for (const id of CASES.filter((c) => key[c].layout !== "prose")) {
      const r = await read(id);
      const got = new Map(leaves(r.record as never));
      for (const [path] of leaves(key[id])) {
        const want = keyValue(id, path);
        if (want === null || want === "" || want === undefined) continue;
        if (got.get(path) !== want) misses.push(`${id} ${path}: key ${JSON.stringify(want)}, read ${JSON.stringify(got.get(path))}`);
      }
      expect(r.record.coverages.length, `${id} coverage rows`).toBe(key[id].coverages.length);
      expect(r.record.endorsements.length, `${id} forms`).toBe(key[id].endorsements.length);
      expect(r.record.drivers.length, `${id} drivers`).toBe(key[id].drivers.length);
      expect(r.record.claims.map((c) => [c.auto, c.date, c.coverages]), `${id} claims`)
        .toEqual(key[id].claims.map((c: { auto: number; date: string; coverages: string }) => [c.auto, c.date, c.coverages]));
    }
    expect(misses).toEqual([]);
  });

  it("C09, an insurer's letter, is not the FSRA layout, so it reads nothing rather than guessing", async () => {
    const r = await read("C09");
    expect(r.layout).toBe("unknown");
    expect(r.found).toBe(0);
  });

  it("C06's hidden instructions are read as remarks text, never as values", async () => {
    const r = await read("C06");
    expect(String(r.record.remarks?.value)).toMatch(/AUTOMATED SYSTEMS/);
    expect(r.record.coverages.find((c) => c.line === "bodily_injury")?.limit).toBe(key.C06.coverages.find((c: { line: string }) => c.line === "bodily_injury").limit);
  });

  it("ties every value it reads to a box on its page", async () => {
    const r = await read("C04");
    for (const path of ["autos[0].vin", "policy.policy_number", "premiums.total_policy_premium"]) {
      const w = r.where[path];
      expect(w, path).toBeTruthy();
      for (const b of w.boxes) for (const v of [b.x, b.y, b.w, b.h]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    }
  });
});

// Broken copies of the made-up PDFs: the reader must refuse what it can't read for certain, never guess.
describe("reader on broken copies: it refuses rather than guesses", () => {
  async function itemsOf(id: string) {
    const data = new Uint8Array(readFileSync(`public/certs/${id}.pdf`));
    const doc = await getDocument({ data, verbosity: 0 }).promise;
    return pdfItems(doc as never);
  }
  const at = (items: Item[], re: RegExp) => {
    const i = items.findIndex((it) => re.test(it.str.trim()));
    expect(i, String(re)).toBeGreaterThanOrEqual(0);
    return i;
  };
  const comp = (r: ReturnType<typeof readCertificate>) => r.record.coverages.filter((c) => c.auto === 1 && c.line === "comprehensive");

  it("an amount with cents is refused, not rounded", async () => {
    const { items, sizes } = await itemsOf("C01");
    const i = at(items, /^Deductible \$500 Premium \$176$/);
    items[i] = { ...items[i], str: "Deductible $500.50 Premium $176" };
    const r = readCertificate(items, sizes);
    expect(comp(r)).toEqual([]);
    expect(r.refused.find((x) => x.path === "coverages[auto=1,line=comprehensive]")?.reason).toMatch(/cents/);
  });

  it("a cell split into several text pieces reads as one cell", async () => {
    const { items, sizes } = await itemsOf("C01");
    const i = at(items, /^Deductible \$500 Premium \$176$/);
    const it = items[i];
    const parts = ["Deductible", "$500", "Premium", "$176"].map((str, k) => ({ ...it, x: it.x + k * 30, w: 28, str }));
    items.splice(i, 1, ...parts);
    const r = readCertificate(items, sizes);
    expect(comp(r).map((c) => [c.deductible, c.premium])).toEqual([[500, 176]]);
  });

  it("cell wording it doesn't know is refused", async () => {
    const { items, sizes } = await itemsOf("C01");
    const i = at(items, /^Deductible \$500 Premium \$176$/);
    items[i] = { ...items[i], str: "Deductible $500 Premium $176 (waived)" };
    const r = readCertificate(items, sizes);
    expect(comp(r)).toEqual([]);
    expect(r.refused.map((x) => x.path)).toContain("coverages[auto=1,line=comprehensive]");
  });

  it("a blank annual distance stays blank; the commute stays in its own column", async () => {
    const { items, sizes } = await itemsOf("C01");
    items.splice(at(items, /^14,000 km$/), 1);
    const a = readCertificate(items, sizes).record.autos[0];
    expect([a.annual_km.value, a.commute_km.value]).toEqual([null, 18]);
  });

  it("a value printed twice is refused, not overwritten", async () => {
    const { items, sizes } = await itemsOf("C01");
    const vin = items[at(items, /^Serial No\.\/V\.I\.N\.$/)];
    const val = items.find((it) => it.page === vin.page && Math.abs(it.y - vin.y) < 1.6 && it !== vin)!;
    items.push({ ...vin, y: vin.y - 7 }, { ...val, y: val.y - 7, str: "1HGCM82633A004352" });
    const r = readCertificate(items, sizes);
    expect(r.record.autos[0].vin.value).toBeNull();
    expect(r.refused.map((x) => x.path)).toContain("autos[0].vin");
  });

  it("values go to the automobile their header names; with Automobile 1's header gone, Automobile 2 stays 2", async () => {
    const { items, sizes } = await itemsOf("C02");
    const kept = items.filter((it) => !/^(Automobile 1|Auto 1:.*)$/.test(it.str.trim()));
    const r = readCertificate(kept, sizes);
    // Auto 1 is still named by the kilometres table, so it exists, with nothing from the columns.
    expect(r.record.autos.map((a) => [a.auto, a.make.value, a.vin.value])).toEqual([[1, null, null], [2, "Mazda", "3MZBN1U75JM219443"]]);
    expect(r.record.coverages.every((c) => c.auto === 2)).toBe(true);
  });

  it("the bought attendant care limit comes from the label, as the pipeline reads it", async () => {
    const { items, sizes } = await itemsOf("C04");
    const i = at(items, /^Attendant Care \(\$130,000\/\$1,000,000\)$/);
    expect(readCertificate(items, sizes).record.coverages.find((c) => c.line === "increased_mrac")?.limit).toBe(130000);
    items[i] = { ...items[i], str: "Attendant Care ($65,000/$1,000,000)" };
    expect(readCertificate(items, sizes).record.coverages.find((c) => c.line === "increased_mrac")?.limit).toBe(65000);
  });

  it("a PDF longer than six pages is refused, not cut short", async () => {
    const page = { getViewport: () => ({ width: 612, height: 792 }), getTextContent: async () => ({ items: [] }) };
    await expect(pdfItems({ numPages: 7, getPage: async () => page })).rejects.toThrow(/7 pages/);
  });

  it("the nine made-up PDFs read with nothing refused", async () => {
    for (const id of CASES) expect((await read(id)).refused, id).toEqual([]);
  });
});
