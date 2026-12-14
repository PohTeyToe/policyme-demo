# Switch Intake

Live: https://policyme-demo.vercel.app

**A switching driver's certificate pre-fills 5 of PolicyMe's 6 quote items.** PolicyMe's car insurance quote page lists what a quote needs ("What do you need to get a car insurance quote?", [policyme.com/car-insurance-quotes](https://www.policyme.com/car-insurance-quotes), read 2026-12-14, saved in [data/text/](data/text/policyme-car-insurance-quotes.txt)). The Ontario Certificate of Automobile Insurance the customer already holds answers two of the six in full (the VIN, year, make and body, and every coverage line) and three in part: names, address and driver details but no birth date; the current insurer, policy dates and chargeable claims but not earlier insurers; conviction counts but not their dates. The sixth, licence numbers, is never on it. The mapping and its FSRA data element numbers are in [data/policyme.json](data/policyme.json), and a test checks every quoted line against the saved page.

The first screen plays a recorded Claude read of a certificate into that list, row by row, with each value boxed on the page, and the checks catch the planted problem as it goes (C04's VIN check digit). Since July 1, 2026, every accident benefit except medical, rehabilitation and attendant care is optional on a new policy, and a policy from before that date renews with the benefits it has, so the demo also lists which benefits a like-for-like quote must ask about.

The first screen is a made-up driver's driveway: Gail in Sudbury pays $2,255 a year for her F-150 (certificate C04). Each line a cheaper quote could leave out (crash damage, theft and hail, extra medical care, underinsured-driver cover) is a choice; leaving one out takes its premium off the price, changes the headline ("A quote $873 cheaper can just be $873 less cover.") and changes the picture. The prices are C04's own premiums from the answer key ([src/lib/cover.ts](src/lib/cover.ts)), and a test checks they add up to her total.

A visitor can bring their own certificate: a PDF dropped on the page is read in the browser by pdf.js and a position reader for FSRA's 2026 layout ([src/lib/reader.ts](src/lib/reader.ts)), and the same rule checks run on it. No model runs on a visitor's PDF and nothing is uploaded.

Built by Abdallah Safi, [github.com/PohTeyToe](https://github.com/PohTeyToe) · [LinkedIn](https://www.linkedin.com/in/abdallah-safi). Code: https://github.com/PohTeyToe/policyme-demo. It is a job-application demo for PolicyMe's AI-Driven Full Stack role. PolicyMe didn't ask for it and isn't involved.

## What is real and what is made up

- **Real:** FSRA's 2026 certificate layout and its 240 data elements, OAF 1 (2026), the list of 55 OPCF and OEF forms (the endorsements that change an Ontario auto policy), FSRA's July 2026 accident benefit pages, AGCO's licence number rules, the ISO 3779 VIN check digit. Sources and retrieval dates are in [data/SOURCES.md](data/SOURCES.md).
- **Real:** the model runs. Claude Sonnet 5.5 through the Claude Code CLI, 2026-12-13, every attempt saved with its cost and time.
- **Made up:** all nine certificates. Insurers, broker, people, addresses, VINs and premiums are invented, and every PDF page says so.
- **Recorded:** the site replays the saved runs and calls no model, so a visitor needs no key. Broker edits re-run the checks live in the browser.
- **Real, PolicyMe's:** only their public car-quote page, quoted word for word (the six-item list and their driving-record sample rates). Nothing private of theirs is used.
- **In the browser, no model:** a PDF the visitor brings. The position reader reads all eight FSRA-layout certificates here with every value matching the answer key, and reads nothing from the letter-style C09 rather than guess (`src/lib/reader.test.ts`). Its values show as Unverified, because no second read checks them; the rule checks on them are real.

## How it works

```
certificate PDF
  -> pdfplumber: text, layout text, word positions          (Python, no model)
  -> extract: Claude fills a JSON schema, each value with its quote and page
  -> check: each value against its own cell, read from the PDF with no model
            (pipeline/source.py), and every printed row against the read, both ways;
            rating table read by position; VIN, dates, $200,000 minimum, DCPD and
            Collision, OPCF forms, totals, driver exclusion form, instructions in text
  -> retry once if a reading check failed; only the failed cells are replaced
  -> route: clean, confirm or conflict
```

The graph is LangGraph (`pipeline/graph.py`). The site (`src/`) is React, Redux Toolkit and TypeScript on Vite. It runs the same rule and table checks in TypeScript, and a test holds both versions to the same answers on 208 cases. That proves the two agree with each other, not that either is right.

The known-answer tests are the ones that test correctness. `pipeline/tests/test_fail_closed.py` and `src/lib/failclosed.test.ts` use two small certificates and a set of records typed out by hand, with answers worked out from those cells, and call only the public entry points (`all_checks`, `rule_checks`, `run_case`, `score_run`, `ruleChecks`, `parseInput`). They hold every reproduction from the second code review, and 16 of the 21 Python cases fail on the code before it. `pipeline/tests/test_known_answers.py` and `src/lib/known.test.ts` are older. Their answers are worked out by hand too, but their certificates come from this repo's own generator, so they are regression tests, not an independent check. Nine certificates I wrote are still not a measure of accuracy.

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

In set A, Claude put drivers in the wrong column of the rating table on C02 (runs 1, 2 and 3) and C07 (runs 1, 2 and 3). The values were real and on the page, so the quote check passed them. They showed as Filled on C02 and as Confirm on C07. A position-based table check and a merge-on-retry went in before set B. Set B ran on the same nine certificates right after set A, with those fixes, so it is tuned, not held out.

Still wrong in set B: C04 runs 1 and 3 read the increased medical, rehab and attendant care limit as blank (the key says $130,000) and showed it as Conflict. Grounding now compares each value with its own cell on the certificate, so a limit the page prints for a bought line can't come back blank unflagged. The old checks showed this blank as Filled. The change came from a code review of the grounding, not from this miss, but it was made after seeing it on the same nine certificates, so count it as tuned too.
<!-- results:end -->

The answer key's hash in `data/run_log.json` is SHA-256 over the key's JSON with sorted keys, so it doesn't change with line endings or spacing. To recompute it:

```
python -c "import json,hashlib;print(hashlib.sha256(json.dumps(json.load(open('data/answer_key.json')),sort_keys=True).encode()).hexdigest())"
```

## Run it

Needs Node 24 and, for the pipeline, Python 3.12.

```
npm install
npm test          # TypeScript checks vs Python, and the broker flow in jsdom
npm run build     # tests, typecheck, production build to dist/
npm start         # serves dist/ on http://localhost:5000
```

`npm run dev` starts the dev server on port 5000. `npm run readme` rewrites the Results section above from `public/data/index.json`, and a test fails the build if the two disagree.

The pipeline, to rebuild the data from scratch:

```
pip install -r pipeline/requirements.txt
python -m pytest -q pipeline/tests
python pipeline/fsra_sources.py        # FSRA forms list and data elements to JSON
python pipeline/cases.py               # made-up cases and the answer key
python pipeline/make_certificates.py   # PDFs, page images, page text
python pipeline/run.py --runs 3        # calls Claude through the Claude Code CLI (needs a signed-in CLI)
python pipeline/score.py --replay      # set B: today's graph on the recorded answers, no model call
python pipeline/score.py --runs-dir runs-a --out results-a-checks-v1.json
python pipeline/score.py --runs-dir runs-a --recheck --out results-a-checks-v2.json
python pipeline/export_site.py         # writes public/data/
```

## Limits

- Clean digital PDFs only. Phone photos and scans would need OCR, and the cell reader would need fuzzy matching.
- The cell reader knows two layouts. Any other layout gets the weaker quote check, which can't see a value the read left out, until someone writes its reader.
- Nine certificates I wrote prove the method, not the accuracy. Real numbers need real certificates labelled by a broker and kept out of tuning.
- The in-browser reader for a visitor's PDF knows only FSRA's 2026 layout and needs a text layer. Like the pipeline's cell reader it fails closed: a cell with wording it doesn't know, an amount with cents, a value printed twice or a value outside every automobile's column is refused as "Could not verify" with the reason. A PDF over six pages is refused, not cut short. No model reads a visitor's file, so its values stay unverified.
- No storage, server uploads, CRM or quoting hand-off. Auto only, no home.
- Nothing here is coverage advice.
