import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAppDispatch, useAppSelector } from "../hooks";
import { findingsFor, licenceFindings, stateOf } from "../lib/checks";
import { askList, isPreReform, money, oafSections, rowPaths, sameCoverageSpec, type Row } from "../lib/oaf";
import { getValue, kindOf, parseInput } from "../lib/paths";
import type { FieldState, Finding, Where } from "../lib/types";
import { whereFor } from "../lib/where";
import { CHIP, IN_FULL, POLICYME } from "../lib/quote";
import { OWN } from "../route";
import { actions, DONE, navigate, selectChecked, selectPlayRows, selectQuote, type Tab } from "../store";
import { STATUS_LABEL } from "./CaseList";

const STATE_LABEL: Record<FieldState, string> = { filled: "Filled", confirm: "Confirm", conflict: "Conflict", edited: "Broker edit" };
// A value the in-browser reader took from the visitor's PDF has no second check, so it never says "Filled".
const stateLabel = (state: FieldState, own: boolean) => (own && state === "filled" ? "Unverified" : STATE_LABEL[state]);
const stateCls = (state: FieldState, own: boolean) => (own && state === "filled" ? "unverified" : state);
const CHECK_LABEL: Record<string, string> = {
  grounded: "Not what the page says", inferred: "Only part of the page's value", missing: "Missing from the read",
  not_printed: "Not on the certificate", unverified: "Could not verify", table_column: "Wrong column", vin_check_digit: "VIN check digit",
  vin_format: "VIN format", vin_year: "VIN year", policy_expired: "Expired", expiring_soon: "Renews soon", policy_dates: "Dates",
  policy_term: "Term", liability_minimum: "Below minimum", liability_missing: "No liability", dcpd_collision: "DCPD and Collision",
  all_perils_overlap: "All Perils overlap", endorsement_garage: "Garage form", endorsement_unknown: "Unknown form",
  endorsement_title: "Form name", premium_sum_auto: "Totals", premium_sum_policy: "Totals", principal_driver: "Principal driver",
  excluded_without_28a: "No OPCF 28A", remarks_instructions: "Instructions in text",
};

function Crop({ where, page }: { where: Where; page: { width: number; height: number; image: string } }) {
  const b = where.boxes[0];
  if (!b) return null;
  const winW = Math.min(1, Math.max(0.34, b.w + 0.06));
  const winX = Math.max(0, Math.min(1 - winW, b.x - (winW - b.w) / 2));
  const winH = Math.max(0.035, b.h * where.boxes.length + 0.02);
  const winY = Math.max(0, b.y - 0.01);
  return (
    <div className="crop" style={{ aspectRatio: `${winW * page.width} / ${winH * page.height}` }} aria-hidden="true">
      <img src={page.image} alt="" style={{ width: `${100 / winW}%`, left: `${(-winX / winW) * 100}%`, top: `${(-winY / winH) * 100}%` }} />
      {where.boxes.map((x, i) => (
        <span key={i} className="hl" style={{ left: `${((x.x - winX) / winW) * 100}%`, top: `${((x.y - winY) / winH) * 100}%`, width: `${(x.w / winW) * 100}%`, height: `${(x.h / winH) * 100}%` }} />
      ))}
    </div>
  );
}

const lowerFirst = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
const RANK = { filled: 0, confirm: 1, conflict: 2 } as const;

