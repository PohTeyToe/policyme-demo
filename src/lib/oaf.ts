// From a checked certificate record to the three broker views: the OAF 1 draft, the
// same-coverage spec, and what to ask the customer. Section numbers follow FSRA's OAF 1, AF-068 (2026).
import { AS_OF, REFORM_DATE, findingsFor, parseIso } from "./checks";
import { LINE_LABEL } from "./labels";
import type { CertRecord, Finding } from "./types";

const OPTIONAL_AB = ["increased_mrac", "optional_catastrophic", "income_replacement", "non_earner", "caregiver", "housekeeping",
  "lost_educational", "visitors", "personal_items", "death", "funeral", "dependant_care", "indexation"];
// FSRA: from July 1, 2026 every accident benefit except medical, rehabilitation and attendant care is optional.
const FORMERLY_STANDARD = ["income_replacement", "non_earner", "caregiver", "housekeeping", "lost_educational", "visitors",
  "personal_items", "death", "funeral"];
// Before July 2026 these two were standard only after a catastrophic impairment (FSRA Q&A table).
const CATASTROPHIC_ONLY = ["caregiver", "housekeeping"];
const PHYSICAL = ["specified_perils", "comprehensive", "collision", "all_perils"];

export const money = (v: unknown) => (typeof v === "number" ? `$${v.toLocaleString("en-US")}` : "");
export const ymd = (v: unknown) => (typeof v === "string" ? v.replace(/-/g, "/") : "");

export interface Edit {
  label: string;
  path: string;
}
export interface Row {
  label: string;
  path?: string; // the value the row is about: selected, shown on the page, and the row's state
  display: string;
  derived?: string; // how a derived value was worked out
  edits?: Edit[]; // one control per value the broker can correct; none for a row they can't
}
// Every path a row covers, so a finding on any of its values reaches it.
export const rowPaths = (r: Row): string[] => [...new Set([...(r.path ? [r.path] : []), ...(r.edits ?? []).map((e) => e.path)])];
const one = (label: string, path: string): Edit[] => [{ label, path }];
export interface Section {
  id: string;
  title: string;
  rows: Row[];
  note?: string;
}

const v = (f: { value: unknown } | null | undefined) => (f ? f.value : null);

export function isPreReform(rec: CertRecord): boolean {
  const eff = v(rec.policy.effective_date);
  return typeof eff === "string" && eff < REFORM_DATE;
}

// The new policy's start. Right after the current one ends if that's soon; otherwise the customer decides,
// since switching earlier means cancelling mid-term.
const SOON_DAYS = 60;
function effectiveDate(exp: unknown, asOf: string): Row {
  const label = "Effective date";
  // Only a real date is used to work anything out; the expiry row carries the error for anything else.
  if (typeof exp !== "string" || !parseIso(exp))
    return { label, display: "Ask", derived: "The current expiry date isn't readable. Ask for the date cover is needed from." };
  if (exp < asOf) return { label, display: "Ask", derived: "The current policy has already ended. Ask for the date cover is needed from." };
  const days = Math.round((Date.parse(exp) - Date.parse(asOf)) / 86_400_000);
  if (days <= SOON_DAYS) return { label, display: ymd(exp), derived: `The current policy ends in ${days} days. Starting then leaves no gap.` };
  return { label, display: "Ask", derived: `The current policy runs to ${ymd(exp)}. Ask when the new one should start; starting sooner means cancelling the current one.` };
}

