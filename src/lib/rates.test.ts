import { expect, it } from "vitest";
import snapshot from "../../data/raw/policyme-driving-record.txt?raw";
import { readTable, sample, scenarios, rateFor } from "./rates";

it("recomputes each difference from PolicyMe's saved table and checks its printed percentage", () => {
  const amounts = [...snapshot.matchAll(/^\$([\d,]+)$/gm)].map(m => Number(m[1].replace(",", "")));
  expect(amounts.length).toBe(scenarios.length + 1);
  expect(sample.base).toBe(amounts[0]);
  scenarios.forEach((scenario, i) => {
    const row = rateFor(scenario);
    expect(row.price).toBe(amounts[i + 1]);
    expect(row.delta).toBe(amounts[i + 1] - amounts[0]);
    expect(snapshot).toContain("+" + row.percent + "%");
  });
  expect(rateFor(scenarios[1])).toMatchObject({ delta: 1342, percent: 65 });
  expect(() => readTable(snapshot.replace("+65%", "+64%"))).toThrow();
});

it("keeps the public example in the README tied to the same capture", async () => {
  const { default: readme } = await import("../../README.md?raw");
  const row = rateFor(scenarios[1]);
  for (const amount of [sample.base, row.price, row.delta]) expect(readme).toContain("$"+amount.toLocaleString("en-CA"));
  expect(readme).toContain(`${sample.age}-year-old ${sample.gender}`);
});