// order: the row's place in the playback. Rows the read hasn't reached yet show as pending.
function FieldRow({ row, order }: { row: Row; order?: number }) {
  const dispatch = useAppDispatch();
  const checked = useAppSelector(selectChecked)!;
  const { selected, run, play } = useAppSelector((s) => s.app);
  const caseId = checked.data.id;
  const own = caseId === OWN;
  const pending = order !== undefined && play.step < order;
  const reading = order !== undefined && play.step === order;
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const editBtn = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const path = row.path;
  const isOn = !!path && selected === path;
  const paths = rowPaths(row);
  // Every finding on any value the row shows, once each.
  const fs: Finding[] = [...new Set(paths.flatMap((p) => findingsFor(p, checked.findings)))];
  const edited = paths.some((p) => checked.edited.has(p));
  const worst = paths.map((p) => stateOf(p, checked.findings)).reduce((x, y) => (RANK[y] > RANK[x] ? y : x), "filled" as const);
  const state: FieldState = !path ? "filled" : edited && worst === "filled" ? "edited" : worst;
  const r = checked.data.runs.find((x) => x.run === run) ?? checked.data.runs[0];
  const w = path ? whereFor(r.where, path) : null;
  const pg = w ? checked.data.pages.find((p) => p.page === w.page) : undefined;
  const edits = (row.edits ?? []).filter((e) => kindOf(e.path) !== "bool");
  const idOf = (p: string) => `edit-${caseId}-${run}-${p}`;

  const start = () => {
    setDrafts(Object.fromEntries(edits.map((e) => {
      const cur = getValue(checked.record, e.path);
      return [e.path, cur === null || cur === undefined ? "" : String(cur)];
    })));
    setErrors({});
    setEditing(true);
  };
  const close = () => { returnFocus.current = true; setErrors({}); setEditing(false); };
  // Every value is checked before anything is saved, and each error sits on its own input. Saving the form
  // means the broker vouches for every value in it.
  const save = () => {
    const errs: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    for (const e of edits) {
      const parsed = parseInput(e.path, drafts[e.path] ?? "");
      if (parsed.ok) values[e.path] = parsed.value;
      else errs[e.path] = parsed.error;
    }
    if (Object.keys(errs).length) { setErrors(errs); return; }
    dispatch(actions.edit({ caseId, values }));
    dispatch(actions.select(path!));
    close();
  };
  // Closing the form puts focus back on the button that opened it.
  useEffect(() => {
    if (!editing && returnFocus.current) { returnFocus.current = false; editBtn.current?.focus(); }
  }, [editing]);

  const label = stateLabel(state, own);
  const chipCls = stateCls(state, own);
  if (pending)
    return (
      <li className="frow is-pending" aria-hidden="true">
        <div className="frow-main"><span className="frow-pick"><span className="frow-label">{row.label}</span><span className="ph" /></span></div>
      </li>
    );
  return (
    <li className={`frow state-${path ? state : "derived"}${isOn ? " is-on" : ""}${reading ? " is-reading" : ""}`}>
      <div className="frow-main">
        <button className="frow-pick" disabled={!path} onClick={() => dispatch(actions.select(isOn ? null : path!))}
          aria-expanded={path ? isOn : undefined}>
          <span className="frow-label">{row.label}</span>
          <span className="frow-value">{row.display || <em className="muted">blank</em>}</span>
        </button>
        {path ? <span className={`chip chip-${chipCls}`}>{label}</span> : <span className="chip chip-derived">{row.display === "Ask" ? "Ask" : "Derived"}</span>}
      </div>
      {reading && w && pg && <div className="frow-detail"><Crop where={w} page={pg} /></div>}
      {row.derived && <p className="frow-note">{row.derived}</p>}
      {fs.map((f, i) => (
        <p key={i} className={`finding sev-${f.severity}`}><strong>{CHECK_LABEL[f.check] ?? f.check}.</strong> {f.message}</p>
      ))}
      {path === "autos[0].vin" && checked.data.permit_vin && state === "conflict" && (
        <p className="frow-note">The made-up ownership permit reads <code>{checked.data.permit_vin}</code>.{" "}
          <button className="btn btn-fix" onClick={() => { dispatch(actions.edit({ caseId, values: { "autos[0].vin": checked.data.permit_vin } }));
            dispatch(actions.select(path)); }}>Use the permit's VIN</button></p>
      )}
      {isOn && (
        <div className="frow-detail">
          {w && pg ? (
            <>
              <Crop where={w} page={pg} />
              <p className="quote">Source line, page {w.page}: <q>{w.quote}</q></p>
            </>
          ) : <p className="muted">No quote for this value.</p>}
          {editing ? (
            <form className="edit" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}
              onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }}>
              {edits.map((e, i) => {
                const kind = kindOf(e.path);
                const err = errors[e.path];
                return (
                  <div className="edit-field" key={e.path}>
                    <label htmlFor={idOf(e.path)}>Correct {lowerFirst(e.label)}</label>
                    <input id={idOf(e.path)} value={drafts[e.path] ?? ""} autoFocus={i === 0}
                      onChange={(ev) => { const val = ev.target.value; setDrafts((d) => ({ ...d, [e.path]: val }));
                        setErrors(({ [e.path]: _gone, ...rest }) => rest); }}
                      inputMode={kind === "money" || kind === "int" ? "numeric" : "text"}
                      placeholder={kind === "date" ? "YYYY-MM-DD" : kind === "money" ? "blank if none" : undefined}
                      aria-invalid={err ? true : undefined} aria-describedby={err ? `err-${idOf(e.path)}` : undefined} />
                    {err && <p id={`err-${idOf(e.path)}`} className="edit-error" role="alert">{err}</p>}
                  </div>
                );
              })}
              <div className="edit-actions">
                <button type="submit" className="btn btn-primary">Save and re-check</button>
                <button type="button" className="btn" onClick={close}>Cancel</button>
              </div>
            </form>
          ) : (
            <div className="frow-actions">
              {edits.length > 0 && <button className="btn" ref={editBtn} onClick={start}>Edit as the broker</button>}
              {edited && <button className="btn" onClick={() => dispatch(actions.undoEdit({ caseId, paths }))}>Undo edit</button>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

const STEP_MS = 230;
const motionOk = () => typeof window !== "undefined" && typeof window.matchMedia === "function"
  && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function DrivingRecord() {
  const d = POLICYME.driving_record;
  return (
    <div className="pm-rates">
      <p className="pm-rates-h">PolicyMe's own sample rates, {d.profile}:</p>
      <ul>{d.rows.map((r) => <li key={r.label}><span>{r.label}</span> <strong>{r.vs}</strong></li>)}</ul>
      <p className="fine">Their page, "{d.heading}", updated {d.updated}. A conviction read into the wrong count moves the quote this much.</p>
    </div>
  );
}

// PolicyMe's six items, filled from the certificate as the read plays out.
function QuoteTab() {
  const dispatch = useAppDispatch();
  const checked = useAppSelector(selectChecked)!;
  const groups = useAppSelector(selectQuote)!;
  const rows = useAppSelector(selectPlayRows);
  const { run, play } = useAppSelector((s) => s.app);
  const key = `${checked.data.id}:${run}`;
  useEffect(() => {
    if (play.key !== key) dispatch(actions.playStart({ key, animate: motionOk() }));
  }, [dispatch, key, play.key]);
  // The read plays while the tool is on screen, so a visitor who scrolls down from the first screen sees it from the start.
  const [inView, setInView] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = document.querySelector(".work");
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Any part of it in the top two thirds of the window counts: on a phone the tool is taller than the screen.
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0, rootMargin: "0px 0px -33% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!play.playing || !inView) return;
    const t = window.setInterval(() => dispatch(actions.playTick(rows.length)), STEP_MS);
    return () => window.clearInterval(t);
  }, [dispatch, play.playing, rows.length, inView]);
  // On a wide screen the panel scrolls on its own; keep the row being read in view inside it, never moving the page.
  useEffect(() => {
    if (play.step < 0 || play.step >= DONE) return;
    const el = document.querySelector<HTMLElement>(".frow.is-reading");
    const box = el?.closest<HTMLElement>(".panel");
    if (!el || !box || box.scrollHeight <= box.clientHeight + 4 || getComputedStyle(box).overflowY !== "auto") return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, top - box.clientHeight * 0.4), behavior: motionOk() ? "smooth" : "auto" });
  }, [play.step]);
  // An item counts as filled once the read has passed its last row.
  let seen = 0;
  const filled = groups.filter((g) => {
    seen += g.rows.length;
    return g.ask && g.ask.on_certificate !== "none" && g.rows.length > 0 && play.step >= seen - 1;
  }).length;
  let order = 0;
  let n = 0;
  return (
    <div className="tabbody quote">
      <div className="tally" aria-live="off">
        <strong>{filled} of {POLICYME.asks.length}</strong>
        <span>of PolicyMe's quote items started from the certificate, {IN_FULL} of them in full. The customer is asked for licence
          numbers, the gaps each item names, and whatever the checks flag.</span>
      </div>
      <p className="quote-src">PolicyMe's list, word for word: <a href={POLICYME.source} target="_blank" rel="noreferrer">{POLICYME.heading}</a>{" "}
        <span className="fine">(policyme.com, read {POLICYME.read})</span></p>
      {groups.map((g) => (
        <section key={g.id} className={`qgroup${g.ask ? "" : " is-extra"}${g.ask?.on_certificate === "none" ? " is-off" : ""}`}
          aria-labelledby={`q-${g.id}`}>
          <h3 id={`q-${g.id}`}>{g.ask && <span className="qnum">{++n}</span>}<span>{g.title}</span>
            {g.ask && <span className={`chip chip-${g.ask.on_certificate === "none" ? "off" : g.ask.on_certificate === "part" ? "part" : "on"}`}>{CHIP[g.ask.on_certificate]}</span>}</h3>
          {g.ask && <p className="qcovers fine">{g.ask.covers}</p>}
          {g.note && <p className="sec-note">{g.note}</p>}
          {g.id === "licence" && checked.record.drivers.map((d, i) => (
            <div key={i} className="lic-wrap"><p className="lic-who">Driver {d.driver}: {String(d.name.value ?? "")}</p>
              <LicenceCheck caseId={checked.data.id} index={i} name={String(d.name.value ?? "")} /></div>
          ))}
          {g.rows.length > 0 && (
            <ul className="frows">{g.rows.map((r, i) => <FieldRow key={`${checked.data.id}:${run}:${g.id}-${r.path ?? i}`} row={r} order={order++} />)}</ul>
          )}
          {g.id === "driving" && play.step >= DONE && <DrivingRecord />}
        </section>
      ))}
    </div>
  );
}

