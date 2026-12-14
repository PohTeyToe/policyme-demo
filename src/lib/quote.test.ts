// PolicyMe's list is quoted word for word from the saved copy of their page, the headline count comes
// from it, and every finding on every certificate and run has a row in the list view.
import { describe, expect, it } from "vitest";
import pageText from "../../data/text/policyme-car-insurance-quotes.txt?raw";
import elements from "../../data/fsra_certificate_elements.json";
import index from "../../public/data/index.json";
import { checkCase } from "../store";
import { findingsFor } from "./checks";
import { rowPaths } from "./oaf";
import { ASKS, ON_CERT, POLICYME, quoteGroups } from "./quote";
import type { CaseData, FormInfo } from "./types";

const cases = import.meta.glob<CaseData>("../../public/data/C0*.json", { eager: true, import: "default" });
const forms: Record<string, FormInfo> = Object.fromEntries((index.forms as FormInfo[]).map((f) => [f.code, f]));
const text = pageText.replace(/\r\n/g, "\n");

describe("PolicyMe's quote list", () => {
  it("quotes the heading and all six items exactly as their page prints them", () => {
    expect(text).toContain(POLICYME.heading);
    const after = text.slice(text.indexOf(POLICYME.heading));
    for (const a of POLICYME.asks) expect(after).toContain(`\n${a.text}\n`);
  });

  it("quotes their driving-record figures as printed, with the profile and date", () => {
    const d = POLICYME.driving_record;
    const block = text.slice(text.indexOf(d.heading), text.indexOf("What affects your car insurance quote?"));
    expect(block).toContain(d.profile);
    expect(block).toContain(`Last updated: ${d.updated}`);
    for (const r of d.rows) expect(block).toMatch(new RegExp(`${r.label}\\n${r.premium.replace("$", "\\$")}\\n${r.premium.replace("$", "\\$")}\\n${r.vs.replace("+", "\\+")}`));
  });

  it("ties each item the certificate carries to FSRA data elements that exist, and the headline counts them", () => {
    const ids = new Set((elements as { element: string }[]).map((e) => e.element));
    for (const a of POLICYME.asks) {
      expect(a.on_certificate === "none").toBe(a.elements.length === 0);
      for (const e of a.elements) expect(ids.has(e), `${a.id} element ${e}`).toBe(true);
    }
    expect([ON_CERT, ASKS]).toEqual([5, 6]);
    expect(POLICYME.asks.map((a) => a.on_certificate)).toEqual(["part", "none", "full", "part", "part", "full"]);
  });

  it("puts every finding on a row, on every certificate and run", () => {
    for (const data of Object.values(cases))
      for (const run of data.runs) {
        const c = checkCase(data, run.run, {}, forms);
        const shown = quoteGroups(c.record, c.findings).flatMap((g) => g.rows.flatMap(rowPaths));
        const lost = c.findings.filter((f) => !shown.some((p) => findingsFor(p, [f]).length > 0));
        expect(lost, `${data.id} run ${run.run}`).toEqual([]);
      }
  });
});