// findings: a driver role with a finding gets a row even when it's blank, so no conflict is left without one.
// own: the visitor's PDF or typed values, where an empty list means nothing was read, not that the certificate shows none.
export function oafSections(rec: CertRecord, findings: Finding[] = [], asOf: string = AS_OF, own = false): Section[] {
  const p = rec.policy;
  const s: Section[] = [];
  s.push({
    id: "s1", title: "1. Applicant",
    rows: [
      { label: "Name", path: "named_insured.name", display: String(v(rec.named_insured.name) ?? ""), edits: one("Name", "named_insured.name") },
      { label: "Primary address", path: "named_insured.address", display: String(v(rec.named_insured.address) ?? ""),
        edits: one("Primary address", "named_insured.address") },
    ],
  });
  s.push({
    id: "prior", title: "Most recent automobile insurance (OAF 1, section 4 questions)",
    rows: [
      { label: "Insurance company", path: "policy.insurer", display: String(v(p.insurer) ?? ""), edits: one("Insurance company", "policy.insurer") },
      { label: "Policy no.", path: "policy.policy_number", display: String(v(p.policy_number) ?? ""), edits: one("Policy number", "policy.policy_number") },
      { label: "Effective date", path: "policy.effective_date", display: ymd(v(p.effective_date)), edits: one("Effective date", "policy.effective_date") },
      { label: "Expiry date", path: "policy.expiry_date", display: ymd(v(p.expiry_date)), edits: one("Expiry date", "policy.expiry_date") },
    ],
  });
  s.push({ id: "s2", title: "2. Policy period", rows: [effectiveDate(v(p.expiry_date), asOf)] });
  s.push({
    id: "s3", title: "3. Described automobiles",
    rows: rec.autos.flatMap((a, i): Row[] => {
      const f = (label: string, key: string, display: string, editLabel: string): Row =>
        ({ label: `Auto ${a.auto}: ${label}`, path: `autos[${i}].${key}`, display, edits: one(editLabel, `autos[${i}].${key}`) });
      return [
        { label: `Auto ${a.auto}: year, make`, path: `autos[${i}].model_year`, display: `${v(a.model_year) ?? ""} ${v(a.make) ?? ""}`,
          edits: [{ label: "Model year", path: `autos[${i}].model_year` }, { label: "Make", path: `autos[${i}].make` }] },
        f("model, body", "model_body", String(v(a.model_body) ?? ""), "Model and body"),
        f("VIN", "vin", String(v(a.vin) ?? ""), "VIN"),
        f("purchase price", "purchase_price", money(v(a.purchase_price)), "Purchase price"),
        f("one-way commute", "commute_km", v(a.commute_km) !== null ? `${v(a.commute_km)} km` : "", "One-way commute (km)"),
        f("annual distance", "annual_km", v(a.annual_km) !== null ? `${Number(v(a.annual_km)).toLocaleString("en-US")} km` : "", "Annual distance (km)"),
        f("lienholder", "lienholder", String(v(a.lienholder) ?? "None"), "Lienholder"),
      ];
    }),
  });
  const asOfYear = Number(asOf.slice(0, 4));
  s.push({
    id: "s4", title: "4. Drivers",
    note: "Licence numbers and birth dates are never on a certificate. They're in Ask the customer.",
    rows: rec.drivers.flatMap((d, i) => {
      const flagged = (k: string) => findings.some((f) => f.path === `drivers[${i}].${k}`);
      const roles = (["principal", "secondary", "occasional", "excluded"] as const).filter((k) => v(d[k]) || flagged(k));
      const yl = v(d.years_licensed);
      return [
        { label: `Driver ${d.driver}: name`, path: `drivers[${i}].name`, display: String(v(d.name) ?? ""), edits: one("Name", `drivers[${i}].name`) },
        { label: `Driver ${d.driver}: marital status`, path: `drivers[${i}].marital_status`, display: String(v(d.marital_status) ?? ""),
          edits: one("Marital status", `drivers[${i}].marital_status`) },
        { label: `Driver ${d.driver}: first licensed`, path: `drivers[${i}].years_licensed`,
          display: typeof yl === "number" ? `about ${asOfYear - yl}` : "", derived: "Certificate gives years licensed; confirm the year and month.",
          edits: one("Years licensed", `drivers[${i}].years_licensed`) },
        ...roles.map((k) => ({ label: `Driver ${d.driver}: ${k}`, path: `drivers[${i}].${k}`, display: v(d[k]) ? `auto ${v(d[k])}` : "",
          edits: one(`${k[0].toUpperCase()}${k.slice(1)} on auto`, `drivers[${i}].${k}`) })),
        ...(roles.length ? [] : [{ label: `Driver ${d.driver}: assignment`, display: "None read" }]),
      ];
    }),
  });
  s.push({
    id: "s5", title: "5. Previous accidents and claims",
    note: "A certificate lists chargeable claims only. OAF 1 asks for every accident or claim in 6 years.",
    rows: rec.claims.length
      ? rec.claims.map((c) => ({ label: `Auto ${c.auto}: ${ymd(c.date)}`, path: `claims[auto=${c.auto},date=${c.date}].coverages`, display: c.coverages,
        edits: one("Coverage", `claims[auto=${c.auto},date=${c.date}].coverages`) }))
      : [{ label: "Chargeable claims", display: own ? "None read or typed" : "None on the certificate" }],
  });
  s.push({
    id: "s6", title: "6. Convictions",
    note: "A certificate shows counts only. OAF 1 asks for the date and details of each one in 3 years.",
    rows: rec.drivers.map((d, i) => ({
      label: `Driver ${d.driver}: serious / major / minor`, path: `drivers[${i}].conv_minor`,
      display: `${v(d.conv_serious) ?? "?"} / ${v(d.conv_major) ?? "?"} / ${v(d.conv_minor) ?? "?"}`,
      edits: [{ label: "Serious", path: `drivers[${i}].conv_serious` }, { label: "Major", path: `drivers[${i}].conv_major` },
        { label: "Minor", path: `drivers[${i}].conv_minor` }],
    })),
  });
  s.push({
    id: "s8", title: "8. Coverages applied for",
    note: isPreReform(rec) ? "This certificate predates July 1, 2026. See Same coverage before quoting accident benefits." : undefined,
    rows: rec.coverages.map((r): Row => {
      const base = `coverages[auto=${r.auto},line=${r.line}]`;
      const bits = [r.limit !== null ? `limit ${money(r.limit)}${r.line === "income_replacement" ? " a week" : ""}` : "",
        r.deductible !== null ? `deductible ${money(r.deductible)}` : "", r.premium !== null ? `premium ${money(r.premium)}` : ""].filter(Boolean);
      return {
        label: `Auto ${r.auto}: ${LINE_LABEL[r.line] ?? r.line}`,
        path: `${base}.${r.premium !== null ? "premium" : r.deductible !== null ? "deductible" : "limit"}`,
        display: r.selected ? bits.join(", ") || "included" : "Not purchased (written election)",
        // Each amount gets its own control, so a blank limit can be filled without touching the premium.
        edits: r.selected ? [{ label: r.line === "income_replacement" ? "Limit a week" : "Limit", path: `${base}.limit` },
          { label: "Deductible", path: `${base}.deductible` }, { label: "Premium", path: `${base}.premium` }] : [],
      };
    }).concat(rec.endorsements.map((e): Row => {
      const base = `endorsements[auto=${e.auto},form=${e.form}]`;
      return {
        label: `Auto ${e.auto}: ${e.form}`, path: `${base}.premium`,
        display: `${e.title}${e.limit !== null ? `, limit ${money(e.limit)}` : ""}, ${e.premium ? money(e.premium) : "no charge"}`,
        edits: [{ label: "Limit", path: `${base}.limit` }, { label: "Premium", path: `${base}.premium` }],
      };
    })),
  });
  s.push({
    id: "prem", title: "Current premium (for the comparison, not on OAF 1)",
    rows: [
      ...rec.premiums.autos.map((a, i) => ({ label: `Auto ${a.auto}: total`, path: `premiums.autos[${i}].total`, display: money(v(a.total)),
        edits: one("Total", `premiums.autos[${i}].total`) })),
      { label: "Total policy premium", path: "premiums.total_policy_premium", display: money(v(rec.premiums.total_policy_premium)),
        edits: one("Total policy premium", "premiums.total_policy_premium") },
    ],
  });
  if (rec.remarks && v(rec.remarks))
    s.push({
      id: "rem", title: "Remarks on the certificate",
      note: "Read as data. The pipeline never acts on what remarks say.",
      rows: [{ label: "Remarks", path: "remarks", display: String(v(rec.remarks)), edits: one("Remarks", "remarks") }],
    });
  // A finding with no value to sit on gets its own row here, so nothing is left without a row on screen:
  // a row the certificate prints but the read left out (a driver, a bought coverage, a form), or a part
  // of the certificate the reader could not read for certain (an empty table, a row it doesn't know).
  const shown = s.flatMap((x) => x.rows.flatMap(rowPaths));
  const orphans = findings.filter((f) => !shown.some((p) => findingsFor(p, [f]).length > 0));
  if (orphans.length)
    s.unshift({
      id: "missing", title: "Needs a person: not in the draft below",
      note: "The read has no row for these, or the reader couldn't read this part of the certificate for certain. Check the page; they can't be typed in here.",
      rows: orphans.map((f) => ({ label: missingLabel(f.path), path: f.path,
        display: f.check === "unverified" ? "Could not verify" : "Not in the read" })),
    });
  return s;
}

