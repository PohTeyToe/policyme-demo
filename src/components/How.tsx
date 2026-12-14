import { REPO } from "../links";
import { useAppSelector } from "../hooks";
import { capital, certWord } from "../lib/facts";

const STEPS: { n: string; title: string; body: string }[] = [
  { n: "1", title: "Read the PDF", body: "pdfplumber pulls the text, a layout copy of it, and every word with its position. Python, no model." },
  { n: "2", title: "Extract", body: "Claude Sonnet 5.5 fills a fixed JSON schema. Every value comes with the exact words it was read from and the page number. Remarks are data; the prompt says never to follow them." },
  { n: "3", title: "Check", body: "Code reads the certificate itself, with no model: each cell of the PDF's ruled tables, or the sentences of the one letter-style certificate. Every value is compared with its own cell (the right coverage, automobile, driver and column), as a number or a date, never as text found somewhere on the page. It checks the other way too: a driver, a bought coverage or a form the page prints must be in the read, once. A position-based read of the rating table checks the driver columns. Then the rules: VIN check digit, dates, the $200,000 minimum, direct compensation (DCPD) and Collision, OPCF endorsement forms, totals, the driver exclusion form, instructions in text." },
  { n: "4", title: "Retry once", body: "If a reading check fails, Claude gets the reasons and reads again. Only the failed cells are replaced, one at a time. A problem in the document itself, like an expired policy, is never retried. It goes to the broker." },
  { n: "5", title: "Route", body: "Clean, confirm, or conflict. The broker sees each value with its source line, fixes what is wrong, and the checks run again." },
];

