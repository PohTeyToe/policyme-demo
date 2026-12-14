import { useAppDispatch, useAppSelector } from "../hooks";
import { navigate, selectListStatus } from "../store";

export const STATUS_LABEL: Record<string, string> = { clean: "Clean read", confirm: "Broker to confirm", conflict: "Conflict" };

export function CaseList() {
  const dispatch = useAppDispatch();
  const { index, caseId } = useAppSelector((s) => s.app);
  const statuses = useAppSelector(selectListStatus);
  if (!index) return <nav className="cases" aria-label="Certificates"><div className="skeleton list-skel" /></nav>;
  return (
    <nav className="cases" aria-label="Certificates">
      <h2 className="cases-title">Made-up certificates</h2>
      <select aria-label="Choose a mock certificate" value={caseId} onChange={e => dispatch(navigate({caseId:e.target.value}))}>
        {index.cases.map(c => <option key={c.id} value={c.id}>{c.id} · {c.title} ({STATUS_LABEL[statuses[c.id]]})</option>)}
      </select>
      <ol className="case-list">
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
