import { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "../hooks";
import { OWN } from "../route";
import { navigate, selectListStatus } from "../store";

export const STATUS_LABEL: Record<string, string> = { clean: "Clean read", confirm: "Broker to confirm", conflict: "Conflict" };

export function CaseList() {
  const dispatch = useAppDispatch();
  const { index, caseId, cases } = useAppSelector((s) => s.app);
  const statuses = useAppSelector(selectListStatus);
  const list = useRef<HTMLOListElement>(null);
  // The row scrolls sideways when it doesn't fit; keep the open certificate in view.
  useEffect(() => {
    const ol = list.current;
    const on = ol?.querySelector<HTMLElement>(".case.is-on");
    if (ol && on && ol.scrollWidth > ol.clientWidth) ol.scrollTo({ left: on.offsetLeft - 14 });
  }, [caseId, index]);
  if (!index) return <nav className="cases" aria-label="Certificates"><div className="skeleton list-skel" /></nav>;
  return (
    <nav className="cases" aria-label="Certificates">
      <ol className="case-list" ref={list}>
        {index.cases.map((c) => {
          const status = statuses[c.id];
          return (
            <li key={c.id}>
              <button className={`case${c.id === caseId ? " is-on" : ""}`} aria-current={c.id === caseId ? "true" : undefined}
                onClick={() => dispatch(navigate({ caseId: c.id, tab: "quote" }))}>
                <span className="case-id">{c.id}</span>
                <span className="case-title">{c.title}</span>
                <span className={`chip chip-${status}`}>{STATUS_LABEL[status]}</span>
              </button>
            </li>
          );
        })}
        <li>
          <button className={`case case-own${caseId === OWN ? " is-on" : ""}`} aria-current={caseId === OWN ? "true" : undefined}
            onClick={() => dispatch(navigate({ caseId: OWN, tab: "quote" }))}>
            <span className="case-id">+</span>
            <span className="case-title">{cases[OWN] ? cases[OWN].reader?.file : "Your own PDF"}</span>
            <span className="chip chip-own">Read in your browser</span>
          </button>
        </li>
      </ol>
      <p className="cases-note fine">Made-up certificates on FSRA's real layout (C09 is an insurer's letter). Claude's reads were recorded
        on 2026-12-13; the checks run live here.</p>
    </nav>
  );
}
