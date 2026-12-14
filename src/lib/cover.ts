// The first screen's numbers: what Gail's made-up certificate (C04) says each line of her cover costs,
// taken from the answer key, so a quote that leaves lines out can be priced honestly with her own prices.
import key from "../../data/answer_key.json";

interface KeyCoverage { line: string; limit: number | null; deductible: number | null; premium: number | null }
const c04 = (key as unknown as Record<string, {
  coverages: KeyCoverage[]; endorsements: { form: string; premium: number | null }[]; premiums: { total_policy_premium: number };
  named_insured: { name: string; address: string }; autos: { model_year: number; make: string; model_body: string }[];
}>).C04;

export interface Droppable { id: string; name: string; detail: string; premium: number }

const line = (id: string) => c04.coverages.find((c) => c.line === id)!;
const money = (n: number) => `$${n.toLocaleString("en-CA")}`;

// The lines a cheaper quote can leave out, in plain words. Each price is the line's premium on her certificate.
export const DROPPABLE: Droppable[] = [
  { id: "collision", name: "Damage to her truck in a crash she causes", detail: `She pays the first ${money(line("collision").deductible!)} now.`, premium: line("collision").premium! },
  { id: "comprehensive", name: "Theft, hail and fire", detail: `She pays the first ${money(line("comprehensive").deductible!)} now.`, premium: line("comprehensive").premium! },
  { id: "increased_mrac", name: "Extra medical and care", detail: `Raised to ${money(line("increased_mrac").limit!)} after a crash.`, premium: line("increased_mrac").premium! },
  { id: "opcf44r", name: "If the other driver is underinsured", detail: "Family protection, a policy change form.",
    premium: c04.endorsements.find((e) => e.form === "OPCF 44R")!.premium! },
];
export const TOTAL = c04.premiums.total_policy_premium;
export const DRIVER = c04.named_insured.name.split(" ")[0];
export const TOWN = c04.named_insured.address.match(/,\s*([^,]+?) ON\b/)?.[1] ?? "";
export const TRUCK = `${c04.autos[0].model_year} ${c04.autos[0].make} ${c04.autos[0].model_body.split(" ")[0]}`;
export const DEFAULT_DROPPED = ["collision", "comprehensive"];
export const saved = (dropped: string[]) => DROPPABLE.filter((d) => dropped.includes(d.id)).reduce((s, d) => s + d.premium, 0);
// Every line on her certificate, for the test that the prices add up to what she pays.
export const ALL_PREMIUMS = [...c04.coverages.map((c) => c.premium ?? 0), ...c04.endorsements.map((e) => e.premium ?? 0)];
export { money };
