// Known-answer tests for the round 2 Codex review (demo_review_codex_r2.md), findings 3 and 4, on the
// browser side. The record below is typed by hand, not taken from the exported runs, and the answers
// were worked out from the VINs and the typed inputs, not from the functions under test. Only the
// entry points are called: ruleChecks (what the panel runs) and parseInput (what the edit box runs).
import { describe, expect, it } from "vitest";
import { ruleChecks } from "./checks";
import { parseInput } from "./paths";
import type { CertRecord } from "./types";

const f = <T,>(value: T) => ({ value, quote: "", page: 1 });
function car(vin: string, year: number, body: string): CertRecord {
  return {
    policy: { insurer: f("Test Mutual"), policy_number: f("KA-100"), effective_date: f("2026-03-01"), expiry_date: f("2027-03-01"),
      date_prepared: f("2026-02-10"), broker: f("Test Brokers") },
    named_insured: { name: f("Jane Roe"), address: f("1 Main St") },
    autos: [{ auto: 1, model_year: f(year), make: f("Test"), model_body: f(body), vin: f(vin), purchase_price: f(null),
      annual_km: f(null), commute_km: f(null), lienholder: f(null) }],
    drivers: [], coverages: [], endorsements: [], claims: [],
    premiums: { autos: [], total_policy_premium: f(null) }, remarks: null,
  } as CertRecord;
}
const vinYear = (vin: string, year: number, body: string) =>
  ruleChecks(car(vin, year, body), {}).filter((x) => x.check === "vin_year").length;

describe("VIN year cycle, 49 CFR 565.15 note to Table VII (Codex 4)", () => {
  // 2T3H1RFVXNW184521: position 7 is R, a letter; position 10 is N, which is 1992 or 2022.
  it("a letter in position 7 on an SUV rules out 1992", () => expect(vinYear("2T3H1RFVXNW184521", 1992, "RAV4 LE 4DR SUV")).toBe(1));
  it("and allows 2022", () => expect(vinYear("2T3H1RFVXNW184521", 2022, "RAV4 LE 4DR SUV")).toBe(0));
  // 1HGCM82633A004352: position 7 is 2, a digit; position 10 is 3, which is 2003 or 2033.
  it("a digit in position 7 on a sedan means 2003, not 2033", () => {
    expect(vinYear("1HGCM82633A004352", 2003, "ACCORD EX 4DR SEDAN")).toBe(0);
    expect(vinYear("1HGCM82633A004352", 2033, "ACCORD EX 4DR SEDAN")).toBe(1);
  });
  it("outside the rule's scope both years stay open", () => expect(vinYear("2T3H1RFVXNW184521", 1992, "TOURING MOTORCYCLE")).toBe(0));
});

describe("broker amounts are whole dollars, never rounded (Codex 3)", () => {
  const ded = "coverages[auto=1,line=comprehensive].deductible";
  it("refuses cents with the reason", () => {
    const r = parseInput(ded, "500.50");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("won't round 500.50");
    expect(parseInput(ded, "$500.5").ok).toBe(false);
  });
  it("takes zero cents as the exact amount", () => expect(parseInput(ded, "$500.00")).toEqual({ ok: true, value: 500 }));
  it("takes commas only in groups of three", () => {
    expect(parseInput(ded, "$1,250")).toEqual({ ok: true, value: 1250 });
    expect(parseInput(ded, "1,25").ok).toBe(false);
  });
  it("refuses a fraction where a count goes", () => expect(parseInput("autos[0].annual_km", "12.5").ok).toBe(false));
});

describe("broker dates: every supported format, real dates only (Codex 7)", () => {
  const exp = "policy.expiry_date";
  it("reads the three formats a certificate prints", () => {
    expect(parseInput(exp, "2027-03-01")).toEqual({ ok: true, value: "2027-03-01" });
    expect(parseInput(exp, "2027/3/1")).toEqual({ ok: true, value: "2027-03-01" });
    expect(parseInput(exp, "March 1, 2027")).toEqual({ ok: true, value: "2027-03-01" });
  });
  it("refuses a format it doesn't know and a date that doesn't exist", () => {
    expect(parseInput(exp, "03/01/2027").ok).toBe(false);
    expect(parseInput(exp, "February 30, 2027").ok).toBe(false);
  });
});
