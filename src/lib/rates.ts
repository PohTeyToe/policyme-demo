import snapshot from "../../data/raw/policyme-driving-record.txt?raw";

export const source = "https://www.policyme.com/car-insurance-quotes#:~:text=Car%20insurance%20quotes%20by%20driving%20record";
export const dollars = (amount: number) => "$" + amount.toLocaleString("en-CA");

// Keep the publisher's values and column order. Only the differences are ours.
export function readTable(raw: string) {
  const profile = raw.match(/(\d+)-year-old (\w+) living in ([^:]+):/);
  const date = raw.match(/Last updated: (\w+ \d+)/);
  const entries = [...raw.matchAll(/^(.+)\r?\n\$([\d,]+)\r?\n\+?(\d+)%/gm)];
  if (!profile || !date || entries[0]?.[1] !== "Clean record") throw Error("Missing sample or baseline");
  const annual = (row: RegExpMatchArray) => Number(row[2].replaceAll(",", ""));
  const base = annual(entries[0]);
  const rows = entries.map(row => {
    const price = annual(row);
    const delta = price - base;
    const percent = Math.round(100 * delta / base);
    if (percent !== Number(row[3])) throw Error("Rate change disagrees with the source");
    return { label: row[1], price, delta, percent };
  });
  return { rows, base, age: profile[1], gender: profile[2], city: profile[3], updated: date[1] };
}

export const sample = readTable(snapshot);
export const scenarios = [
  { label: "Speeding", button: "Speeding", subject: "A speeding ticket", field: "conv_minor" },
  { label: "First at-fault accident", button: "At fault", subject: "One at-fault crash", field: "claim" },
  { label: "Major conviction", button: "Major", subject: "A major conviction", field: "conv_major" },
  { label: "Impaired driving", button: "Impaired", subject: "Impaired driving", field: "conv_serious" },
] as const;
export type Scenario = typeof scenarios[number];
export function rateFor(scenario: Scenario) {
  const rate = sample.rows.find(row => row.label === scenario.label);
  if (!rate) throw Error("Missing driving record row");
  return rate;
}
