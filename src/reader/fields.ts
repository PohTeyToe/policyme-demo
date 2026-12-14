import { vinCheckOk, vinFormatOk } from "../lib/checks";
import { parseInput } from "../lib/paths";
import type { Box } from "../lib/types";

export interface Piece extends Box { text: string }
export type Page = { url: string; width: number; height: number; ocr: boolean; fields: Field[] };
export interface Field extends Piece { kind: "VIN" | "Date" | "Amount" | "Claim code" | "Form" }

// Recognize printed tokens, not their meaning. A dollar amount could be a limit, price or deductible.
// Keep repeated values separate. Only the printed location identifies a field.
const tokens = /\b(?=[A-Z\d]{0,16}\d)[A-Z\d]{17}\b|\b\d{4}[-/]\d\d?[-/]\d\d?\b|\b[A-Za-z]{3,9} \d\d?, \d{4}\b|\$\s*\d[\d,]*(?:\.\d+)?|\b(?:OPCF|OEF)\s*\d+[A-Z]?\b|\b(?:COLL\/AP|COMP\/SP)\b/gi;
export function findFields(piece: Piece, fraction: (pos: number) => number): Field[] {
  const fields: Field[] = [];
  for (const match of piece.text.matchAll(tokens)) {
    const text = match[0].replace(/,+$/, "");
    const kind = text.startsWith("$") ? "Amount" :
      /^(OPCF|OEF)\s*\d+[A-Z]?$/i.test(text) && text.length < 17 ? "Form" :
      /^[A-Z]+\/[A-Z]+$/i.test(text) ? "Claim code" :
      /^[a-z\d]{17}$/i.test(text) ? "VIN" : "Date";
    const start = fraction(match.index);
    const end = fraction(match.index + text.length);
    if (end > start) fields.push({ ...piece, x: piece.x + start * piece.w, w: (end-start) * piece.w, text, kind });
  }
  return fields;
}

export function checkField(kind: Field["kind"], value: string) {
  const text = value.trim();
  if (!text) return "Enter a value";
  if (kind === "VIN") {
    if (!vinFormatOk(text)) return "Use 17 characters, without I, O or Q.";
    if (!vinCheckOk(text)) return "Check digit mismatch. Compare with the permit.";
    return null;
  }
  if (kind === "Amount" || kind === "Date") {
    const parsed = parseInput(kind === "Date" ? "policy.expiry_date" : "autos[0].purchase_price", text);
    if (!parsed.ok) return parsed.error;
    return kind === "Amount" && !Number.isSafeInteger(parsed.value) ? "Amount outside the supported range." : null;
  }
  if (kind === "Form" && !/^(OPCF|OEF)\s*\d+[A-Z]?$/i.test(text)) return "Check the form code.";
  if (kind === "Claim code" && !/^(COLL\/AP|COMP\/SP)$/i.test(text)) return "Confirm this code with the broker.";
  return null;
}
