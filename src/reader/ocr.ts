import { createWorker, OEM, PSM } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import language from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";
import { findFields } from "./fields";

// Resolve the bundled language directory on the site's own origin. No CDN, uploaded image, or browser database.
export async function recognize(canvas: HTMLCanvasElement, signal: AbortSignal) {
  signal.throwIfAborted();
  const langPath = new URL(".", new URL(language, window.location.href)).href;
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    langPath, workerPath, corePath, cacheMethod: "none", workerBlobURL: false,
  });
  const stop = () => { void worker.terminate(); };
  signal.addEventListener("abort", stop, {once:true});
  try {
    signal.throwIfAborted();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: "240" });
    const output = await worker.recognize(canvas, {}, {blocks:true});
    return (output.data.blocks ?? []).flatMap(b => b.paragraphs).flatMap(p => p.lines)
      .flatMap(line => line.words).flatMap(({text, bbox: box}) =>
        findFields({ text, x:box.x0, y:box.y0, w:box.x1-box.x0, h:box.y1-box.y0 }, pos => pos/text.length));
  } finally {
    signal.removeEventListener("abort", stop);
    if (!signal.aborted) stop();
  }
}
