import { useRef, useState, type DragEvent } from "react";
import { useAppDispatch } from "../hooks";
import { blankCase, readPdf } from "../lib/ownpdf";
import { OWN } from "../route";
import { actions, navigate } from "../store";

// Bring your own certificate: a PDF read in this browser, a made-up one run through the same reader, or a blank form.
export function OwnDrop() {
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  const working = useRef(false); // state lags a render; two drops in one tick must not both start
  const [over, setOver] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const open = (data: Parameters<typeof actions.addOwn>[0]) => {
    dispatch(actions.addOwn(data));
    dispatch(navigate({ caseId: OWN, tab: "quote" }, { scroll: ".work" }));
  };
  const once = async (job: () => Promise<void>) => {
    if (working.current) return;
    working.current = true; setBusy(true); setMsg(null);
    try { await job(); } finally { working.current = false; setBusy(false); }
  };
  const read = (file: Blob, name: string) => once(async () => {
    try { open(await readPdf(file, name)); } catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't read that file."); }
  });
  const sample = (id: string) => once(async () => {
    try {
      const r = await fetch(`/certs/${id}.pdf`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      open(await readPdf(await r.blob(), `${id}.pdf (made up), through the same reader`));
    } catch (e) { setMsg(`Couldn't load the sample: ${e instanceof Error ? e.message : e}`); }
  });
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) read(f, f.name);
  };
  return (
    <div className={`drop${over ? " is-over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)} onDrop={onDrop} aria-busy={busy}>
      <p className="drop-h">Bring your own certificate</p>
      <label className="btn btn-primary drop-pick">
        {busy ? "Reading..." : "Choose a PDF"}
        <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f, f.name); e.target.value = ""; }} />
      </label>
      <p className="drop-or">or drop an Ontario auto certificate here.</p>
      <p className="drop-try">No certificate handy? <button className="inline-link" disabled={busy} onClick={() => sample("C08")}>Read made-up C08</button>{" "}
        or <button className="inline-link" disabled={busy} onClick={() => open(blankCase())}>type the values</button>.</p>
      <p className="fine">Read in this browser by pdf.js and a position reader for FSRA's 2026 layout. No model, nothing uploaded.
        The rule checks run for real on what it reads or what you type.</p>
      {msg && <p className="drop-err" role="alert">{msg}</p>}
    </div>
  );
}