// "drivers[driver=2]" -> "Driver 2", "coverages[auto=1,line=collision]" -> "Auto 1: Collision or upset".
export function missingLabel(path: string): string {
  let m = path.match(/^(autos|drivers)\[(?:auto|driver)=(\d+)\]/);
  if (m) return `${m[1] === "autos" ? "Auto" : "Driver"} ${m[2]}`;
  m = path.match(/^coverages\[auto=(\d+),line=([^\]]+)\]/);
  if (m) return `Auto ${m[1]}: ${LINE_LABEL[m[2]] ?? m[2]}`;
  m = path.match(/^endorsements\[auto=(\d+),form=([^\]]+)\]/);
  if (m) return `Auto ${m[1]}: ${m[2]}`;
  m = path.match(/^claims\[auto=(\d+),date=([^\]]+)\]/);
  if (m) return `Auto ${m[1]}: claim on ${ymd(m[2])}`;
  m = path.match(/^premiums\.autos\[auto=(\d+)\]/);
  if (m) return `Auto ${m[1]}: total premium`;
  const SECTION: Record<string, string> = { certificate: "The certificate", autos: "Automobiles", drivers: "Drivers",
    coverages: "Coverages", endorsements: "Forms", claims: "Claims", premiums: "Premiums" };
  return SECTION[path] ?? path;
}

