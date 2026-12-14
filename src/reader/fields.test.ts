import { expect, it } from "vitest";
import { checkField, findFields } from "./fields";

function extract(text:string) {
  return findFields({text,x:40,y:20,w:10*text.length,h:12}, pos => pos/text.length);
}

it("keeps repeated amounts at separate positions and never picks a limit from a menu", () => {
  const values = extract("($130,000/$1,000,000) $57 $57");
  expect(values.map(v => v.text)).toEqual(["$130,000", "$1,000,000", "$57", "$57"]);
  expect(values[0]).toMatchObject({x:50, y:20, w:80, h:12, kind:"Amount"});
  expect(values[3].x - values[2].x).toBeCloseTo(40);
});

it("recognizes a new line without loading any recorded data", () => {
  const fields = extract("2028/02/29 VIN 1M8GDM9AXKP042788 COLL/AP OPCF 44R $423.00");
  expect(fields.map(f=>f.kind)).toEqual(["Date","VIN","Claim code","Form","Amount"]);
  for (const f of fields) expect(checkField(f.kind,f.text)).toBeNull();
});

it("reports invalid entries and never silently truncates", () => {
  expect(checkField("Amount","$423.15")).toMatch(/round/);
  expect(checkField("Date","2026/02/29")).toMatch(/real date/);
  expect(checkField("VIN","1M8GDM9A0KP042788")).toMatch(/mismatch/);
  expect(checkField("VIN","1M8GDM9AIKP042788")).toMatch(/without/);
  expect(checkField("VIN","")).toMatch(/Enter/);
  expect(extract("123456789012345678")).toEqual([]);
});
