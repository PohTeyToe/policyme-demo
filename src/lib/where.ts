import type { Where } from "./types";

// Quotes are stored per field, and per row for coverages, endorsements and claims.
export function whereFor(where: Record<string, Where>, path: string | null): Where | null {
  if (!path) return null;
  if (where[path]) return where[path];
  const row = path.replace(/\.(limit|deductible|premium|selected|form|date|coverages)$/, "");
  return where[row] ?? null;
}
