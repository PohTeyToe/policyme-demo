// The broker views and input rules, on the real exported data and the Python-computed check vectors.
import { describe, expect, it } from "vitest";
import vectors from "../../data/check_vectors.json";
import { findingsFor } from "./checks";
import { oafSections, sameCoverageSpec } from "./oaf";
import { parseInput, setValue } from "./paths";
import { parseHash, routeHash } from "../route";
import type { CaseData, CertRecord, Finding } from "./types";

const cases = import.meta.glob<CaseData>("../../public/data/C0*.json", { eager: true, import: "default" });
const caseData = (id: string) => Object.values(cases).find((c) => c.id === id)!;

describe("no invisible findings", () => {
  // Every finding the Python checks raise, on every vector (each rule fires at least once), lands on a
  // row the broker can see in the OAF 1 draft. A finding with no row would raise the status count with
  // nothing on screen to explain it.
  const vs = vectors as unknown as { name: string; record: CertRecord; expected: Finding[] }[];
  it.each(vs.map((v) => [v.name, v] as const))("%s", (_n, v) => {
    const paths = oafSections(v.record, v.expected).flatMap((s) => s.rows.map((r) => r.path)).filter((p): p is string => !!p);
    for (const f of v.expected) expect(paths.some((p) => findingsFor(p, [f]).length > 0), `${f.check} at ${f.path}`).toBe(true);
  });
});

describe("no invisible grounding findings", () => {
  // The same for every shipped set B run, including rows the read left out (they get their own section).
  for (const data of Object.values(cases))
    for (const run of data.runs)
      it(`${data.id} run ${run.run}`, () => {
        const paths = oafSections(run.record, run.grounding).flatMap((s) => s.rows.map((r) => r.path)).filter((p): p is string => !!p);
        for (const f of run.grounding) expect(paths.some((p) => findingsFor(p, [f]).length > 0), `${f.check} at ${f.path}`).toBe(true);
      });
  it("a driver the read left out gets a row", () => {
    const rec = caseData("C07").runs[0].record;
    const f: Finding = { check: "missing", severity: "error", path: "drivers[driver=3]", message: "The certificate prints driver 3." };
    const rows = oafSections({ ...rec, drivers: rec.drivers.slice(0, 2) }, [f]).find((s) => s.id === "missing")!.rows;
    expect(rows.map((r) => [r.label, r.path])).toEqual([["Driver 3", "drivers[driver=3]"]]);
  });
});

describe("broker input", () => {
  it("takes a date the way the certificate prints it", () =>
    expect(parseInput("policy.expiry_date", "2027/03/05")).toEqual({ ok: true, value: "2027-03-05" }));
  it("refuses words and impossible dates", () => {
    expect(parseInput("policy.expiry_date", "next tuesday").ok).toBe(false);
    expect(parseInput("policy.expiry_date", "2027-02-30").ok).toBe(false);
  });
  it("refuses a money value that isn't a number, and allows a blank", () => {
    expect(parseInput("autos[0].purchase_price", "abc").ok).toBe(false);
    expect(parseInput("autos[0].purchase_price", "$58,700")).toEqual({ ok: true, value: 58700 });
    expect(parseInput("autos[0].purchase_price", "")).toEqual({ ok: true, value: null });
  });
});

describe("Same coverage on C03 (pre-reform)", () => {
  const spec = sameCoverageSpec(caseData("C03").runs[0].record);
  it("lists the income replacement increase as an optional benefit to carry", () => {
    expect(spec.carryAb.map((l) => [l.label, l.detail])).toContainEqual(["Income replacement", "up to $600 a week"]);
  });
  it("marks caregiver and housekeeping as catastrophic-only before July 2026", () => {
    const labels = spec.askAb.map((a) => a.label);
    expect(labels).toContain("Caregiver (catastrophic impairment only)");
    expect(labels).toContain("Housekeeping and home maintenance (catastrophic impairment only)");
    expect(labels).toContain("Income replacement");
  });
});

describe("new policy effective date", () => {
  const eff = (rec: CertRecord) => oafSections(rec).find((s) => s.id === "s2")!.rows[0];
  it("asks when the current policy runs for months yet", () => expect(eff(caseData("C04").runs[0].record).display).toBe("Ask"));
  it("starts when the current policy ends if that is soon", () => {
    const rec = setValue(caseData("C04").runs[0].record, "policy.expiry_date", "2027-01-10");
    expect(eff(rec).display).toBe("2027/01/10");
  });
  it("asks when the current policy has ended", () => expect(eff(caseData("C08").runs[0].record).display).toBe("Ask"));
});

describe("routes", () => {
  it("round-trips view, certificate, tab and run", () => {
    for (const h of ["#/C04", "#/C03/spec", "#/C02/log/run2", "#/C01/oaf/run3", "#/YOURS", "#/C03/oaf", "#/results", "#/how"])
      expect(routeHash(parseHash(h))).toBe(h);
  });
  it("falls back to C04 for a hash it doesn't know", () => expect(routeHash(parseHash("#/nope"))).toBe("#/C04"));
});
