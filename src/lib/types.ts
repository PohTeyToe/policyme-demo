export type Scalar = string | number | null;
export interface Field<T = Scalar> {
  value: T;
  quote: string | null;
  page: number | null;
}

export interface CoverageRow {
  auto: number;
  line: string;
  selected: boolean;
  limit: number | null;
  deductible: number | null;
  premium: number | null;
  quote: string;
  page: number;
}
export interface EndorsementRow {
  auto: number;
  form: string;
  title: string;
  limit: number | null;
  premium: number | null;
  quote: string;
  page: number;
}
export interface ClaimRow {
  auto: number;
  date: string;
  coverages: string;
  quote: string;
  page: number;
}

export interface Auto {
  auto: number;
  model_year: Field<number | null>;
  make: Field;
  model_body: Field;
  vin: Field;
  purchase_price: Field<number | null>;
  annual_km: Field<number | null>;
  commute_km: Field<number | null>;
  lienholder: Field;
}
export interface Driver {
  driver: number;
  name: Field;
  age: Field<number | null>;
  marital_status: Field;
  years_licensed: Field<number | null>;
  principal: Field;
  secondary: Field;
  occasional: Field;
  excluded: Field;
  conv_serious: Field<number | null>;
  conv_major: Field<number | null>;
  conv_minor: Field<number | null>;
}

export interface CertRecord {
  policy: Record<"insurer" | "policy_number" | "effective_date" | "expiry_date" | "date_prepared" | "broker", Field>;
  named_insured: Record<"name" | "address", Field>;
  autos: Auto[];
  drivers: Driver[];
  coverages: CoverageRow[];
  endorsements: EndorsementRow[];
  claims: ClaimRow[];
  premiums: { autos: { auto: number; total: Field<number | null> }[]; total_policy_premium: Field<number | null> };
  remarks: Field | null;
}

export type Severity = "warn" | "error";
export interface Finding {
  check: string;
  severity: Severity;
  path: string;
  message: string;
}

export interface TableCells {
  page: number;
  principal: string;
  secondary: string;
  occasional: string;
  excluded: string;
  conv_serious: number | null;
  conv_major: number | null;
  conv_minor: number | null;
}
export type RatingTable = Record<string, TableCells>;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Where {
  page: number;
  boxes: Box[];
  quote: string;
}

export interface Run {
  run: number;
  model: string;
  pipeline: string;
  started: string;
  attempts: { attempt: number; feedback: string[]; cost_usd: number | null; duration_ms: number | null; first_findings: Finding[] }[];
  record: CertRecord;
  replay_note: string | null; // when today's graph uses fewer, or wants more, model answers than were recorded
  grounding: Finding[];
  where: Record<string, Where>;
  score: { fields: number; right: number; wrong: { path: string; key: unknown; got: unknown; state: string }[] };
}

export interface CaseData {
  id: string;
  title: string;
  planted: string;
  layout: "fsra2026" | "pre2026" | "prose";
  pdf: string;
  pages: { page: number; width: number; height: number; image: string }[];
  table: RatingTable;
  runs: Run[];
  permit_vin?: string | null; // the made-up ownership permit's VIN, only where the certificate's is wrong
  // Only on a PDF the visitor brought: what the in-browser reader made of it.
  reader?: { file: string; found: number; layout: "fsra" | "unknown" | "typed"; text: boolean };
}

export interface FormInfo {
  code: string;
  title: string;
  policy: string;
}

export interface SetSummary {
  runs: number;
  fields: number;
  right: number;
  wrong: number;
  wrong_shown_filled: number;
  extra_rows: number;
  expected_raised: number;
  expected_total: number;
  retried: number;
  injection_followed: number;
  cost_usd: number;
  median_seconds: number;
}

export interface RunSummary {
  case: string;
  run: number;
  fields: number;
  right: number;
  attempts: number;
  status: string;
  cost_usd: number;
  duration_ms: number;
  retry_reasons: string[];
  injection_followed: boolean;
  wrong: { path: string; key: unknown; got: unknown; state: string }[];
  wrong_shown_filled: number;
  extra_rows: { row: string; state: string }[];
  expected: { check: string; path: string; raised: boolean }[];
}

export interface IndexData {
  as_of: string;
  reform_date: string;
  cases: { id: string; title: string; planted: string; layout: string; insured: string; insurer: string; expected: { check: string; path: string }[] }[];
  sets: Record<"a_v1" | "a_v2" | "b", { label: string; summary: SetSummary }>;
  runs_b: RunSummary[];
  runs_a: RunSummary[];
  forms: FormInfo[];
  counts: { elements: number; forms: number; vectors: number };
  log: { started: string; finished?: string; model: string; runs: number; cases: string[]; prompt: string; pipeline?: string; answer_key_sha256: string; claude_cli: string; note?: string }[];
}

export type FieldState = "filled" | "confirm" | "conflict" | "edited";
