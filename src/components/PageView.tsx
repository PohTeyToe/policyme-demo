import { useEffect, useState } from "react";
import { useAppSelector } from "../hooks";
import { selectChecked } from "../store";
import { whereFor } from "../lib/where";

export function PageView() {
  const checked = useAppSelector(selectChecked);
  const { selected, run } = useAppSelector((s) => s.app);
  const data = checked!.data;
  const r = data.runs.find((x) => x.run === run) ?? data.runs[0];
  const w = whereFor(r.where, selected);
  const [page, setPage] = useState(1);
  useEffect(() => { if (w) setPage(w.page); }, [w]);
  useEffect(() => { setPage(1); }, [data.id]);
  const pg = data.pages.find((p) => p.page === page) ?? data.pages[0];
  return (
    <section className="pageview" aria-label={`Certificate ${data.id}, page ${pg.page}`}>
      <div className="pv-head">
        <div>
          <h2 className="pv-title">{data.id}: {data.title}</h2>
          <p className="pv-planted"><span className="tag">Planted</span> {data.planted}</p>
        </div>
        <div className="pv-tools">
          {data.pages.length > 1 && (
            <div className="seg" role="group" aria-label="Page">
              {data.pages.map((p) => (
                <button key={p.page} className={p.page === pg.page ? "is-on" : ""} aria-pressed={p.page === pg.page}
                  onClick={() => setPage(p.page)}>Page {p.page}</button>
              ))}
            </div>
          )}
          <a className="text-link" href={data.pdf} target="_blank" rel="noreferrer">Open the PDF</a>
        </div>
      </div>
      <div className="pv-sheet">
        <img src={pg.image} alt={`Made-up certificate ${data.id}, page ${pg.page}`} width={Math.round(pg.width * 120 / 72)}
          height={Math.round(pg.height * 120 / 72)} />
        {w && w.page === pg.page && w.boxes.map((b, i) => (
          <span key={i} className="hl" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />
        ))}
      </div>
      <p className="pv-hint">{w ? <>Highlighted: the line Claude quoted for this value. Code found it in the PDF's own words.</>
        : <>Pick a value in the draft to see the line it came from.</>}</p>
    </section>
  );
}
