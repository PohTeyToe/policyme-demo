import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpFromLine, CircleCheck, CircleAlert, FileText, LockKeyhole, Scan, Undo2, X } from "lucide-react";

import { checkField, type Field, type Page } from "./fields";
import { readFile } from "./read";
import "./reader.css";

function Verdict({ kind, value }: { kind: Field["kind"]; value: string }) {
  const problem = checkField(kind, value);
  return <div className={problem ? "verdict issue" : "verdict"} role="status">
    {problem ? <CircleAlert size={17}/> : <CircleCheck size={17}/>}
    {problem ?? (kind === "VIN" ? "VIN check digit matches." : "Format checks out. Confirm against the page.")}
  </div>;
}

function Manual() {
  const [vin, setVin] = useState("");
  return <div className="manual">
    <label htmlFor="test-vin">Or check a VIN</label>
    <input autoComplete="off" spellCheck={false} id="test-vin" value={vin} placeholder="Type or paste a VIN"
      onChange={e => setVin(e.target.value.toUpperCase())}/>
    {vin && <Verdict kind="VIN" value={vin}/>}
  </div>;
}

function PageImage({page, field, zoom}: {page: Page; field: Field; zoom: boolean}) {
  // The enlarged crop and the whole page use the same coordinates, even after an edit.
  const width = Math.min(page.width, Math.max(field.w*1.45, field.h*17));
  const height = Math.min(page.height, width*.25);
  const x = Math.max(0,Math.min(page.width-width, field.x+field.w/2-width/2));
  const y = Math.max(0,Math.min(page.height-height, field.y+field.h/2-height/2));
  return <svg className="scan" role="img" aria-label={`Original location of ${field.text}`}
    viewBox={zoom ? `${x} ${y} ${width} ${height}` : `0 0 ${page.width} ${page.height}`}>
    <image href={page.url} width={page.width} height={page.height}/>
    <rect x={field.x-3} y={field.y-2} width={field.w+6} height={field.h+4} fill="#ffdf5299"
      stroke="#e68000" strokeWidth={zoom?1:3} style={{mixBlendMode:"multiply"}}/>
  </svg>;
}

function Findings({pages, reset}: {pages: Page[]; reset: () => void}) {
  const [selected, select] = useState(0);
  const [edited, edit] = useState<Record<number, string>>({});
  const [whole, expand] = useState(false);
  const fields = useMemo(() => pages.flatMap((page, i) => page.fields.map(field => ({field, page, number:i+1})))
    .sort((a,b) => Number(b.field.kind === "VIN") - Number(a.field.kind === "VIN")), [pages]);
  if (!fields.length) return <div className="manual">
    <p>No recognizable fields. Try a clearer crop or a text PDF.</p>
    <button onClick={reset}>Choose another file</button>
  </div>;
  const {field, page, number} = fields[selected];
  const value = edited[selected] ?? field.text;
  return <>
    <div className="field-total"><b>{fields.length} candidate{fields.length === 1 ? "" : "s"}</b><button onClick={reset}>Clear file</button></div>
    <div className="findings">
      <div className="preview">
        <div className="preview-bar">Page {number} · {page.ocr ? "Image OCR" : "PDF text"}
          <button onClick={() => expand(!whole)}><Scan size={16}/>{whole ? "Zoom in" : "Full page"}</button>
        </div>
        <PageImage page={page} field={field} zoom={!whole}/>
        <label htmlFor="corrected">{field.kind} {value !== field.text && "· edited"}</label>
        <div className="correction">
          <input id="corrected" autoComplete="off" spellCheck="false" value={value}
            onChange={e => edit({...edited, [selected]:e.target.value})}/>
          {value !== field.text && <button aria-label="Undo change" onClick={() => edit({...edited,[selected]:field.text})}><Undo2 size={18}/></button>}
        </div>
        <Verdict kind={field.kind} value={value}/>
        <p>Check every match. The reader can miss text or misread a scan.</p>
      </div>
      <div className="candidates" aria-label="Values found">
        {fields.map(({field:f, number:n},i) => <button key={i} aria-pressed={selected === i}
          onClick={() => {select(i); expand(false);}}>
          <span>{f.kind} · p. {n}{edited[i] !== undefined && edited[i] !== f.text && " · edited"}</span>
          <strong>{edited[i] ?? f.text}</strong>
          {checkField(f.kind, edited[i] ?? f.text) && <CircleAlert size={16} aria-label="Review"/>}
        </button>)}
      </div>
    </div>
  </>;
}

export function Reader({file, close}: {file?: File; close: () => void}) {
  const modal = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState(file);
  const [pages,setPages] = useState<Page[]>();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {setInput(file);}, [file]);
  useEffect(() => {
    setPages(undefined);
    setError("");
    if (!input) return;
    const controller = new AbortController();
    setStatus("Opening on this device…");
    readFile(input, controller.signal, message => {
      if (!controller.signal.aborted) setStatus(message);
    }).then(result => {
      if (!controller.signal.aborted) setPages(result);
    }, e => {
      if (controller.signal.aborted) return;
      const issue = e instanceof Error && /^(Choose|Select|Use) /.test(e.message) ? e.message :
        "Couldn’t read this file. Try an unlocked PDF or a clear photo.";
      setError(issue);
    });
    return () => controller.abort();
  }, [input]);
  const clear = () => setInput(undefined);
  return <dialog className="reader" aria-labelledby="reader-title" ref={modal} onCancel={close}
    onClick={event => { if (event.target === modal.current) close(); }}
    onDrop={event => {event.stopPropagation(); event.preventDefault(); if (event.dataTransfer.files[0]) setInput(event.dataTransfer.files[0]);}}>
    <div className="reader-inner">
      <div className="reader-head">
        <h2 id="reader-title">Certificate reader</h2>
        <button aria-label="Close reader" onClick={close}><X size={21}/></button>
      </div>
      <div className="private"><LockKeyhole size={14}/> Your file stays in this tab. Closing clears the read.</div>
      {pages ? <Findings pages={pages} reset={clear}/> :
        input && !error ? <div className="reading"><p role="status">{status}</p><button onClick={clear}>Cancel</button></div> : <>
          {error && <p role="alert">{error}</p>}
          <input hidden ref={picker} type="file" accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={e => { setInput(e.target.files?.[0]); e.target.value = ""; }}/>
          <button className="drop" onClick={() => picker.current?.click()}>
            <ArrowUpFromLine/><b>Choose or drop a PDF or photo</b>
            <span>Find VINs, dates and amounts · Up to 15 MB</span>
          </button>
          <button className="example-file" onClick={async () => {
            try {
              const response = await fetch("/certs/C04.pdf");
              if (!response.ok) throw Error();
              setInput(new File([await response.blob()], "C04.pdf", {type:"application/pdf"}));
            } catch {setError("Couldn’t load the sample PDF.");}
          }}><FileText size={16}/> Read mock PDF C04</button>
          <Manual/>
        </>}
    </div>
  </dialog>;
}
