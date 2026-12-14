# Switch Intake: product note

Outcome: an engineering lead at PolicyMe opens the link and, before reading anything, watches a switching
driver's certificate fill PolicyMe's own quote list, sees a planted problem get caught, and can change a
value or drop their own PDF and watch the checks run again.

The finding on top: PolicyMe's car-quote page lists six things a quote needs. The certificate the customer
already holds starts five of them, two in full and three in part. Only licence numbers are never on it.

Wow moments, in order:
1. On load, a recorded Claude read plays row by row into PolicyMe's six items, each value boxed on the page, and C04's VIN check digit fails as it plays.
2. "Use the permit's VIN" fixes it in one click and the conflict clears. Ten certificates sit one click away, each with its own planted problem.
3. Drop a certificate PDF: pdf.js reads it in the browser, the values land in the same list with their boxes, and the rule checks run for real.
4. PolicyMe's own sample rates sit under "Driving history": a major conviction is +105% on their page, so a misread conviction count moves the quote.

Owner's bar, his words: "good presentation and flashy and functional and novel", "visual, interactive, fun", never "a useless bunch of nothing and text".

Anti-references: an intro of paragraphs and a "real and made up" box before any product (this demo's first version, scored 2 of 8 bar lines on 2026-12-14); a scoreboard of ratios on the first screen (Quminex).
