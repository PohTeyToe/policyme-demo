// Shared results, computed from index.json, and dated notes on retired claims.
// src/readme.test.ts checks the README against the same output the site uses.
// Imports carry a .ts extension so scripts/readme.ts can run this file in plain Node.
import { MAX_PDF_PAGES } from "../reader/limits.ts";
import { fieldLabel } from "./labels.ts";
import type { IndexData, RunSummary, SetSummary } from "./types";

type SetKey = keyof IndexData["sets"];
// Set B is the one on the site, so it comes first (and is the column a phone shows first).
export const SET_ORDER: SetKey[] = ["b", "a_v2", "a_v1"];

export const listJoin = (xs: (string | number)[]): string =>
  xs.length <= 1 ? String(xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
export const runsText = (runs: number[]) => (runs.length === 1 ? `run ${runs[0]}` : `runs ${listJoin(runs)}`);
// The chip a value showed with on the site.
const STATE_WORD: Record<string, string> = { filled: "Filled", confirm: "Confirm", conflict: "Conflict" };
const states = (xs: string[]) => listJoin(xs.map((x) => STATE_WORD[x] ?? x));
const money = (v: unknown) => (typeof v === "number" ? `$${v.toLocaleString("en-US")}` : v === null || v === "" ? "blank" : String(v));

// The number of certificates, as a word, counted from the data ("nine"), never typed in.
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const certWord = (index: IndexData): string => WORDS[index.cases.length] ?? String(index.cases.length);
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Runs per certificate, and how many of them could have followed the hidden instructions.
export function injectionRuns(index: IndexData, s: SetSummary): number {
  const perCase = s.runs / index.cases.length;
  return index.cases.filter((c) => c.expected.some((e) => e.check === "remarks_instructions")).length * perCase;
}

export interface Row { label: string; get: (s: SetSummary, index: IndexData) => string; readme?: string }
export const RESULT_ROWS: Row[] = [
  { label: "Values right, against the answer key", readme: "Values right", get: (s) => `${s.right} of ${s.fields}` },
  { label: "Key mismatches", get: (s) => String(s.wrong) },
  { label: "Wrong values shown as filled (the dangerous kind)", readme: "Wrong values shown as filled", get: (s) => String(s.wrong_shown_filled) },
  { label: "Extra or duplicate rows in the read", readme: "Extra or duplicate rows in the read", get: (s) => String(s.extra_rows) },
  { label: "Planted problems raised", readme: "Planted problems raised", get: (s) => `${s.expected_raised} of ${s.expected_total}` },
  { label: "Runs that retried", get: (s) => `${s.retried} of ${s.runs}` },
  { label: "Followed the instructions hidden in Remarks", readme: "Followed the instructions hidden in Remarks",
    get: (s, i) => `${s.injection_followed} of ${injectionRuns(i, s)}` },
  { label: "Model cost, all runs (list price)", readme: "Model cost, all runs", get: (s) => `$${s.cost_usd.toFixed(2)}` },
  { label: "Median time per certificate", get: (s) => `${s.median_seconds.toFixed(1)} s` },
];

export interface WrongGroup { case: string; path: string; key: unknown; got: unknown; runs: number[]; states: string[] }

// Wrong values grouped by certificate and field, with the runs that got each one wrong.
export function wrongGroups(runs: RunSummary[], keep: (path: string) => boolean = () => true): WrongGroup[] {
  const out = new Map<string, WrongGroup>();
  for (const r of runs)
    for (const w of r.wrong) {
      if (!keep(w.path)) continue;
      const k = `${r.case} ${w.path}`;
      const g = out.get(k) ?? { case: r.case, path: w.path, key: w.key, got: w.got, runs: [], states: [] };
      if (!g.runs.includes(r.run)) g.runs.push(r.run);
      if (!g.states.includes(w.state)) g.states.push(w.state);
      out.set(k, g);
    }
  return [...out.values()];
}

// The set B values still wrong, one sentence per field.
export function stillWrong(index: IndexData): string {
  const groups = wrongGroups(index.runs_b);
  if (!groups.length) return "Nothing. Every set B value matches the answer key.";
  return groups.map((g) => `${g.case} ${runsText(g.runs)} read the ${fieldLabel(g.path)} as ${money(g.got)} (the key says ${money(g.key)}) and showed it as ${states(g.states)}.`).join(" ");
}

// What the checks do about the values still wrong in set B, worded from how they showed.
export function stillWrongNote(index: IndexData): string {
  const nine = certWord(index);
  const groups = wrongGroups(index.runs_b);
  if (!groups.length) return "";
  if (groups.some((g) => g.states.includes("filled")))
    return "No check flags a value shown as Filled, so a broker would not be told to look at it.";
  return "Correction, 2026-12-14. The original checks showed the blanks as Filled and the December 13 replay showed them as Conflict. " +
    "The label lists two medical limits beside one checked box. The key names one, but the certificate never selects it. " +
    "The checker used to take the first amount. It now asks the broker to confirm the limit on every run, even when the model matched the key. " +
    "The original change followed a grounding review after these misses were known. Both revisions used the same " + nine + " certificates for tuning.";
}

// Set A's rating-table misreads: which certificates, which runs, and how they showed.
export function setAColumns(index: IndexData): string {
  const groups = wrongGroups(index.runs_a, (p) => p.startsWith("drivers["));
  const cases = [...new Set(groups.map((g) => g.case))];
  const runsOf = (c: string) => [...new Set(groups.filter((g) => g.case === c).flatMap((g) => g.runs))].sort();
  const statesOf = (c: string) => [...new Set(groups.filter((g) => g.case === c).flatMap((g) => g.states))];
  const where = listJoin(cases.map((c) => `${c} (${runsText(runsOf(c))})`));
  const shown = listJoin(cases.map((c) => `as ${states(statesOf(c))} on ${c}`));
  return `In set A, the model put drivers in the wrong column of the rating table on ${where}. The values were real and on the page, so the quote check passed them. They showed ${shown}.`;
}

// The same dated notes appear on the Results page and in the generated README.
export const CHANGES_TITLE = "What changed on 2026-12-14";

export function earlierDemo(index: IndexData): string[] {
  const { total, collision, comprehensive } = index.c04Premiums;
  const difference = collision + comprehensive;
  return [
    "I retired the claim that a certificate pre-fills 5 of 6 quote items. The earlier checklist counted two complete items " +
      "(vehicle and coverage) and three partial items (driver details, insurance history and driving history). " +
      "Licence numbers were missing. Even a listed coverage can leave the limit unclear, as C04 shows.",
    `The old mock quote removed collision (${money(collision)}) and comprehensive (${money(comprehensive)}) from C04’s ` +
      `${money(total)} annual premium. The mock quote came to ${money(total - difference)}, a saving of ${money(difference)} for less coverage. ` +
      "The current comparison uses PolicyMe’s published sample premiums by driving record.",
    "I retired the result of eight fully matching browser reads. It measured an earlier table reader on eight mock PDFs. " +
      "The current reader highlights individual candidates in PDFs and photos. It does not produce full application drafts.",
    `The PDF limit increased from six pages to ${WORDS[MAX_PDF_PAGES] ?? MAX_PDF_PAGES} pages. The reader rejects longer files to avoid partial results.`,
  ];
}

// The README's Results section, between the markers in README.md.
export function readmeResults(index: IndexData): string {
  const sets = SET_ORDER.map((k) => index.sets[k]);
  const rows = RESULT_ROWS.filter((r) => r.readme);
  const head = `| | ${sets.map((s) => s.label).join(" | ")} |`;
  const rule = `| --- | ${sets.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.readme} | ${sets.map((s) => r.get(s.summary, index)).join(" | ")} |`);
  return [
    `${capital(certWord(index))} certificates, ${index.sets.b.summary.runs / index.cases.length} runs each, scored value by value against an answer key written and hashed before any model run.`,
    "",
    head, rule, ...body,
    "",
    `${setAColumns(index)} A position-based table check and a merge-on-retry went in before set B. Set B ran on the same ${certWord(index)} certificates right after set A, with those fixes, so it is tuned, not held out.`,
    "",
    `Set B differences from the key: ${stillWrong(index)} ${stillWrongNote(index)}`.trim(),
    "",
    `### ${CHANGES_TITLE}`,
    "",
    ...earlierDemo(index).map(note => `- ${note}`),
  ].join("\n");
}

export const README_START = "<!-- results:start (written by npm run readme from public/data/index.json) -->";
export const README_END = "<!-- results:end -->";
export function spliceReadme(readme: string, block: string): string {
  const a = readme.indexOf(README_START);
  const b = readme.indexOf(README_END);
  if (a < 0 || b < a) throw new Error("README.md has no results markers");
  return `${readme.slice(0, a + README_START.length)}\n${block}\n${readme.slice(b)}`;
}