export interface SpecLine {
  label: string;
  detail: string;
  path?: string;
}
export interface Spec {
  preReform: boolean;
  autos: { auto: number; name: string; lines: SpecLine[] }[];
  carryAb: SpecLine[];
  askAb: { label: string; text: string }[];
  notOnPolicy: string[];
  currentPremium: number | null;
}

export function sameCoverageSpec(rec: CertRecord): Spec {
  const pre = isPreReform(rec);
  const autos = rec.autos.map((a) => {
    const rows = rec.coverages.filter((r) => r.auto === a.auto);
    const get = (line: string) => rows.find((r) => r.line === line);
    const lines: SpecLine[] = [];
    const bi = get("bodily_injury");
    if (bi) lines.push({ label: "Liability limit", detail: money(bi.limit), path: `coverages[auto=${a.auto},line=bodily_injury].limit` });
    const dcpd = get("dcpd");
    if (dcpd) lines.push({ label: LINE_LABEL.dcpd, detail: dcpd.selected ? `deductible ${money(dcpd.deductible)}` : "opted out in writing; confirm the customer still wants that", path: `coverages[auto=${a.auto},line=dcpd]${dcpd.selected ? ".deductible" : ".selected"}` });
    for (const line of PHYSICAL) {
      const r = get(line);
      if (r && r.selected) lines.push({ label: LINE_LABEL[line], detail: `deductible ${money(r.deductible)}`, path: `coverages[auto=${a.auto},line=${line}].deductible` });
    }
    if (!PHYSICAL.some((l) => get(l)?.selected)) lines.push({ label: "Loss or damage", detail: "none on the current policy" });
    for (const e of rec.endorsements.filter((x) => x.auto === a.auto))
      lines.push({ label: e.form, detail: e.title + (e.limit !== null ? `, limit ${money(e.limit)}` : ""), path: `endorsements[auto=${a.auto},form=${e.form}].premium` });
    return { auto: a.auto, name: `${v(a.model_year) ?? ""} ${v(a.make) ?? ""}`.trim(), lines };
  });
  const selected = (line: string) => rec.coverages.find((r) => r.line === line && r.selected);
  const describe = (line: string) => {
    const r = selected(line)!;
    if (line === "income_replacement" && r.limit) return `up to ${money(r.limit)} a week`;
    if (r.limit) return money(r.limit);
    return "as on the certificate";
  };
  const carryAb: SpecLine[] = [];
  const askAb: { label: string; text: string }[] = [];
  const notOnPolicy: string[] = [];
  // Optional benefits this policy bought on top of the standard ones, in either era.
  for (const line of OPTIONAL_AB) {
    const r = selected(line);
    if (r && (!pre || !FORMERLY_STANDARD.includes(line) || r.limit))
      carryAb.push({ label: LINE_LABEL[line], detail: describe(line), path: `coverages[auto=${r.auto},line=${line}].premium` });
    else if (!pre && !r) notOnPolicy.push(LINE_LABEL[line]);
  }
  if (pre)
    for (const line of FORMERLY_STANDARD)
      askAb.push({
        label: LINE_LABEL[line] + (CATASTROPHIC_ONLY.includes(line) ? " (catastrophic impairment only)" : ""),
        text: selected(line)?.limit ? `This policy also bought an increase, ${describe(line)}. It is listed below.` : "",
      });
  return { preReform: pre, autos, carryAb, askAb, notOnPolicy, currentPremium: (v(rec.premiums.total_policy_premium) as number | null) ?? null };
}