function OafTab() {
  const checked = useAppSelector(selectChecked)!;
  const run = useAppSelector((s) => s.app.run);
  return (
    <div className="tabbody">
      {oafSections(checked.record, checked.findings, checked.asOf, checked.data.id === OWN).map((s) => (
        <section key={s.id} className="oaf-sec" aria-labelledby={`sec-${s.id}`}>
          <h3 id={`sec-${s.id}`}>{s.title}</h3>
          {s.note && <p className="sec-note">{s.note}</p>}
          {/* Keyed by certificate and run, so an open form or draft never carries over to another certificate. */}
          <ul className="frows">{s.rows.map((r, i) => <FieldRow key={`${checked.data.id}:${run}:${s.id}-${r.path ?? i}`} row={r} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function SpecTab() {
  const checked = useAppSelector(selectChecked)!;
  const dispatch = useAppDispatch();
  const spec = sameCoverageSpec(checked.record);
  const own = checked.data.id === OWN;
  const pick = (p?: string) => p && dispatch(actions.select(p));
  return (
    <div className="tabbody">
      <p className="lede">Quote every carrier on exactly these lines, so a lower price means a better price and not less cover.
        {spec.currentPremium !== null && <> The current policy costs <strong>{money(spec.currentPremium)}</strong> a year.</>}</p>
      {spec.preReform && (
        <section className="reform" aria-labelledby="reform-h">
          <h3 id="reform-h">This certificate predates July 1, 2026</h3>
          <p>Under FSRA's rules, this policy would renew with the accident benefits it has until the customer agrees in writing to change
            them. A new policy with a new insurer starts from the post-July options, where only medical, rehabilitation and attendant care
            are mandatory. Each benefit below comes with this policy and is optional on a new one. The new quote has to show each one
            with its price, but a quote compared on liability and deductibles alone could leave them out. Ask about each one, and
            record the answer.</p>
          <ul className="asklist">
            {spec.askAb.map((a) => <li key={a.label}><strong>{a.label}</strong>{a.text && <>. {a.text}</>}</li>)}
          </ul>
          <p className="src">Source: <a href="https://www.fsrao.ca/industry/auto-insurance/changes-statutory-accident-benefits-coverage-ontario-july-1-2026/fsra-auto-reform-accident-benefits-optionality-qa-insurers"
            target="_blank" rel="noreferrer">FSRA, accident benefits optionality Q&A for insurers</a> (updated October 14, 2026).</p>
        </section>
      )}
      {spec.autos.map((a) => (
        <section key={a.auto} className="spec-auto" aria-label={`Auto ${a.auto}`}>
          <h3>Auto {a.auto}: {a.name}</h3>
          <table className="spec">
            <tbody>
              {a.lines.map((l, i) => (
                <tr key={i} onClick={() => pick(l.path)} className={l.path ? "is-link" : ""}>
                  <th scope="row">{l.path ? <button className="spec-pick" onClick={() => pick(l.path)}>{l.label}</button> : l.label}</th>
                  <td>{l.detail}</td>
                  <td className="st">{l.path && <span className={`chip chip-${stateCls(stateOf(l.path, checked.findings), own)}`}>{stateLabel(stateOf(l.path, checked.findings), own)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <section className="spec-auto">
        <h3>Optional accident benefits to carry</h3>
        {spec.carryAb.length ? (
          <table className="spec"><tbody>
            {spec.carryAb.map((l) => (
              <tr key={l.label} onClick={() => pick(l.path)} className="is-link">
                <th scope="row"><button className="spec-pick" onClick={() => pick(l.path)}>{l.label}</button></th><td>{l.detail}</td><td /></tr>
            ))}
          </tbody></table>
        ) : <p className="muted">None. This policy bought no optional accident benefits beyond the standard ones.</p>}
        {!spec.preReform && spec.notOnPolicy.length > 0 && (
          <p className="sec-note">Not on the current policy: {spec.notOnPolicy.join(", ")}. FSRA expects customers to see every optional
            coverage on a new quote, so show them, priced.</p>
        )}
      </section>
    </div>
  );
}

function LicenceCheck({ caseId, index, name }: { caseId: string; index: number; name: string }) {
  const dispatch = useAppDispatch();
  const key = `${caseId}:${index}`;
  const v = useAppSelector((s) => s.app.licence[key]) ?? { licence: "", dob: "" };
  const surname = name.trim().split(/\s+/).pop() ?? "";
  const ready = v.licence.trim() && /^\d{4}-\d{2}-\d{2}$/.test(v.dob);
  const fs = ready ? licenceFindings(v.licence, surname, v.dob) : [];
  return (
    <div className="lic">
      <div className="lic-fields">
        <label>Licence number<input value={v.licence} placeholder={`${surname[0] ?? "A"}1234-56789-01234`} spellCheck={false}
          onChange={(e) => dispatch(actions.setLicence({ key, licence: e.target.value }))} /></label>
        <label>Date of birth<input type="date" value={v.dob} onChange={(e) => dispatch(actions.setLicence({ key, dob: e.target.value }))} /></label>
      </div>
      <p className="lic-out" aria-live="polite">
        {!ready ? <span className="muted">Type both to check them against each other.</span>
          : fs.length === 0 ? <span className="ok">Consistent: starts with {surname[0]?.toUpperCase()}, birth year and day match.</span>
            : fs.map((f, i) => <span key={i} className={`finding sev-${f.severity}`}>{f.message} </span>)}
      </p>
    </div>
  );
}

function AskTab() {
  const checked = useAppSelector(selectChecked)!;
  const items = askList(checked.record, checked.findings, checked.data.permit_vin);
  return (
    <div className="tabbody">
      <p className="lede">What OAF 1 needs that no certificate holds, plus what the checks want settled. A broker gets these in one call
        instead of three.</p>
      <ol className="asks">
        {items.map((it) => (
          <li key={it.id} className={it.tone === "urgent" ? "urgent" : ""}>
            <h3>{it.title}</h3>
            <p>{it.why}</p>
            {it.driver && <LicenceCheck caseId={checked.data.id} index={it.driver.index} name={it.driver.name} />}
          </li>
        ))}
      </ol>
      <p className="src">Licence rules: <a href="https://www.agco.ca/en/alcohol/information-sheet-checking-id" target="_blank" rel="noreferrer">AGCO,
        tips for checking ID</a>. Questions: FSRA OAF 1, AF-068 (2026).</p>
    </div>
  );
}

function LogTab() {
  const checked = useAppSelector(selectChecked)!;
  const { run } = useAppSelector((s) => s.app);
  const r = checked.data.runs.find((x) => x.run === run) ?? checked.data.runs[0];
  const cost = r.attempts.reduce((t, a) => t + (a.cost_usd ?? 0), 0);
  const secs = r.attempts.reduce((t, a) => t + (a.duration_ms ?? 0), 0) / 1000;
  return (
    <div className="tabbody">
      <dl className="facts">
        <div><dt>Model</dt><dd>{r.model} through the Claude Code CLI</dd></div>
        <div><dt>Pipeline</dt><dd>{r.pipeline}, prompt p1</dd></div>
        <div><dt>Recorded</dt><dd>{r.started.replace("T", " ").replace("+00:00", " UTC")}</dd></div>
        <div><dt>Model calls</dt><dd>{r.attempts.length}</dd></div>
        <div><dt>Cost (list price)</dt><dd>${cost.toFixed(3)}</dd></div>
        <div><dt>Model time</dt><dd>{secs.toFixed(1)} s</dd></div>
        <div><dt>Against the answer key</dt><dd>{r.score.right} of {r.score.fields} values right</dd></div>
      </dl>
      {r.replay_note && <p className="sec-note replay-note">{r.replay_note}</p>}
      {r.attempts.length > 1 && (
        <section className="oaf-sec">
          <h3>Why it retried</h3>
          <p className="sec-note">When it ran, the first read failed reading checks on these values. Only they were taken from the second
            read; everything that passed the first time was kept.</p>
          <ul className="plain">{r.attempts[0].first_findings.map((f, i) => <li key={i}><code>{f.path}</code>: {f.message}</li>)}</ul>
        </section>
      )}
      {r.score.wrong.length > 0 && (
        <section className="oaf-sec">
          <h3>Where it differs from the answer key</h3>
          <ul className="plain">{r.score.wrong.map((w, i) => (
            <li key={i}><code>{w.path}</code>: key {JSON.stringify(w.key)}, read {JSON.stringify(w.got)}, shown as {w.state}.</li>
          ))}</ul>
        </section>
      )}
      <section className="oaf-sec">
        <h3>Every finding now ({checked.findings.length})</h3>
        {checked.findings.length ? (
          <ul className="plain">{checked.findings.map((f, i) => (
            <li key={i} className={`sev-${f.severity}`}><strong>{CHECK_LABEL[f.check] ?? f.check}</strong> <code>{f.path}</code>: {f.message}</li>
          ))}</ul>
        ) : <p className="muted">None. Every value matches its cell on the page and every rule passes.</p>}
      </section>
    </div>
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: "quote", label: "PolicyMe's quote list" }, { id: "oaf", label: "OAF 1 draft" }, { id: "spec", label: "Same coverage" }, { id: "ask", label: "Ask the customer" }, { id: "log", label: "Run log" },
];

export function Panel() {
  const dispatch = useAppDispatch();
  const checked = useAppSelector(selectChecked)!;
  const { tab, run, edits, caseId, play } = useAppSelector((s) => s.app);
  const rows = useAppSelector(selectPlayRows);
  const own = caseId === OWN;
  const tabs = own ? TABS.filter((t) => t.id !== "log") : TABS;
  // Counted by value, not by finding: one value can fail two checks and is still one thing to look at.
  const worst = new Map<string, Finding["severity"]>();
  for (const f of checked.findings) if (f.severity === "error" || !worst.has(f.path)) worst.set(f.path, f.severity);
  const errs = [...worst.values()].filter((x) => x === "error").length;
  const warns = worst.size - errs;
  const go = (t: Tab) => dispatch(navigate({ tab: t }));
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.findIndex((t) => t.id === tab);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault();
    const next = tabs[(j + tabs.length) % tabs.length].id;
    go(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  const nEdits = Object.keys(edits[caseId] ?? {}).length;
  const reading = tab === "quote" && play.step < DONE;
  // What the checks caught, conflicts first, each with the row it sits on, so one click opens it.
  const rowOf = (f: Finding) => rows.findIndex((r) => rowPaths(r).some((p) => findingsFor(p, [f]).length > 0));
  const caught = checked.findings.filter((f, i, all) => all.findIndex((g) => g.path === f.path) === i)
    .map((f) => ({ f, at: rowOf(f) }))
    .sort((a, b) => (a.f.severity !== b.f.severity ? (a.f.severity === "error" ? -1 : 1) : (a.at < 0 ? 1e6 : a.at) - (b.at < 0 ? 1e6 : b.at)))
    .slice(0, 3).map(({ f, at }) => ({ f, path: at >= 0 ? rows[at].path ?? null : null }));
  return (
    <section className="panel" aria-label="Broker view">
      <div className="panel-top">
      <div className="panel-head">
        {reading ? (
          <p className="status status-reading"><strong>Reading {Math.max(0, play.step + 1)} of {rows.length}</strong>
            <span className="now">{rows[play.step] ? <>{rows[play.step].label}: <b>{rows[play.step].display || "blank"}</b></> : "the certificate"}</span></p>
        ) : (
          <p className={`status status-${checked.status}`} aria-live="polite">
            <strong>{own && checked.status === "clean" ? "No rule broken" : STATUS_LABEL[checked.status]}</strong>
            <span>{errs} value{errs === 1 ? "" : "s"} in conflict, {warns} to confirm{own ? ", none checked against a second read" : ""}</span>
          </p>
        )}
        <div className="panel-tools">
          {tab === "quote" && (
            <button className="btn btn-play" onClick={() => dispatch(actions.playToggle())} aria-label={play.playing ? "Pause the read" : reading ? "Resume the read" : "Replay the read"}>
              {play.playing ? "Pause" : reading ? "Resume" : "Replay"}</button>
          )}
          {checked.data.runs.length > 1 && <div className="seg" role="group" aria-label="Recorded run">
            {[1, 2, 3].map((n) => (
              <button key={n} className={run === n ? "is-on" : ""} aria-pressed={run === n} onClick={() => dispatch(navigate({ run: n }))}>Run {n}</button>
            ))}
          </div>}
          {nEdits > 0 && <button className="btn" onClick={() => dispatch(actions.resetEdits(caseId))}>Reset {nEdits} edit{nEdits === 1 ? "" : "s"}</button>}
        </div>
      </div>
      {reading && <div className="readbar" aria-hidden="true"><span style={{ width: `${(Math.max(0, play.step + 1) / Math.max(1, rows.length)) * 100}%` }} /></div>}
      {!reading && caught.length > 0 && (
        <ul className="caught" aria-label="What the checks caught">
          {caught.map(({ f, path }) => (
            <li key={`${f.check}:${f.path}`} className={`sev-${f.severity}`}>
              <button className="caught-pick" disabled={!path}
                onClick={() => path && dispatch(navigate({ tab: tab === "quote" || tab === "oaf" ? tab : "quote" }, { select: path, scroll: ".frow.is-on .frow-pick" }))}>
                <strong>{CHECK_LABEL[f.check] ?? f.check}.</strong> {f.message}</button>
            </li>
          ))}
        </ul>
      )}
      {isPreReform(checked.record) && tab !== "spec" && (
        <p className="reform-note">This policy started before July 1, 2026. Accident benefits it has today are optional on a new
          policy.{" "}<button className="inline-link" onClick={() => go("spec")}>See Same coverage</button></p>
      )}
      <div className="tabs" role="tablist" aria-label="Broker views">
        {tabs.map((t) => (
          <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls="tabpanel"
            tabIndex={tab === t.id ? 0 : -1} onKeyDown={onTabKey}
            className={tab === t.id ? "is-on" : ""} onClick={() => go(t.id)}>{t.label}</button>
        ))}
      </div>
      </div>
      <div id="tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
        {tab === "quote" && <QuoteTab />}
        {tab === "oaf" && <OafTab />}
        {tab === "spec" && <SpecTab />}
        {tab === "ask" && <AskTab />}
        {tab === "log" && !own && <LogTab />}
      </div>
    </section>
  );
}