export function How() {
  const index = useAppSelector((s) => s.app.index!);
  const counts = index.counts;
  const nine = certWord(index);
  return (
    <main className="doc">
      <h1>How it works</h1>
      <p className="lede">A LangGraph graph in Python: extract, check, retry once if a reading check failed, route. It ran ahead of time. This
        page replays the saved runs and runs the same rule and table checks in TypeScript, so edits re-check in your browser. A test
        holds the two versions to the same answers on {counts.vectors} cases. That proves they agree with each other, not that either
        is right; hand-written cases with known answers test that, on both sides.</p>

      <ol className="steps">
        {STEPS.map((s) => (
          <li key={s.n}><span className="step-n" aria-hidden="true">{s.n}</span><div><h2>{s.title}</h2><p>{s.body}</p></div></li>
        ))}
      </ol>

      <h2>When the checker can't tell</h2>
      <p>A value passes only when a check has matched it to its own cell on the certificate. If the reader can't read that cell for
        certain, the value is marked Could not verify and goes to the broker with the reason, never through as filled.</p>
      <h3>Known limits: what it refuses instead of guessing</h3>
      <ul className="plain">
        <li>Amounts with cents. The draft holds whole dollars, so $500.50 is refused, on the certificate and in the edit box, never
          rounded. $176.00 is read as $176.</li>
        <li>Dates in a format it doesn't know. It reads 2026/03/01, 2026-03-01 and March 1, 2026. Anything else is unreadable, which it
          keeps apart from a blank cell.</li>
        <li>Tables with the wrong shape: an empty table, a row with too few or too many cells, a row label it doesn't know.</li>
        <li>An automobile, driver, coverage, form or claim printed twice. It won't pick one or merge them.</li>
        <li>Make and model run together, as on the letter (C09). It splits them only at a make on its fixed list.</li>
        <li>The VIN year outside cars, SUVs, vans and light trucks. There a year code fits two years 30 apart, and either passes.</li>
        <li>A layout it doesn't know. Then each value only gets the quote check, which can't see a value the read left out.</li>
      </ul>

      <h2>Why July 1, 2026 matters here</h2>
      <p>Since then, income replacement, non-earner, caregiver, housekeeping and the other accident benefits are optional. Only medical,
        rehabilitation and attendant care stay mandatory. A policy that predates the change renews with the benefits it has until the
        customer agrees in writing to drop them. A new policy starts from the new options. A new quote has to show every optional benefit
        and its price, but one compared on liability and deductibles alone can still come out cheaper because it covers less. The Same coverage tab exists for that case.</p>

      <h2>What is real and what is mock</h2>
      <ul className="plain">
        <li>Real: the FSRA certificate layout (AF-077E, 2026) and its {counts.elements} data elements, OAF 1 (AF-068, 2026), the list of {counts.forms} OPCF and OEF
          forms (the endorsements that change an Ontario auto policy), FSRA's July 2026 accident benefit pages, AGCO's licence number rules, the ISO 3779 VIN check digit.</li>
        <li>Real: the model runs. Claude Sonnet 5.5 through the Claude Code CLI, 2026-12-13, every attempt saved with cost and time.</li>
        <li>Made up: all {nine} certificates. Harbourline Mutual, Cedarpoint General, Larkfield Insurance and Kingsmere Insurance Brokers
          are invented names. People, addresses, VINs and premiums are invented. Each page is stamped as a made-up sample.</li>
        <li>PolicyMe's: only their public car-quote page, quoted word for word: the six things a quote needs, and their sample rates by
          driving record. Not their systems, data or documents. Nothing on this page claims to know how their quote flow works inside.</li>
        <li>In your browser, no model: a PDF you bring. pdf.js reads its text layer and a position reader written for FSRA's 2026 layout
          places each value and keeps its box. On the eight made-up certificates in that layout it reads every value the answer key
          has, and nothing else; on the letter (C09) it reads nothing rather than guess. Its values show as Unverified, since no second
          read checks them. The rule checks on them are the same ones as everywhere else.</li>
      </ul>

      <h2>If this were real</h2>
      <ul className="plain">
        <li>Uploads and scans. These certificates are clean digital PDFs. Phone photos need OCR first, and the cell reader then needs
          fuzzy matching. A layout the reader doesn't know falls back to a quote check, which is weaker.</li>
        <li>Storage. Each run, edit and broker decision would go to Postgres with the prompt version, so a bad read can be traced.</li>
        <li>Hand-off. The checked draft would go to the quoting system and the CRM. That glue is the part an n8n or Lambda flow does well.</li>
        <li>The answer key. {capital(nine)} certificates I wrote myself prove the method, not the accuracy. Real numbers need real certificates,
          labelled by a broker, kept out of tuning.</li>
        <li>Home. Same shape, different form. Not built.</li>
      </ul>

      <h2>Sources</h2>
      <ul className="plain src-list">
        <li><a href="https://www.fsrao.ca/certificate-automobile-insurance-ontario" target="_blank" rel="noreferrer">FSRA, Certificate of Automobile Insurance (Ontario)</a></li>
        <li><a href="https://www.fsrao.ca/oaf-1-ontario-application-automobile-insurance-owners-form" target="_blank" rel="noreferrer">FSRA, OAF 1 Ontario Application for Automobile Insurance</a></li>
        <li><a href="https://www.fsrao.ca/industry/auto-insurance/forms-auto-insurance" target="_blank" rel="noreferrer">FSRA, auto insurance forms (OPCF and OEF list)</a></li>
        <li><a href="https://www.fsrao.ca/industry/auto-insurance/changes-statutory-accident-benefits-coverage-ontario-july-1-2026" target="_blank" rel="noreferrer">FSRA, changes to accident benefits coverage, July 1, 2026</a></li>
        <li><a href="https://www.fsrao.ca/industry/auto-insurance/changes-statutory-accident-benefits-coverage-ontario-july-1-2026/fsra-auto-reform-accident-benefits-optionality-qa-insurers" target="_blank" rel="noreferrer">FSRA, accident benefits optionality Q&A for insurers (updated October 14, 2026)</a></li>
        <li><a href="https://www.agco.ca/en/alcohol/information-sheet-checking-id" target="_blank" rel="noreferrer">AGCO, checking ID (Ontario licence number)</a></li>
        <li><a href="https://www.policyme.com/car-insurance-quotes" target="_blank" rel="noreferrer">PolicyMe, car insurance quotes</a> (read 2026-12-14)</li>
      </ul>
      <p className="src">FSRA and AGCO retrieved 2026-12-13. The pipeline, prompts, answer key and every saved run are in the repository:{" "}
        <a href={REPO}>github.com/PohTeyToe/policyme-demo</a>.</p>
    </main>
  );
}
