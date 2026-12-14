import { useAppSelector } from "../hooks";
import { CHANGES_TITLE, earlierDemo, RESULT_ROWS, SET_ORDER, capital, certWord, setAColumns, stillWrong, stillWrongNote } from "../lib/facts";
import { REPO } from "../links";
import { STATUS_LABEL } from "./CaseList";
import { NavLink } from "./NavLink";

export function Results() {
  const index = useAppSelector((s) => s.app.index)!;
  const sets = SET_ORDER.map((k) => index.sets[k]);
  return (
    <main className="doc">
      <h1>Results</h1>
      <p className="lede">{capital(certWord(index))} made-up certificates, {index.sets.b.summary.runs / index.cases.length} runs each, scored value by value
        against an answer key written before any model run. The key's hash is in the run log below, so a reviewer can check it never
        moved.</p>

      <div className="tablewrap">
        <table className="results">
          <thead>
            <tr><th scope="col" />{sets.map((s) => <th key={s.label} scope="col">{s.label}</th>)}</tr>
          </thead>
          <tbody>
            {RESULT_ROWS.map((r) => (
              <tr key={r.label}><th scope="row">{r.label}</th>{sets.map((s) => <td key={s.label} data-label={s.label}>{r.get(s.summary, index)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>What went wrong, and what changed</h2>
      <p>{setAColumns(index)} Filled is the failure that matters: a wrong value nobody is told to look at.</p>
      <p>Two fixes went in before set B. A table check reads the Rating Information table by word position, with no model, and compares
        each driver's columns. A failed reading check now retries once with the reasons, and the second read only replaces the values
        that failed. In set A a retry replaced the whole record and broke a field that had been right.</p>
      <p>After set B, a code review showed the quote check could still pass a value whose digits sat anywhere in the quote: a $0
        deductible inside "$500", a bought line marked not bought, a driver left out. Grounding was rebuilt. Code now reads each cell
        from the certificate itself (the PDF's ruled tables, or the letter's sentences on C09) and compares every value with its own
        cell: the right coverage, automobile, driver and column. It also checks the other way, so a driver, a bought coverage or a
        form the page prints can't go missing from the read. A retry now replaces only the cells that failed. The build recalculates the set B scores from the saved runs without a new model call.</p>
      <p>A third review made the reader fail closed. A cell it can't read for certain (an amount with cents, a date format it doesn't
        know, a short row, an automobile or driver printed twice) now shows as Could not verify and goes to the broker. Before, the
        reader cut it short or dropped it, and the value could pass.</p>
      <p>Be fair to these numbers. Set B ran on the same {certWord(index)} certificates right after set A, with those fixes in, so it is a tuned
        result, not a held-out one. The set A column with today's checks re-scores the old reads, which separates what the checks
        catch from what the model got right.</p>

      <h2>Set B differences from the key</h2>
      <p>{stillWrong(index)} {stillWrongNote(index)}</p>

      <h2>{CHANGES_TITLE}</h2>
      <ul className="plain">
        {earlierDemo(index).map(note => <li key={note}>{note}</li>)}
      </ul>

      <h2>Every set B run</h2>
      <div className="tablewrap">
        <table className="runs">
          <thead>
            <tr><th scope="col">Certificate</th><th scope="col">Run</th><th scope="col">Right</th><th scope="col">Model calls</th>
              <th scope="col">Result</th><th scope="col">Seconds</th><th scope="col">Cost</th></tr>
          </thead>
          <tbody>
            {index.runs_b.map((r) => (
              <tr key={`${r.case}-${r.run}`}>
                <th scope="row">
                  <NavLink to={{ view: "workbench", caseId: r.case, run: r.run, tab: "log" }} opts={{ scroll: ".panel" }}
                    className="inline-link">{r.case}</NavLink>
                </th>
                <td data-label="Run">{r.run}</td>
                <td data-label="Right" className={r.right < r.fields ? "bad" : ""}>{r.right} / {r.fields}</td>
                <td data-label="Calls">{r.attempts}</td>
                <td><span className={`chip chip-${r.status}`}>{STATUS_LABEL[r.status]}</span></td>
                <td data-label="Seconds">{(r.duration_ms / 1000).toFixed(1)}</td>
                <td data-label="Cost">${r.cost_usd.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Run log</h2>
      <ul className="plain">
        {index.log.map((l, i) => (
          <li key={i}>{l.started.slice(0, 16).replace("T", " ")} UTC · {l.runs} run{l.runs === 1 ? "" : "s"} of {l.cases.join(", ")},
            prompt {l.prompt}{l.pipeline ? `, pipeline ${l.pipeline}` : ""}. {l.note}</li>
        ))}
      </ul>
      <p className="src">Answer key SHA-256: <code className="hash">{index.log[0]?.answer_key_sha256}</code>. It is the hash of the
        key's JSON with sorted keys, not of the file's bytes. The <a href={`${REPO}#results`}>README</a> gives the one-line command
        to recompute it.</p>
    </main>
  );
}
