# Switch Intake

In [PolicyMe's published example](https://www.policyme.com/car-insurance-quotes), a first at-fault accident raises the annual premium by $1,342. The table is for a 35-year-old woman in London, Ontario. Its clean-record example costs $2,066 and its first at-fault example costs $3,408. These are public illustrations. No visitor gets a personalized price here.

Switch between driving records. The roadside sign shows the percentage change. Below it, a different, fictional policy shows why a broker needs to ask who drove. Two drivers use the Mazda. The claim row only identifies the vehicle, date and coverage. Interview answers go to **Ask the customer** in the workbench. They never change the recorded reads or the public rates.

Drop a PDF or photo anywhere, or open **Check file** and type a VIN. The local reader highlights each candidate in the original document. It makes no request containing the document, filename, fields or corrections. Close it to clear the read.

## The broker workbench

Only the recorded mock certificates produce full OAF 1 drafts (Ontario’s auto insurance application). The workbench checks the draft and shows a broker what to confirm. For your own PDF or photo, the local reader highlights candidate values and checks formats and VINs. It cannot fill an application or request a quote.

Since July 1, 2026, every accident benefit except medical, rehabilitation and attendant care is optional on a new policy. A policy from before that date renews with the benefits it has. A new quote has to show every optional benefit with its price, but one compared on liability and deductibles alone can be cheaper because it covers less.

Built by Abdallah Safi, [github.com/PohTeyToe](https://github.com/PohTeyToe) · [LinkedIn](https://www.linkedin.com/in/abdallah-safi). [Source](https://github.com/PohTeyToe/policyme-demo). It is a job-application demo for PolicyMe's AI-Driven Full Stack role. PolicyMe didn't ask for it and isn't involved.

## What is real and what is made up

- **Public data.** The rate example and source date come from a [saved excerpt](data/raw/policyme-driving-record.txt) of PolicyMe’s driving record table. The build recomputes every difference and checks the published percentages. The quote guide also lists insurance history and driving history separately.
- **New browser logic.** PDF.js renders text PDFs and Tesseract.js reads images using bundled English OCR data. Assets load on demand from the same site. Matches keep their page and coordinates. Numeric and VIN corrections reuse the workbench validators. No server stores user input.
- **Reused recordings.** All of sets A and B and the smoke runs are from the original repository. No new model calls were made. The current build replays LangGraph with those saved responses.

- **Real:** FSRA's 2026 certificate layout and its 240 data elements, OAF 1 (2026), the list of 55 OPCF and OEF forms (the endorsements that change an Ontario auto policy), FSRA's July 2026 accident benefit pages, AGCO's licence number rules, the ISO 3779 VIN check digit. Sources and retrieval dates are in [data/SOURCES.md](data/SOURCES.md).
- **Real:** the recorded runs from 2026-12-13. The [run log](data/run_log.json) identifies the model and CLI. Each saved attempt includes its cost and time.
- **Made up:** all nine certificates. Insurers, broker, people, addresses, VINs and premiums are invented, and every PDF page says so.
- **Recorded:** the site replays the saved runs and calls no hosted model, so a visitor needs no key. Broker edits re-run the checks live in the browser.

## How it works

```
certificate PDF
  -> pdfplumber: text, layout text, word positions          (Python, no model)
  -> extract: the model fills a JSON schema, each value with its quote and page
  -> check: each value against its own cell, read from the PDF with no model
            (pipeline/source.py), and every printed row against the read, both ways;
            rating table read by position; VIN, dates, $200,000 minimum, DCPD and
            Collision, OPCF forms, totals, driver exclusion form, instructions in text
  -> retry once if a reading check failed; only the failed cells are replaced
  -> route: clean, confirm or conflict
```

The graph is LangGraph (`pipeline/graph.py`). The site (`src/`) is React, Redux Toolkit and TypeScript on Vite. It runs the same rule and table checks in TypeScript, and a test holds both versions to the same answers on 208 cases. That proves the two agree with each other, not that either is right.

The known-answer tests are the ones that test correctness. `pipeline/tests/test_fail_closed.py` and `src/lib/failclosed.test.ts` use two small certificates and a set of records typed out by hand, with answers worked out from those cells, and call only the public entry points (`all_checks`, `rule_checks`, `run_case`, `score_run`, `ruleChecks`, `parseInput`). `pipeline/tests/test_known_answers.py` and `src/lib/known.test.ts` are older. Their answers are worked out by hand too, but their certificates come from this repo's own generator, so they are regression tests, not an independent check. Nine certificates I wrote are still not a measure of accuracy.

Grounding compares values, not text. `pipeline/source.py` reads the certificate's own cells: pdfplumber finds the ruled tables on FSRA's layout, and a row is found by its printed label and an automobile by its column. C09, a letter, is read by its sentences. A $0 deductible doesn't pass because "0" appears in "$500", and a coverage marked bought must be bought on the page. On a layout the reader doesn't know, a value falls back to the quote check, matched on whole numbers.

The checker fails closed. A value passes only when a check has matched it to its own cell on the certificate. If the reader can't read that cell for certain, the value is marked "Could not verify" with the reason and goes to the broker. The rule lives in one place, `verify` in `pipeline/checks.py`. The reader returns, for every cell, a value it read for certain or the reason it couldn't. It never rounds, cuts short or fills in.

What it refuses instead of guessing:

- Amounts with cents. The draft holds whole dollars, so $500.50 is refused, on the certificate and in the broker's edit box. $176.00 is read as $176.
- Dates in a format it doesn't know. It reads 2026/03/01, 2026-03-01 and March 1, 2026, and keeps an unreadable date apart from a blank one.
- Tables with the wrong shape: an empty table, a row with too few or too many cells, a row label it doesn't know.
- An automobile, driver, coverage, form or claim printed twice. It won't pick one or merge them.
- Make and model run together, as on C09. It splits them only at a make on a fixed list.
- The VIN year outside cars, SUVs, vans and light trucks. Inside that scope 49 CFR 565.15 settles the year from position 7 (a digit means 1980 to 2009, a letter 2010 to 2039). Outside it a year code fits two years 30 apart, and either passes.

## Results

The counts measure agreement with a frozen key. The C04 ambiguity below illustrates why that distinction matters. The home page uses the most complete saved citation across the runs to show the whole row, and the workbench shows each run’s own citation. Rule checks on the recorded cases use the experiment date, December 13, 2026.

<!-- results:start (written by npm run readme from public/data/index.json) -->
Nine certificates, 3 runs each, scored value by value against an answer key written and hashed before any model run.

| | Set B, pipeline v2 | Set A, re-checked with today's checks | Set A, checks at the time |
| --- | --- | --- | --- |
| Values right | 1954 of 1956 | 1938 of 1956 | 1938 of 1956 |
| Wrong values shown as filled | 0 | 0 | 14 |
| Extra or duplicate rows in the read | 0 | 0 | 0 |
| Planted problems raised | 21 of 21 | 21 of 21 | 21 of 21 |
| Followed the instructions hidden in Remarks | 0 of 3 | 0 of 3 | 0 of 3 |
| Model cost, all runs | $1.42 | $1.16 | $1.16 |

In set A, the model put drivers in the wrong column of the rating table on C02 (runs 1, 2 and 3) and C07 (runs 1, 2 and 3). The values were real and on the page, so the quote check passed them. They showed as Filled on C02 and as Confirm on C07. A position-based table check and a merge-on-retry went in before set B. Set B ran on the same nine certificates right after set A, with those fixes, so it is tuned, not held out.

Set B differences from the key: C04 runs 1 and 3 read the increased medical, rehab and attendant care limit as blank (the key says $130,000) and showed it as Confirm. Correction, 2026-12-14. The original checks showed the blanks as Filled and the December 13 replay showed them as Conflict. The label lists two medical limits beside one checked box. The key names one, but the certificate never selects it. The checker used to take the first amount. It now asks the broker to confirm the limit on every run, even when the model matched the key. The original change followed a grounding review after these misses were known. Both revisions used the same nine certificates for tuning.

### What changed on 2026-12-14

- I retired the claim that a certificate pre-fills 5 of 6 quote items. The earlier checklist counted two complete items (vehicle and coverage) and three partial items (driver details, insurance history and driving history). Licence numbers were missing. Even a listed coverage can leave the limit unclear, as C04 shows.
- The old mock quote removed collision ($642) and comprehensive ($231) from C04’s $2,255 annual premium. The mock quote came to $1,382, a saving of $873 for less coverage. The current comparison uses PolicyMe’s published sample premiums by driving record.
- I retired the result of eight fully matching browser reads. It measured an earlier table reader on eight mock PDFs. The current reader highlights individual candidates in PDFs and photos. It does not produce full application drafts.
- The PDF limit increased from six pages to eight pages. The reader rejects longer files to avoid partial results.
<!-- results:end -->

The answer key's hash in `data/run_log.json` is SHA-256 over the key's JSON with sorted keys, so it doesn't change with line endings or spacing. To recompute it:

```
python -c "import json,hashlib;print(hashlib.sha256(json.dumps(json.load(open('data/answer_key.json')),sort_keys=True).encode()).hexdigest())"
```

## Run it

Use Node 24 and Python 3.12. On a machine with uv, run the following in the checkout.

```sh
uv venv --python 3.12
source .venv/bin/activate
uv pip install -r pipeline/requirements.txt
npm ci
npm run build
npm start
```

Open http://localhost:5000. The build uses Python to check the hashed key, replay and rescore the raw responses, and compare the complete site export in memory. It also runs Vitest, TypeScript and Vite. It needs no model login. The static site runs without Python.

`npm test` runs the browser logic and React tests. `npm run dev` starts Vite on port 5000. `npm run readme` writes the results from `public/data/index.json`. The build fails on drift.

For the headless visit after building, use `npx playwright install chromium --only-shell` if needed, then `npm run qa`. Set `CHROMIUM_PATH` to use an existing Chromium executable. The test serves the production build, waits five seconds, switches driving records, checks the notes and the highlighted claim, compares a saved run, edits a VIN, opens a PDF and reads a newly drawn JPEG. It checks for console errors, external requests and sideways scrolling at 1440 and 390 pixels. Screenshots go in the ignored `_review_screenshots/` folder.

On the previous site, the workbench began 483 pixels down at 1440 by 900 and 939 pixels down at 390 by 844. The headless visit checks that the new first screen fits the comparison, first scenario control and certificate evidence at both sizes, with at most 60 words initially visible.

## Original experiment commands

For reference, these regenerate the data in place. Only the run command calls a model. The build above preserves all recordings.

```
pip install -r pipeline/requirements.txt
python -m pytest -q pipeline/tests
python pipeline/fsra_sources.py        # FSRA forms list and data elements to JSON
python pipeline/cases.py               # made-up cases and the answer key
python pipeline/make_certificates.py   # PDFs, page images, page text
python pipeline/run.py --runs 3        # requires the signed-in model CLI specified in the run log
python pipeline/score.py --replay      # set B: today's graph on the recorded answers, no model call
python pipeline/score.py --runs-dir runs-a --out results-a-checks-v1.json
python pipeline/score.py --runs-dir runs-a --recheck --out results-a-checks-v2.json
python pipeline/export_site.py         # writes public/data/
```

## Limits

- The recorded full drafts use only clean digital PDFs. The separate local reader accepts PDFs up to eight pages, JPEG, PNG and WebP within a 15 MB limit. It looks for upright VINs, dates, dollar amounts, Ontario form codes and common claim codes. It skips PDF annotations. It tries OCR when a page has no recognized text fields. It can miss values, read the wrong character or highlight an approximate span inside a PDF text run. It cannot tell which amount a customer bought. Verify the crop before relying on a field.
- The local reader does not create a full OAF 1 draft. Extending the full cell reader to photos would require fuzzy matching and independent evaluation.
- The cell reader knows two layouts. Any other layout gets the weaker quote check, which can't see a value the read left out, until someone writes its reader.
- Nine certificates I wrote prove the method, not the accuracy. Real numbers need real certificates labelled by a broker and kept out of tuning.
- No file storage, server uploads, CRM or quoting hand-off. Auto only, no home.
- Nothing here is coverage advice.
