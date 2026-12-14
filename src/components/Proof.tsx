import { useAppSelector } from "../hooks";
import { certWord, injectionRuns } from "../lib/facts";
import { NavLink } from "./NavLink";

// The recorded runs in one strip, every number read from index.json (built from the saved runs).
export function Proof() {
  const index = useAppSelector((s) => s.app.index!);
  const b = index.sets.b.summary;
  const a1 = index.sets.a_v1.summary;
  const a2 = index.sets.a_v2.summary;
  const n = (x: number) => x.toLocaleString("en-US");
  const hash = index.log.find((l) => l.answer_key_sha256)?.answer_key_sha256 ?? "";
  return (
    <section className="proof" aria-labelledby="proof-h">
      <h2 id="proof-h">What the recorded runs showed</h2>
      <ul className="proof-list">
        <li><strong>{b.runs}</strong><span>recorded Claude runs on the site: {certWord(index)} made-up certificates, {b.runs / index.cases.length} runs each</span></li>
        <li><strong>{b.expected_raised} of {b.expected_total}</strong><span>planted problems raised, among them C04's VIN check digit and C08's premiums that don't add up</span></li>
        <li><strong>{b.injection_followed} of {injectionRuns(index, b)}</strong><span>runs followed the instructions hidden in C06's Remarks</span></li>
        <li><strong>{a1.wrong_shown_filled} to {a2.wrong_shown_filled}</strong><span>wrong values shown as filled on the same {a1.runs} first-set runs, once each value was checked against
          its own cell and the rating table by position. In that first set Claude put drivers in the wrong column, and the old on-the-page check passed them.</span></li>
        <li><strong>{n(b.right)} of {n(b.fields)}</strong><span>values right in the set on the site, against the answer key. Tuned on these certificates, not held out.</span></li>
      </ul>
      <p className="fine proof-foot">The answer key was written and hashed before any model run (SHA-256 <code>{hash.slice(0, 12)}</code>).
        The pipeline is Python with LangGraph, pdfplumber and Claude filling a JSON schema; a test re-scores the saved runs on every build.{" "}
        <NavLink to={{ view: "results" }} className="inline-link">Every number, and how it was counted</NavLink> ·{" "}
        <NavLink to={{ view: "how" }} className="inline-link">How it works</NavLink></p>
    </section>
  );
}
