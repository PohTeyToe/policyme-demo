// Plain names for coverage lines and record paths. No imports, so scripts/readme.ts can load it in Node.
export const LINE_LABEL: Record<string, string> = {
  bodily_injury: "Bodily injury",
  property_damage: "Property damage",
  ab_standard: "Accident benefits (standard)",
  increased_mrac: "Increased medical, rehab and attendant care",
  optional_catastrophic: "Optional catastrophic impairment",
  income_replacement: "Income replacement",
  non_earner: "Non-earner",
  caregiver: "Caregiver",
  housekeeping: "Housekeeping and home maintenance",
  lost_educational: "Lost educational expenses",
  visitors: "Expenses of visitors",
  personal_items: "Damage to personal items",
  death: "Death",
  funeral: "Funeral",
  dependant_care: "Dependant care",
  indexation: "Indexation",
  uninsured_automobile: "Uninsured automobile",
  dcpd: "Direct compensation, property damage (DCPD)",
  specified_perils: "Specified perils",
  comprehensive: "Comprehensive",
  collision: "Collision or upset",
  all_perils: "All perils",
};

// "coverages[auto=1,line=increased_mrac].limit" -> "increased medical, rehab and attendant care limit"
// "drivers[1].occasional" -> "driver 2's occasional column"
export function fieldLabel(path: string): string {
  const row = path.match(/^(?:coverages)\[auto=\d+,line=(\w+)\]\.(\w+)$/);
  if (row) return `${(LINE_LABEL[row[1]] ?? row[1]).toLowerCase()} ${row[2]}`;
  const drv = path.match(/^drivers\[(\d+)\]\.(\w+)$/);
  if (drv) return `driver ${Number(drv[1]) + 1}'s ${drv[2].replace(/_/g, " ")}`;
  return path.split(".").pop()!.replace(/_/g, " ");
}
