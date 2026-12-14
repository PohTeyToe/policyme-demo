// PDF bytes to positioned text items, with pdf.js passed in: the browser loads pdfjs-dist lazily with its
// worker, the tests load the legacy build in Node. Same code either way.
import type { Item, PageSize } from "./reader";

interface TextItem { str: string; transform: number[]; width: number; height: number }
interface PdfPage { getViewport(o: { scale: number }): { width: number; height: number }; getTextContent(): Promise<{ items: unknown[] }> }
export interface PdfDoc { numPages: number; getPage(n: number): Promise<PdfPage> }

export const MAX_PAGES = 6;

export async function pdfItems(doc: PdfDoc): Promise<{ items: Item[]; sizes: PageSize[] }> {
  const items: Item[] = [];
  const sizes: PageSize[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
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
