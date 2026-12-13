// The README and the Results page state numbers that must come from the data, never from memory.
import { describe, expect, it } from "vitest";
import readmeRaw from "../README.md?raw";
import index from "../public/data/index.json";
import { README_END, README_START, capital, certWord, readmeResults, stillWrong } from "./lib/facts";
import type { IndexData } from "./lib/types";

const idx = index as unknown as IndexData;
const readme = readmeRaw.replace(/\r\n/g, "\n");
const raw = import.meta.glob<{ record: { coverages: { line: string; limit: number | null }[] } }>(
  "../data/runs/C04-*.json", { eager: true, import: "default" });

describe("README", () => {
  it("has the Results section npm run readme writes from index.json", () => {
    const block = readme.slice(readme.indexOf(README_START) + README_START.length + 1, readme.indexOf(README_END) - 1);
    expect(block).toBe(readmeResults(idx));
  });
  it("states the source counts the data has", () => {
    expect(readme).toContain(`${idx.counts.elements} data elements`);
    expect(readme).toContain(`${idx.counts.forms} OPCF and OEF forms`);
    expect(readme).toContain(`same answers on ${idx.counts.vectors} cases`);
  });
  it("counts the certificates the data has, wherever it names them", () => {
    const word = certWord(idx);
    expect(word).toBe("nine");  // index.json lists nine cases; pipeline/tests/test_published_numbers.py ties that to data/cases
    for (const m of readme.matchAll(/\b(\w+) (?:made-up )?certificates\b/gi))
      if (/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)$/i.test(m[1])) expect(m[1].toLowerCase()).toBe(word);
    expect(readme).toContain(`all ${word} certificates`);
    expect(readme).toContain(`${capital(word)} certificates I wrote`);
  });
});

describe("still wrong in set B", () => {
  it("names the C04 runs whose saved record has no increased medical limit", () => {
    // Straight from the saved run files, not from the scored summary the sentence is built on.
    const blank = Object.entries(raw)
      .filter(([, r]) => r.record.coverages.find((c) => c.line === "increased_mrac")?.limit == null)
      .map(([f]) => Number(f.match(/-r(\d)\.json$/)![1])).sort();
    expect(blank.length).toBeGreaterThan(0);
    const named = blank.length === 1 ? `run ${blank[0]}` : `runs ${blank.slice(0, -1).join(", ")} and ${blank.at(-1)}`;
    expect(stillWrong(idx)).toContain(`C04 ${named} read the increased medical`);
  });
});
