// A visitor's PDF to one more certificate on the bench, all in the browser: pdf.js reads the text
// layer and draws the pages, reader.ts places the values. Nothing is uploaded and no model runs.
import { OWN } from "../route";
import { pdfItems, type PdfDoc } from "./pdftext";
import { readCertificate } from "./reader";
import type { CaseData, CertRecord, CoverageRow, Field, Finding } from "./types";

export const MAX_BYTES = 10 * 1024 * 1024;

const ownCase = (record: CertRecord, where: CaseData["runs"][number]["where"], pages: CaseData["pages"], pdf: string,
  reader: NonNullable<CaseData["reader"]>, grounding: Finding[] = []): CaseData => ({
  id: OWN, title: reader.file, planted: "", layout: reader.layout === "fsra" ? "fsra2026" : "prose", pdf, pages, table: {}, reader,
  runs: [{ run: 1, model: "none", pipeline: "in-browser reader", started: new Date().toISOString(), attempts: [], record,
    replay_note: null, grounding, where, score: { fields: 0, right: 0, wrong: [] } }],
});

export async function readPdf(file: Blob, name: string): Promise<CaseData> {
  if (file.size > MAX_BYTES) throw new Error("That file is over 10 MB. A certificate is usually under 1 MB.");
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data: bytes.slice() });
  let doc;
  try {
    doc = await task.promise;
  } catch {
    throw new Error("That file didn't open as a PDF.");
  }
  let got;
  try { got = await pdfItems(doc as unknown as PdfDoc); } catch (e) { await task.destroy(); throw e; }
  const { items, sizes } = got;
  const read = readCertificate(items, sizes);
  const pages: CaseData["pages"] = [];
  for (const s of sizes) {
    const page = await doc.getPage(s.page);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
    pages.push({ page: s.page, width: s.width, height: s.height, image: canvas.toDataURL("image/png") });
  }
  await task.destroy();
  // One visitor PDF at a time: the last one's link is released when the next is read.
  if (lastPdf) URL.revokeObjectURL(lastPdf);
  const pdf = (lastPdf = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })));
  // Nothing placed: keep the pages on screen and give the visitor the blank form to type into.
  const record = read.found ? read.record : blankRecord();
  // A cell the reader refused shows as "Could not verify", the pipeline's own wording for it.
  const grounding: Finding[] = read.refused.map((r) => ({ check: "unverified", severity: "warn", path: r.path,
    message: `Could not verify against the certificate (page ${r.page}): ${r.reason}.` }));
  return ownCase(record, read.where, pages, pdf, { file: name, found: read.found, layout: read.layout, text: items.length > 0 }, grounding);
}
let lastPdf = "";

// One car, one driver and the usual lines, all blank, for the visitor to type into.
function blankRecord(): CertRecord {
  const f = (): Field<null> => ({ value: null, quote: null, page: null });
  const line = (l: string): CoverageRow => ({ auto: 1, line: l, selected: true, limit: null, deductible: null, premium: null, quote: "", page: 1 });
  const record: CertRecord = {
    policy: { insurer: f(), policy_number: f(), effective_date: f(), expiry_date: f(), date_prepared: f(), broker: f() },
    named_insured: { name: f(), address: f() },
    autos: [{ auto: 1, model_year: f(), make: f(), model_body: f(), vin: f(), purchase_price: f(), annual_km: f(), commute_km: f(), lienholder: f() }],
    drivers: [{ driver: 1, name: f(), age: f(), marital_status: f(), years_licensed: f(), principal: { value: "1", quote: null, page: null },
      secondary: { value: "", quote: null, page: null }, occasional: { value: "", quote: null, page: null }, excluded: { value: "", quote: null, page: null },
      conv_serious: f(), conv_major: f(), conv_minor: f() }],
    coverages: ["bodily_injury", "property_damage", "ab_standard", "uninsured_automobile", "dcpd", "collision", "comprehensive"].map(line),
    endorsements: [], claims: [],
    premiums: { autos: [{ auto: 1, total: f() }], total_policy_premium: f() },
    remarks: null,
  };
  return record;
}

// No PDF: the blank form.
export const blankCase = (): CaseData => ownCase(blankRecord(), {}, [], "", { file: "Typed by you", found: 0, layout: "typed", text: false });
