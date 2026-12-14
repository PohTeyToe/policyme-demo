import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Crop } from "../components/Panel";
import { NavLink } from "../components/NavLink";
import { dollars } from "../lib/rates";
import type { CaseData, SetSummary } from "../lib/types";

export function Audit({data, totals}: {data: CaseData; totals: SetSummary}) {
  const [active, setActive] = useState(0);
  const run = data.runs[active];
  const row = run.record.coverages.find(c => c.line === "increased_mrac")!;
  const path = `coverages[auto=${row.auto},line=${row.line}]`;
  const key = data.runs.flatMap(r => r.score.wrong).find(w => w.path === path+".limit")!;
  // Show the fullest saved citation across the reads so both amounts remain visible even on a blank read.
  const where = data.runs.map(r => r.where[path]).sort((a,b) => b.boxes.length-a.boxes.length)[0];
  const page = data.pages.find(p => p.page === where.page)!;
  const hold = run.grounding.some(f => f.path === key.path && f.check === "unverified");
  return <div className="audit">
    <h2>Which limit did they buy?</h2>
    <p>The model matched {totals.right.toLocaleString("en-CA")} of {totals.fields.toLocaleString("en-CA")} values in {totals.runs} recorded runs.
      This mock certificate lists two limits beside a single check mark.</p>
    <small>{data.id} · Page {page.page} · Cases reused for tuning</small>
    <Crop where={where} page={page}/>
    <div className="seg" role="group" aria-label="Compare recorded reads">
      {data.runs.map((r,i) => <button key={r.run} className={i===active ? "is-on" : ""} aria-pressed={i===active}
        onClick={() => setActive(i)}>Run {r.run}</button>)}
    </div>
    <p role="status">The model read <b>{row.limit === null ? "a blank" : dollars(row.limit)}</b>. The key says <b>{dollars(Number(key.key))}</b>.
      {hold && " Confirm with the insurer."}</p>
    <NavLink to={{caseId:data.id, run:run.run, tab:"oaf"}} opts={{select:path+".premium",scroll:".frow.is-on .frow-pick"}}>
      Inspect the decision <ArrowRight size={16}/>
    </NavLink>
  </div>;
}
