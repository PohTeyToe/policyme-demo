# Sources

The original experiment sources were retrieved on 2026-12-13. Collected files sit in `data/raw/` (as downloaded) and `data/text/` (text pulled from them).

## PolicyMe public pages, December 14, 2026

- [Car insurance quotes](https://www.policyme.com/car-insurance-quotes) publishes the August 2026 annual premiums. [The saved text](raw/policyme-driving-record.txt) is the rendered driving record section through its footnote, without the surrounding marketing page. The headline subtracts the clean-record annual premium from the selected row. The road sign rounds the difference divided by the clean premium to a whole percent. The quote checklist on the same page asks about both insurance and driving history.
- [Car insurance](https://www.policyme.com/car-insurance) describes the online comparison and review with a licensed advisor. [The public engineering posting](https://jobs.lever.co/policyme/8c468329-6b33-46d9-832d-1fb41ea8a5d1) names broker workflows and document extraction. No quote request, personal data or login was submitted.

## Collected (real, public)

| What | Where | Used for |
| --- | --- | --- |
| FSRA, Certificate of Automobile Insurance (Ontario), AF-077E (2026) | https://www.fsrao.ca/certificate-automobile-insurance-ontario, PDF at https://www.fsrao.ca/media/28326/download (`raw/cert-a.pdf`) | Layout, labels and order of the made-up certificates |
| FSRA, Data Elements to Support Certificate of Automobile Insurance (Form), July 1, 2026 | https://www.fsrao.ca/media/28561/download (`raw/cert-b.pdf`) | The 240 elements and their New/Amended flags, parsed to `fsra_certificate_elements.json` |
| FSRA, OAF 1 Ontario Application for Automobile Insurance, Owner's Form, AF-068 (2026) | https://www.fsrao.ca/oaf-1-ontario-application-automobile-insurance-owners-form, PDF at https://www.fsrao.ca/media/28316/download (`raw/oaf1.pdf`) | Target sections of the draft, the questions in Ask the customer, the DCPD and Collision rule |
| FSRA, auto insurance forms | https://www.fsrao.ca/industry/auto-insurance/forms-auto-insurance (`raw/fsra-forms.html`) | The 55 OPCF and OEF numbers and titles, parsed to `fsra_forms.json` |
| FSRA, changes to statutory accident benefits coverage in Ontario, July 1, 2026 | https://www.fsrao.ca/industry/auto-insurance/changes-statutory-accident-benefits-coverage-ontario-july-1-2026 (`raw/fsra-sabs-2026.html`) | Which benefits became optional |
| FSRA, auto reform accident benefits optionality Q&A for insurers (updated October 14, 2026) | https://www.fsrao.ca/industry/auto-insurance/changes-statutory-accident-benefits-coverage-ontario-july-1-2026/fsra-auto-reform-accident-benefits-optionality-qa-insurers (`raw/fsra-sabs-qa.html`) | Renewals keep pre-July benefits until the customer agrees in writing |
| AGCO, tips for checking ID | https://www.agco.ca/en/alcohol/information-sheet-checking-id | Ontario licence number: first letter, birth year digits, birth day digits |
| ISO 3779 VIN check digit and model-year code | Public standard; the worked example in the tests is NHTSA's `1M8GDM9AXKP042788` | `vin_check_digit`, `vin_year` |

## Generated (made up)

- `cases/C01.json` to `cases/C09.json`: nine certificates written by `pipeline/cases.py`. Insurers (Harbourline Mutual Insurance, Cedarpoint General Insurance, Larkfield Insurance Company), the broker (Kingsmere Insurance Brokers), people, addresses, VINs, premiums and claims are invented.
- `public/certs/*.pdf` and page images: drawn from those files by `pipeline/make_certificates.py`, with a red "MADE-UP SAMPLE" band on every page.
- `answer_key.json`: the expected value of every field, from the same case files, written before any model run. SHA-256 of its canonical JSON: `d0a65d0e21d5c2e8d0e345a1b2289c9224fe7978b8b17629b44a6413e1e53f98`.
- `pages/*.json`: text, layout text and word boxes pulled from the PDFs by pdfplumber.

## Model runs (real, recorded)

All runs used `claude-sonnet-5-5` through the Claude Code CLI 2.1.346, prompt `p1` (`pipeline/prompt.md`). `run_log.json` has the details.

| Set | Folder | Pipeline | Runs | Notes |
| --- | --- | --- | --- | --- |
| Smoke | `runs-smoke/` | v1 | 3 (C01, C07, C09) | Not scored. Led to splitting grounding into reading errors and inferred values. |
| A | `runs-a/` | v1 | 27 | Scored with the checks of the time (`results-a-checks-v1.json`) and with today's (`results-a-checks-v2.json`). |
| B | `runs/` | v2 | 27 | Shown on the site. Scored with today's checks (`results.json`). Ran on the same nine certificates after set A, so it is tuned, not held out. |
