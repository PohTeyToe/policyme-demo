import { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "../hooks";
import { navigate, selectListStatus } from "../store";

export const STATUS_LABEL: Record<string, string> = { clean: "Clean read", confirm: "Broker to confirm", conflict: "Conflict" };

export function CaseList() {
  const dispatch = useAppDispatch();
  const { index, caseId } = useAppSelector((s) => s.app);
  const statuses = useAppSelector(selectListStatus);
  const list = useRef<HTMLOListElement>(null);
  // On a phone the list scrolls sideways; keep the open certificate in view.
  useEffect(() => {
    const ol = list.current;
    const on = ol?.querySelector<HTMLElement>(".case.is-on");
    if (ol && on && ol.scrollWidth > ol.clientWidth) ol.scrollTo({ left: on.offsetLeft - 14 });
  }, [caseId, index]);
  if (!index) return <nav className="cases" aria-label="Certificates"><div className="skeleton list-skel" /></nav>;
  return (
    <nav className="cases" aria-label="Certificates">
      <h2 className="cases-title">Made-up certificates</h2>
      <ol className="case-list" ref={list}>
        {index.cases.map((c) => {
          const status = statuses[c.id];
          return (
            <li key={c.id}>
              <button className={`case${c.id === caseId ? " is-on" : ""}`} aria-current={c.id === caseId ? "true" : undefined}
                onClick={() => dispatch(navigate({ caseId: c.id }))}>
                <span className="case-id">{c.id}</span>
                <span className="case-title">{c.title}</span>
                <span className={`chip chip-${status}`}>{STATUS_LABEL[status]}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
