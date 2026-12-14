import { configureStore, createAsyncThunk, createSelector, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { DEFAULT_CASE, OWN, routeHash, type Route, type Tab, type View } from "./route";
import { AS_OF, ruleChecks, tableCheck } from "./lib/checks";
import { setValue } from "./lib/paths";
import { playOrder, quoteGroups } from "./lib/quote";
import type { CaseData, CertRecord, Finding, FormInfo, IndexData } from "./lib/types";

export type { Tab, View };
// Where to bring the screen after a navigation: the top of the page, or a selector to scroll to and focus.
export interface Scroll { target: "top" | string; seq: number }

interface State {
  view: View;
  index: IndexData | null;
  cases: Record<string, CaseData>;
  errors: Record<string, string>; // "index" or a case id -> why it failed to load
  caseId: string;
  run: number;
  tab: Tab;
  selected: string | null;
  edits: Record<string, Record<string, unknown>>; // case id -> path -> broker's value
  licence: Record<string, { licence: string; dob: string }>; // `${case}:${driverIndex}`
  scroll: Scroll | null;
  // The read playing out on screen: which certificate and run, how many rows it has reached, and whether it's moving.
  play: { key: string; step: number; playing: boolean };
}
export const DONE = 1e9;

const initial: State = {
  view: "workbench", index: null, cases: {}, errors: {}, caseId: DEFAULT_CASE, run: 1, tab: "oaf",
  selected: null, edits: {}, licence: {}, scroll: null, play: { key: "", step: DONE, playing: false },
};

export const loadIndex = createAsyncThunk("app/loadIndex", async () => {
  const r = await fetch("/data/index.json");
  if (!r.ok) throw new Error(`index.json: HTTP ${r.status}`);
  return (await r.json()) as IndexData;
});

export const loadCase = createAsyncThunk("app/loadCase", async (id: string) => {
  const r = await fetch(`/data/${id}.json`);
  if (!r.ok) throw new Error(`${id}.json: HTTP ${r.status}`);
  return (await r.json()) as CaseData;
}, {
  condition: (id, { getState }) => id !== OWN && !(getState() as { app: State }).app.cases[id],
});

const slice = createSlice({
  name: "app",
  initialState: initial,
  reducers: {
    applyRoute: (s, a: PayloadAction<Route & { select?: string | null; scroll?: "top" | string }>) => {
      const r = a.payload;
      if (r.caseId !== s.caseId || r.run !== s.run) s.selected = null;
      s.view = r.view; s.caseId = r.caseId; s.tab = r.tab; s.run = r.run;
      if (r.select !== undefined) s.selected = r.select;
      if (r.scroll) s.scroll = { target: r.scroll, seq: (s.scroll?.seq ?? 0) + 1 };
    },
    // Picking a value takes over from the playback.
    select: (s, a: PayloadAction<string | null>) => { s.selected = a.payload; s.play.step = DONE; s.play.playing = false; },
    playStart: (s, a: PayloadAction<{ key: string; animate: boolean }>) => {
      s.play = { key: a.payload.key, step: a.payload.animate ? -1 : DONE, playing: a.payload.animate };
    },
    playTick: (s, a: PayloadAction<number>) => {
      if (!s.play.playing) return;
      s.play.step += 1;
      if (s.play.step >= a.payload) { s.play.step = DONE; s.play.playing = false; }
    },
    playToggle: (s) => {
      if (s.play.step >= DONE) { s.play.step = -1; s.play.playing = true; } else s.play.playing = !s.play.playing;
    },
    // A PDF the visitor brought, read in the browser, becomes one more certificate with one run.
    addOwn: (s, a: PayloadAction<CaseData>) => {
      s.cases[OWN] = a.payload; s.edits[OWN] = {}; s.selected = null; s.play.key = "";
      delete s.errors[OWN];
    },
    // Edits name their certificate, so a form opened on one certificate can never write into another.
    edit: (s, a: PayloadAction<{ caseId: string; values: Record<string, unknown> }>) => {
      s.play.step = DONE; s.play.playing = false;
      s.edits[a.payload.caseId] = { ...(s.edits[a.payload.caseId] ?? {}), ...a.payload.values };
    },
    undoEdit: (s, a: PayloadAction<{ caseId: string; paths: string[] }>) => {
      const e = { ...(s.edits[a.payload.caseId] ?? {}) };
      for (const p of a.payload.paths) delete e[p];
      s.edits[a.payload.caseId] = e;
    },
    resetEdits: (s, a: PayloadAction<string>) => { s.edits[a.payload] = {}; },
    setLicence: (s, a: PayloadAction<{ key: string; licence?: string; dob?: string }>) => {
      const cur = s.licence[a.payload.key] ?? { licence: "", dob: "" };
      s.licence[a.payload.key] = { licence: a.payload.licence ?? cur.licence, dob: a.payload.dob ?? cur.dob };
    },
  },
  extraReducers: (b) => {
    b.addCase(loadIndex.fulfilled, (s, a) => { s.index = a.payload; delete s.errors.index; });
    b.addCase(loadIndex.rejected, (s, a) => { s.errors.index = a.error.message ?? "Could not load data."; });
    b.addCase(loadCase.fulfilled, (s, a) => { s.cases[a.payload.id] = a.payload; delete s.errors[a.payload.id]; });
    b.addCase(loadCase.rejected, (s, a) => { s.errors[a.meta.arg] = a.error.message ?? "Could not load the certificate."; });
  },
});

export const actions = slice.actions;
export const makeStore = () => configureStore({ reducer: { app: slice.reducer } });
export const store = makeStore();
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export interface NavOpts { select?: string | null; scroll?: "top" | string }
// The route a partial change leads to, from the current state.
export function nextRoute(a: State, to: Partial<Route>): Route {
  return { view: to.view ?? (to.caseId ? "workbench" : a.view), caseId: to.caseId ?? a.caseId, tab: to.tab ?? a.tab, run: to.run ?? a.run };
}
// Every on-screen navigation goes through here: it writes the URL (a new history entry when the view or
// certificate changes) and then applies the same route the URL now names.
export const navigate = (to: Partial<Route>, opts: NavOpts = {}) => (dispatch: AppDispatch, getState: () => RootState) => {
  const a = getState().app;
  const next = nextRoute(a, to);
  const hash = routeHash(next);
  const push = next.view !== a.view || next.caseId !== a.caseId;
  if (hash !== window.location.hash) window.history[push ? "pushState" : "replaceState"](null, "", hash);
  const scroll = opts.scroll ?? (next.view !== a.view ? "top" : undefined);
  dispatch(actions.applyRoute({ ...next, select: opts.select, scroll }));
};

const sApp = (s: RootState) => s.app;
export const selectForms = createSelector([sApp], (a): Record<string, FormInfo> =>
  Object.fromEntries((a.index?.forms ?? []).map((f) => [f.code, f])));

export interface Checked {
  data: CaseData;
  record: CertRecord;
  findings: Finding[];
  edited: Set<string>;
  status: "clean" | "confirm" | "conflict";
  asOf: string; // the day the rules are checked as of
}
// The visitor's local date, YYYY-MM-DD.
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// A certificate and run, checked: the model's saved read, the broker's edits on top, grounding from the
// pipeline (dropped for edited values), and every other check live. The list and the panel both use it.
export function checkCase(data: CaseData, runNo: number, edits: Record<string, unknown>, forms: Record<string, FormInfo>): Checked {
  const run = data.runs.find((r) => r.run === runNo) ?? data.runs[0];
  let record = run.record;
  for (const [p, val] of Object.entries(edits)) record = setValue(record, p, val);
  const edited = new Set(Object.keys(edits));
  const grounding = run.grounding.filter((f) => !edited.has(f.path));
  const asOf = data.id === OWN ? today() : AS_OF;
  const findings = [...grounding, ...tableCheck(record, data.table), ...ruleChecks(record, forms, asOf)];
  const status = findings.some((f) => f.severity === "error") ? "conflict" : findings.length ? "confirm" : "clean";
  return { data, record, findings, edited, status, asOf };
}

export const selectChecked = createSelector([sApp, selectForms], (a, forms): Checked | null => {
  const data = a.cases[a.caseId];
  return data ? checkCase(data, a.run, a.edits[a.caseId] ?? {}, forms) : null;
});

// Each certificate's badge: live from its saved edits once it has loaded, else the recorded status.
export const selectListStatus = createSelector([sApp, selectForms], (a, forms): Record<string, Checked["status"]> => {
  const out: Record<string, Checked["status"]> = {};
  for (const c of a.index?.cases ?? []) {
    const data = a.cases[c.id];
    out[c.id] = data ? checkCase(data, a.run, a.edits[c.id] ?? {}, forms).status
      : ((a.index?.runs_b.find((r) => r.case === c.id && r.run === a.run)?.status as Checked["status"]) ?? "clean");
  }
  return out;
});

// PolicyMe's six items filled from the checked certificate, and the rows in the order the read plays them.
export const selectQuote = createSelector([selectChecked], (c) => (c ? quoteGroups(c.record, c.findings, c.asOf, c.data.id === OWN) : null));
export const selectPlayRows = createSelector([selectQuote], (g) => (g ? playOrder(g) : []));
