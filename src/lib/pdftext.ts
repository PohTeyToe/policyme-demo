// PDF bytes to positioned text items, with pdf.js passed in: the browser loads pdfjs-dist lazily with its
// worker, the tests load the legacy build in Node. Same code either way.
import type { Item, PageSize } from "./reader";

interface TextItem { str: string; transform: number[]; width: number; height: number }
interface PdfPage { getViewport(o: { scale: number }): { width: number; height: number }; getTextContent(): Promise<{ items: unknown[] }> }
export interface PdfDoc { numPages: number; getPage(n: number): Promise<PdfPage> }

export const MAX_PAGES = 6;

export async function pdfItems(doc: PdfDoc): Promise<{ items: Item[]; sizes: PageSize[] }> {
  // A certificate is two or three pages. A longer file is refused, not cut short: claims or forms on a
  // later page would go missing while the read looked complete.
  if (doc.numPages > MAX_PAGES) throw new Error(`That PDF has ${doc.numPages} pages. A certificate has two or three, so the reader stops at ${MAX_PAGES} rather than read part of it.`);
  const items: Item[] = [];
  const sizes: PageSize[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    sizes.push({ page: n, width: vp.width, height: vp.height });
    const tc = await page.getTextContent();
    for (const raw of tc.items) {
      const it = raw as TextItem;
      if (typeof it.str !== "string" || !it.str.trim()) continue;
      items.push({ page: n, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]), str: it.str });
    }
  }
  return { items, sizes };
}
