// Hand-written cases with answers worked out by eye. The parity vectors in checks.test.ts only show that
// this file and pipeline/checks.py agree; these show the TypeScript checks are right on their own.
import { describe, expect, it } from "vitest";
import index from "../../public/data/index.json";
import c01 from "../../public/data/C01.json";
import c07 from "../../public/data/C07.json";
import { ruleChecks, tableCheck, vinYears } from "./checks";
import { oafSections, rowPaths } from "./oaf";
import { setValue } from "./paths";
import type { CaseData, CertRecord, FormInfo } from "./types";

const forms: Record<string, FormInfo> = Object.fromEntries((index.forms as FormInfo[]).map((f) => [f.code, f]));
// C01 run 2 is a clean read: every value matches the answer key.
const base = (c01 as unknown as CaseData).runs[1].record;
const checks = (rec: CertRecord) => ruleChecks(rec, forms).map((f) => `${f.check} ${f.path}`);

describe("VIN model year (49 CFR 565.15, Table VII and its note)", () => {
  it("on a sedan, a digit in position 7 means 1980 to 2009", () => expect(vinYears("1HGCM82633A004352", "ACCORD EX 4DR SEDAN")).toEqual([2003]));
  it("with no body named, a letter in position 7 leaves both cycles", () => expect(vinYears("2T3H1RFVXNW184521")).toEqual([1992, 2022]));
  it("a correct 2003 VIN raises nothing (Codex 9)", () => {
    const rec = setValue(setValue(base, "autos[0].vin", "1HGCM82633A004352"), "autos[0].model_year", 2003);
    expect(checks(rec).filter((c) => c.startsWith("vin_"))).toEqual([]);
  });
  it("the same VIN with 2033 on the certificate is flagged", () => {
    const rec = setValue(setValue(base, "autos[0].vin", "1HGCM82633A004352"), "autos[0].model_year", 2033);
    expect(checks(rec)).toContain("vin_year autos[0].model_year");
  });
});

describe("dates (Codex 7)", () => {
  it("a bad expiry is an error on the expiry, not the effective date", () => {
    expect(checks(setValue(base, "policy.expiry_date", "zzz")).filter((c) => c.startsWith("policy_dates")))
      .toEqual(["policy_dates policy.expiry_date"]);
  });
  it("an impossible date is not a date", () =>
    expect(checks(setValue(base, "policy.expiry_date", "2027-02-30"))).toContain("policy_dates policy.expiry_date"));
  it("the new policy's start is never worked out from a bad expiry", () => {
    const eff = oafSections(setValue(base, "policy.expiry_date", "zzz")).find((s) => s.id === "s2")!.rows[0];
    expect(eff.display).toBe("Ask");
  });
});

describe("rules", () => {
  it("liability at the $200,000 minimum passes and a dollar under fails", () => {
    const at = setValue(base, "coverages[auto=1,line=bodily_injury].limit", 200_000);
    const under = setValue(base, "coverages[auto=1,line=bodily_injury].limit", 199_999);
    expect(checks(at)).not.toContain("liability_minimum coverages[auto=1,line=bodily_injury]");
    expect(checks(under)).toContain("liability_minimum coverages[auto=1,line=bodily_injury]");
  });
  it("DCPD opted out with Collision bought is a conflict", () =>
    expect(checks(setValue(base, "coverages[auto=1,line=dcpd].selected", false))).toContain("dcpd_collision coverages[auto=1,line=collision]"));
  it("a premium a dollar off the printed total is caught", () =>
    expect(checks(setValue(base, "coverages[auto=1,line=collision].premium", 499))).toContain("premium_sum_auto premiums.autos[0].total"));
  it("the clean read raises nothing", () => expect(checks(base)).toEqual([]));
});

describe("rating table by position", () => {
  const data = c07 as unknown as CaseData;
  const rec = data.runs[0].record;
  it("C07's three drivers match the table", () => expect(tableCheck(rec, data.table)).toEqual([]));
  it("moving driver 2 from Occasional to Principal is caught on both columns", () => {
    const moved = setValue(setValue(rec, "drivers[1].occasional", ""), "drivers[1].principal", "1");
    expect(tableCheck(moved, data.table).map((f) => f.path).sort()).toEqual(["drivers[1].occasional", "drivers[1].principal"]);
  });
});

describe("each editable amount has its own control (Codex 6)", () => {
  it("a bought coverage row edits limit, deductible and premium separately", () => {
    const row = oafSections(base).flatMap((s) => s.rows).find((r) => r.label === "Auto 1: Collision or upset")!;
    expect(row.edits!.map((e) => e.path)).toEqual([
      "coverages[auto=1,line=collision].limit", "coverages[auto=1,line=collision].deductible", "coverages[auto=1,line=collision].premium"]);
  });
  it("no row shows a value it can't edit, except derived rows", () => {
    for (const r of oafSections(base).flatMap((s) => s.rows))
      if (r.path && r.edits) expect(rowPaths(r).every((p) => p === r.path || r.edits!.some((e) => e.path === p))).toBe(true);
  });
});