export interface AskItem {
  id: string;
  title: string;
  why: string;
  driver?: { index: number; driver: number; name: string };
  tone?: "urgent" | "normal";
}

export function askList(rec: CertRecord, findings: Finding[], permitVin?: string | null): AskItem[] {
  const items: AskItem[] = [];
  const has = (check: string) => findings.find((f) => f.check === check);
  const expired = has("policy_expired");
  if (expired) items.push({ id: "expired", title: "Is the customer insured right now?", why: expired.message, tone: "urgent" });
  const soon = has("expiring_soon");
  if (soon) items.push({ id: "soon", title: "Bind before the renewal date", why: soon.message, tone: "urgent" });
  if (findings.some((f) => f.check.startsWith("vin_")))
    items.push({ id: "vin", title: "A photo of the vehicle ownership permit", tone: "urgent",
      why: "The VIN on the certificate fails its check. The permit settles it." +
        (permitVin ? ` In this demo the made-up permit reads ${permitVin}. Enter that as the broker on the VIN line in the OAF 1 draft.` : "") });
  const ex = has("excluded_without_28a");
  if (ex) items.push({ id: "28a", title: "The signed driver exclusion", why: ex.message, tone: "urgent" });
  rec.drivers.forEach((d, i) => {
    if (d.excluded?.value) return; // an excluded driver isn't rated, but stays listed in section 4
    items.push({
      id: `lic-${i}`, title: `Driver ${d.driver}: licence number and date of birth`,
      why: "OAF 1 section 4 needs both. Checked here against the AGCO rules as you type.",
      driver: { index: i, driver: d.driver, name: String(d.name?.value ?? "") },
    });
  });
  items.push({ id: "use", title: "Percentage use of each car by each driver", why: "OAF 1 section 4 asks for it. A certificate only shows principal, occasional and excluded." });
  items.push({ id: "claims", title: "Every accident or claim in the last 6 years", why: "The certificate lists chargeable claims only (OAF 1 section 5)." });
  if (rec.drivers.some((d) => (Number(d.conv_serious?.value) || 0) + (Number(d.conv_major?.value) || 0) + (Number(d.conv_minor?.value) || 0) > 0))
    items.push({ id: "conv", title: "Date and details of each conviction", why: "The certificate shows counts only (OAF 1 section 6, last 3 years)." });
  items.push({ id: "decl", title: "The four declaration questions", why: "Licence suspended in 6 years; insurance cancelled in 3 years; a policy cancelled or claim denied for misrepresentation in 3 years; a fraud finding. OAF 1 asks each one." });
  items.push({ id: "veh", title: "Vehicle questions a certificate doesn't hold", why: "Purchase year and month, new or used, owned or leased, fuel, modifications, unrepaired damage, car pooling, and whether the applicant is the registered owner (OAF 1 section 3)." });
  if (isPreReform(rec)) items.push({ id: "ab", title: "Accident benefit choices, in writing", why: "This policy predates July 1, 2026. See Same coverage for each benefit to ask about." });
  return items;
}
