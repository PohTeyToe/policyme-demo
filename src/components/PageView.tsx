import { useEffect, useState } from "react";
import { useAppSelector } from "../hooks";
import { OWN } from "../route";
import { DONE, selectChecked, selectPlayRows } from "../store";
import { whereFor } from "../lib/where";
import { OwnDrop } from "./OwnDrop";

export function PageView() {
  const checked = useAppSelector(selectChecked);
  const { selected, run, play } = useAppSelector((s) => s.app);
  const rows = useAppSelector(selectPlayRows);
  const data = checked!.data;
  const own = data.id === OWN;
  const r = data.runs.find((x) => x.run === run) ?? data.runs[0];
  // While the read plays, the page follows it; after that, it follows what the visitor picks.
  const playing = play.step >= 0 && play.step < DONE;
  const w = whereFor(r.where, playing ? rows[play.step]?.path ?? null : selected);
  const [page, setPage] = useState(1);
  useEffect(() => { if (w) setPage(w.page); }, [w]);
  useEffect(() => { setPage(1); }, [data.id, data.pdf]);
  const pg = data.pages.find((p) => p.page === page) ?? data.pages[0];
  const rd = data.reader;
  return (
    <section className="pageview" aria-label={pg ? `Certificate ${own ? "you brought" : data.id}, page ${pg.page}` : "Your values"}>
      <div className="pv-head">
        <div>
          <h2 className="pv-title">{own ? rd?.file : `${data.id}: ${data.title}`}</h2>
          {own ? (
            <p className="pv-planted fine">{rd?.layout === "typed" ? "No PDF. Type each value in the list; the checks run as you save."
              : rd?.layout === "fsra" ? `The in-browser reader placed ${rd.found} values and boxed each one on the page. Unverified: no second read checks them.`
                : rd?.text ? "Not FSRA's 2026 certificate layout, so the reader placed nothing rather than guess. Type the values in the list."
                  : "No text layer (a scan?), so the reader placed nothing. Scans need OCR first. Type the values in the list."}</p>
          ) : (
            <p className="pv-planted"><span className="tag">Planted</span> {data.planted}</p>
          )}
        </div>
        <div className="pv-tools">
          {data.pages.length > 1 && (
            <div className="seg" role="group" aria-label="Page">
              {data.pages.map((p) => (
                <button key={p.page} className={p.page === pg?.page ? "is-on" : ""} aria-pressed={p.page === pg?.page}
                  onClick={() => setPage(p.page)}>Page {p.page}</button>
              ))}
            </div>
          )}
          {data.pdf && <a className="text-link" href={data.pdf} target="_blank" rel="noreferrer">Open the PDF</a>}
        </div>
      </div>
      {pg ? (
        <div className={`pv-sheet${playing ? " is-playing" : ""}`}>
          <img src={pg.image} alt={own ? `Your PDF, page ${pg.page}` : `Made-up certificate ${data.id}, page ${pg.page}`}
            width={Math.round(pg.width * 120 / 72)} height={Math.round(pg.height * 120 / 72)} />
          {w && w.page === pg.page && w.boxes.map((b, i) => (
            <span key={i} className="hl" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />
          ))}
          {playing && w && w.page === pg.page && w.boxes[0] && <span className="scan" style={{ top: `${w.boxes[0].y * 100}%` }} aria-hidden="true" />}
        </div>
      ) : <OwnDrop />}
      {pg && (
        <p className="pv-hint fine">{w ? (own ? <>Highlighted: where the reader found this value on your page.</>
          : <>Highlighted: the line Claude quoted for this value. Code found it in the PDF's own words.</>)
          : <>Pick a value in the list to see where it came from.</>}</p>
      )}
    </section>
  );
}
