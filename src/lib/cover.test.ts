import { describe, expect, it } from "vitest";
import { ALL_PREMIUMS, DROPPABLE, saved, TOTAL } from "./cover";

describe("the first screen's prices", () => {
  it("are C04's own premiums, and every line on the certificate adds up to what she pays", () => {
    expect(ALL_PREMIUMS.reduce((a, b) => a + b, 0)).toBe(TOTAL);
    expect(TOTAL).toBe(2255);
    expect(DROPPABLE.map((d) => [d.id, d.premium])).toEqual([["collision", 642], ["comprehensive", 231], ["increased_mrac", 57], ["opcf44r", 25]]);
    expect(saved(["collision", "comprehensive"])).toBe(873);
  });
});
