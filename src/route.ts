// The URL hash is the source of truth for what's on screen: #/C04, #/C03/spec, #/C02/log/run2,
// #/YOURS (a PDF the visitor brought), #/results, #/how. Changing view or certificate pushes a history entry, so Back works;
// changing tab or run replaces the current one.
export type View = "workbench" | "results" | "how";
export type Tab = "quote" | "oaf" | "spec" | "ask" | "log";
export interface Route { view: View; caseId: string; tab: Tab; run: number }

const TABS: Tab[] = ["quote", "oaf", "spec", "ask", "log"];
export const DEFAULT_CASE = "C04";
export const OWN = "YOURS";

export function parseHash(hash: string, fallbackCase = DEFAULT_CASE): Route {
  const [first = "", ...rest] = hash.replace(/^#\/?/, "").split("/");
  const base: Route = { view: "workbench", caseId: fallbackCase, tab: "quote", run: 1 };
  if (first === "results" || first === "how") return { ...base, view: first };
  if (!/^C0[1-9]$/.test(first) && first !== OWN) return base;
  const tab = rest.find((p): p is Tab => (TABS as string[]).includes(p)) ?? "quote";
  const run = Number(rest.find((p) => /^run[1-3]$/.test(p))?.slice(3) ?? 1);
  return { view: "workbench", caseId: first, tab, run };
}

export function routeHash(r: Route): string {
  if (r.view !== "workbench") return `#/${r.view}`;
  let h = `#/${r.caseId}`;
  if (r.tab !== "quote" || r.run !== 1) h += `/${r.tab}`;
  if (r.run !== 1) h += `/run${r.run}`;
  return h;
}
