// PolicyMe's public list of what a car quote needs (policyme.com/car-insurance-quotes, saved in
// data/text/), filled from a checked certificate. The rows are the OAF 1 draft's own rows, regrouped
// under PolicyMe's six items, so the edits and checks are the same ones. A row the six items don't
// claim still shows if anything was flagged on it, so no finding is ever off screen.
import policyme from "../../data/policyme.json";
import { findingsFor } from "./checks";
import { oafSections, rowPaths, type Row } from "./oaf";
import type { CertRecord, Finding } from "./types";

export interface Ask { id: string; text: string; on_certificate: "full" | "part" | "none"; covers: string; elements: string[] }
export const POLICYME = policyme as {
  source: string; read: string; heading: string; asks: Ask[];
  driving_record: { heading: string; profile: string; updated: string; rows: { label: string; premium: string; vs: string }[] };
};
// The headline count, from the data: how many of PolicyMe's items a certificate starts, and how many it answers in full.
export const ON_CERT = POLICYME.asks.filter((a) => a.on_certificate !== "none").length;
export const IN_FULL = POLICYME.asks.filter((a) => a.on_certificate === "full").length;
export const CHIP: Record<Ask["on_certificate"], string> = { full: "On the certificate", part: "Partly on it", none: "Not on it" };
export const ASKS = POLICYME.asks.length;

export interface QuoteGroup { id: string; title: string; ask?: Ask; rows: Row[]; note?: string }

// Which OAF 1 draft rows belong to which of PolicyMe's items.
const HOME: Record<string, string> = { missing: "missing", s1: "people", s4: "people", s3: "vehicle", prior: "history", s2: "history",
  s5: "history", s6: "driving", s8: "coverage", prem: "coverage", rem: "remarks" };
// The vehicle rows PolicyMe's item names; the rest of section 3 shows only when something is flagged on it.
const VEHICLE_CORE = /^autos\[\d+\]\.(vin|model_year|model_body)$/;

export function quoteGroups(rec: CertRecord, findings: Finding[], asOf?: string, own = false): QuoteGroup[] {
  const flagged = (r: Row) => rowPaths(r).some((p) => findingsFor(p, findings).length > 0);
  const byAsk: Record<string, Row[]> = {};
  const notes: Record<string, string[]> = {};
  for (const s of oafSections(rec, findings, asOf, own)) {
    const home = HOME[s.id] ?? "coverage";
    const rows = s.id === "s3" ? s.rows.filter((r) => (r.path && VEHICLE_CORE.test(r.path)) || flagged(r)) : s.rows;
    (byAsk[home] ??= []).push(...rows);
    if (s.note && s.id !== "s4") (notes[home] ??= []).push(s.note);
  }
  const out: QuoteGroup[] = [];
  if (byAsk.missing?.length) out.push({ id: "missing", title: "Needs a person: not in the read", rows: byAsk.missing, note: notes.missing?.join(" ") });
  for (const ask of POLICYME.asks)
    out.push({ id: ask.id, title: ask.text, ask, rows: byAsk[ask.id] ?? [], note: notes[ask.id]?.join(" ") });
  if (byAsk.remarks?.length) out.push({ id: "remarks", title: "Also on the certificate: Remarks", rows: byAsk.remarks, note: notes.remarks?.join(" ") });
  return out;
}

// The rows in the order the read plays them, for the animation and the page highlight.
export const playOrder = (groups: QuoteGroup[]): Row[] => groups.flatMap((g) => g.rows);
