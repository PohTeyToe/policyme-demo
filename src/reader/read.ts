import { MAX_PDF_PAGES } from "./limits";
import { findFields, type Field, type Page } from "./fields";
import type { PDFPageProxy, PageViewport } from "pdfjs-dist";

type Update = (status: string) => void;

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return canvas;
}

async function finish(canvas: HTMLCanvasElement, fields: Field[], signal: AbortSignal, update: Update): Promise<Page> {
  const ocr = !fields.length;
  if (ocr) {
    update("Reading the image on your device…");
    const { recognize } = await import("./ocr");
    fields = await recognize(canvas, signal);
  }
  const { width, height } = canvas;
  const url = canvas.toDataURL("image/jpeg", .94);
  canvas.width = canvas.height = 0;
  return {width, height, url, fields, ocr};
}

async function textFields(page: PDFPageProxy, view: PageViewport, canvas: HTMLCanvasElement) {
  const { items, styles } = await page.getTextContent();
  const ctx = canvas.getContext("2d")!;
  return items.flatMap(item => {
    if (!("str" in item) || !item.str.trim()) return [];
    const [a,b,,,e,f] = item.transform;
    const [x,y] = view.convertToViewportPoint(e,f);
    const [right,baseline] = view.convertToViewportPoint(e+a,f+b);
    if (right <= x || Math.abs(baseline-y) > .01) return []; // upright text only
    const style = styles[item.fontName];
    const h = item.height * view.scale;
    const w = item.width * view.scale;
    if (!(w > 0 && h > 0)) return [];
    ctx.font = `${h}px ${style.fontFamily}`;
    const width = (pos: number) => ctx.measureText(item.str.slice(0,pos)).width;
    const total = width(item.str.length);
    return findFields({ text:item.str, x, y:y-(style.ascent || .85)*h, w, h }, pos => width(pos)/total);
  });
}

export async function readFile(file: File, signal: AbortSignal, update: Update) {
  if (file.size > 15 * 1024 * 1024) throw Error("Use a file under 15 MB.");
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
    const image = await createImageBitmap(file);
    const scale = Math.min(2, 2400/Math.max(image.width, image.height));
    const canvas = surface(image.width * scale, image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return [await finish(canvas, [], signal, update)];
  }
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) throw Error("Choose a PDF, JPEG, PNG or WebP.");
  const [pdf, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  signal.throwIfAborted();
  const task = pdf.getDocument({data: await file.arrayBuffer(), disableWorkerRendering:true, maxImageSize:16_000_000});
  const stop = () => { void task.destroy(); };
  signal.addEventListener("abort", stop, {once:true});
  try {
    const doc = await task.promise;
    const pages: Page[] = [];
    if (doc.numPages > MAX_PDF_PAGES) throw Error(`Select a certificate of up to ${MAX_PDF_PAGES} pages.`);
    for (let number = 1; number <= doc.numPages; number++) {
      signal.throwIfAborted();
      update(`Reading page ${number} of ${doc.numPages}…`);
      const page = await doc.getPage(number);
      const base = page.getViewport({scale:1});
      const view = page.getViewport({scale:2000/Math.max(base.width, base.height)});
      const canvas = surface(view.width, view.height);
      await page.render({canvas, viewport:view, annotationMode:pdf.AnnotationMode.DISABLE}).promise;
      const fields = await textFields(page,view,canvas);
      pages.push(await finish(canvas,fields,signal,update));
      page.cleanup();
    }
    return pages;
  } finally {
    signal.removeEventListener("abort", stop);
    if (!signal.aborted) await task.destroy();
  }
}
