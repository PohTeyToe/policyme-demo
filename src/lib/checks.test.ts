import { describe, expect, it } from "vitest";
import vectors from "../../data/check_vectors.json";
import index from "../../public/data/index.json";
import { licenceFindings, ruleChecks, stateOf, tableCheck, vinCheckDigit, vinCheckOk, vinYears } from "./checks";
import type { CaseData, CertRecord, Finding, FormInfo, RatingTable } from "./types";

const forms: Record<string, FormInfo> = Object.fromEntries((index.forms as FormInfo[]).map((f) => [f.code, f]));

// These vectors prove the two implementations agree with each other, not that either is right.
// known.test.ts holds hand-written cases with known answers for that.
describe("TypeScript checks match the Python checks", () => {
  const vs = vectors as unknown as { name: string; record: CertRecord; table: RatingTable; expected: Finding[] }[];
  it("has vectors for every rule", () => {
    const seen = new Set(vs.flatMap((v) => v.expected.map((f) => f.check)));
    for (const c of ["vin_check_digit", "vin_format", "vin_year", "liability_minimum", "dcpd_collision", "all_perils_overlap",
      "endorsement_garage", "endorsement_unknown", "endorsement_title", "premium_sum_auto", "premium_sum_policy",
      "policy_expired", "expiring_soon", "policy_dates", "policy_term", "principal_driver", "excluded_without_28a",
      "remarks_instructions", "table_column"]) expect(seen.has(c), c).toBe(true);
  });
  it.each(vs.map((v) => [v.name, v] as const))("%s", (_name, v) => {
    const table = Object.fromEntries(Object.entries(v.table ?? {}).map(([k, x]) => [String(k), x])) as RatingTable;
    expect([...tableCheck(v.record, table), ...ruleChecks(v.record, forms)]).toEqual(v.expected);
  });
});

describe("the workbench shows the status the pipeline recorded", () => {
  // Shipped grounding plus the live table and rule checks must give each run the status Python
  // scored it with, so the certificate list and the open certificate never disagree.
  const files = import.meta.glob<CaseData>("../../public/data/C0*.json", { eager: true, import: "default" });
  for (const data of Object.values(files)) {
    for (const run of data.runs) {
      it(`${data.id} run ${run.run}`, () => {
        const f: Finding[] = [...run.grounding, ...tableCheck(run.record, data.table), ...ruleChecks(run.record, forms)];
        const status = f.some((x) => x.severity === "error") ? "conflict" : f.length ? "confirm" : "clean";
        const recorded = index.runs_b.find((r) => r.case === data.id && r.run === run.run)!.status;
        expect(status).toBe(recorded);
      });
    }
  }
});

describe("VIN", () => {
  it("matches NHTSA's worked example", () => {
    expect(vinCheckDigit("1M8GDM9A0KP042788")).toBe("X");
    expect(vinCheckOk("1M8GDM9AXKP042788")).toBe(true);
  });
  it("reads the model year code, both cycles when no body puts it in the position 7 rule's scope", () =>
    expect(vinYears("2T3H1RFV0NW184521")).toEqual([1992, 2022]));
});

describe("Ontario licence (AGCO)", () => {
  it("accepts a matching number", () => expect(licenceFindings("R1234-56789-20407", "Raman", "1992-04-07")).toEqual([]));
  it("flags birth year and day", () =>
    expect(licenceFindings("R1234-56781-20409", "Raman", "1992-04-07").map((f) => f.check)).toEqual(["licence_birth_year", "licence_birth_day"]));
  it("only warns on the letter", () =>
    expect(licenceFindings("P1234-56789-20407", "Raman", "1992-04-07").map((f) => f.severity)).toEqual(["warn"]));
});

describe("field state", () => {
  const f = (path: string, severity: "warn" | "error"): Finding => ({ check: "x", severity, path, message: "" });
  it("row findings reach the row's fields", () =>
    expect(stateOf("coverages[auto=1,line=collision].premium", [f("coverages[auto=1,line=collision]", "error")])).toBe("conflict"));
  it("error beats warning", () => expect(stateOf("autos[0].vin", [f("autos[0].vin", "warn"), f("autos[0].vin", "error")])).toBe("conflict"));
  it("unrelated findings don't leak", () => expect(stateOf("autos[1].vin", [f("autos[0].vin", "error")])).toBe("filled"));
});
