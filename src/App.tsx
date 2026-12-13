import { useEffect, useRef } from "react";
import { CaseList } from "./components/CaseList";
import { How } from "./components/How";
import { NavLink } from "./components/NavLink";
import { PageView } from "./components/PageView";
import { Panel } from "./components/Panel";
import { Results } from "./components/Results";
import { useAppDispatch, useAppSelector } from "./hooks";
import { GITHUB, LINKEDIN, REPO } from "./links";
import { certWord } from "./lib/facts";
import { parseHash, routeHash } from "./route";
import { actions, loadCase, loadIndex, selectChecked } from "./store";


export default function App() {
  const dispatch = useAppDispatch();
  const { view, caseId, index, errors, scroll } = useAppSelector((s) => s.app);
  const checked = useAppSelector(selectChecked);

  // The URL names the screen. Load it, and follow Back, Forward and hand-typed hashes.
  useEffect(() => {
    dispatch(loadIndex());
    const apply = () => {
      const r = parseHash(window.location.hash);
      dispatch(actions.applyRoute(r));
      if (window.location.hash !== routeHash(r)) window.history.replaceState(null, "", routeHash(r));
    };
    apply();
    window.addEventListener("popstate", apply);
    window.addEventListener("hashchange", apply);
    return () => {
      window.removeEventListener("popstate", apply);
      window.removeEventListener("hashchange", apply);
    };
  }, [dispatch]);

  useEffect(() => {
    dispatch(loadCase(caseId));
  }, [dispatch, caseId]);

  // After a navigation, bring what it opened on screen and move focus there. A target inside a
  // certificate waits until that certificate has loaded.
  const done = useRef(0);
  useEffect(() => {
    if (!scroll || scroll.seq === done.current) return;
    if (scroll.target === "top") {
      done.current = scroll.seq;
      window.scrollTo(0, 0);
      return;
    }
    const el = document.querySelector<HTMLElement>(scroll.target);
    if (!el) return;
    done.current = scroll.seq;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView?.({ block: "start", behavior: still ? "auto" : "smooth" });
    if (!el.matches("a, button, input, [tabindex]")) el.setAttribute("tabindex", "-1");
    el.focus({ preventScroll: true });
  }, [scroll, checked, view]);

  const error = errors.index ?? errors[caseId];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Switch Intake</span>
          <span className="brand-by">by Abdallah Safi · <a href={REPO}>code on GitHub</a></span>
        </div>
        <nav className="nav" aria-label="Views">
          <NavLink to={{ view: "workbench" }} className={`nav-link${view === "workbench" ? " is-on" : ""}`} current={view === "workbench"}>Workbench</NavLink>
          <NavLink to={{ view: "results" }} className={`nav-link${view === "results" ? " is-on" : ""}`} current={view === "results"}>Results</NavLink>
          <NavLink to={{ view: "how" }} className={`nav-link${view === "how" ? " is-on" : ""}`} current={view === "how"}>How it works</NavLink>
        </nav>
      </header>

      {error && <p className="load-error" role="alert">Couldn't load the demo data ({error}). Reload the page to try again.</p>}

      {view === "workbench" && (
        <main>
          <section className="intro" aria-labelledby="intro-title">
            <div className="intro-copy">
              <h1 id="intro-title">A switching customer's certificate, read and checked before a broker quotes.</h1>
              <p>
                Since July 1, 2026 most Ontario accident benefits are optional, so a cheaper quote for someone switching insurers can
                be cheaper because it covers less than the policy they hold. This demo has Claude read their current certificate into
                an OAF 1 draft (Ontario's auto insurance application), checks every value in code, and tells a broker what to confirm,
                what conflicts and which benefits to ask about.
              </p>
              <p className="intro-side">The same steps would work for a customer who uploads their own certificate: the checked values
                fill in the quote form, and only the flagged ones need them.</p>
              <p className="intro-go">
                <NavLink to={{ caseId: "C03", tab: "spec" }} opts={{ scroll: ".panel" }} className="inline-link">Start with C03, the
                  pre-reform certificate</NavLink>
                <span aria-hidden="true"> · </span>
                <NavLink to={{ caseId: "C04", tab: "oaf" }} opts={{ select: "autos[0].vin", scroll: ".frow.is-on .frow-pick" }}
                  className="inline-link">Fix the VIN on C04</NavLink>
              </p>
            </div>
            <aside className="truth" aria-label="What is real and what is made up">
              <h2>Real and made up</h2>
              <dl>
                <dt>Real</dt>
                <dd>FSRA's 2026 certificate layout and data elements, OAF 1 (2026), the list of OPCF endorsement forms, the July 2026
                  accident benefit rules, AGCO's licence-number rules, the VIN check digit. The model runs and every check.</dd>
                <dt>Made up</dt>
                <dd>All {index ? `${certWord(index)} ` : ""}certificates: insurers, broker, people, addresses, VINs, premiums. Each page says so.</dd>
                <dt>Recorded</dt>
                <dd>Claude (Sonnet 5.5) ran beforehand. This page replays its saved reads and calls no model, so no key is needed.
                  Your edits re-run the checks live in your browser.</dd>
              </dl>
              <p className="truth-foot">PolicyMe didn't ask for this and isn't involved.</p>
            </aside>
          </section>

          <div className="bench">
            <CaseList />
            {checked ? (
              <div className="work">
                <PageView />
                <Panel />
              </div>
            ) : (
              <div className="work work-loading" aria-busy="true"><div className="skeleton page-skel" /><div className="skeleton panel-skel" /></div>
            )}
          </div>
        </main>
      )}
      {view !== "workbench" && (index ? (view === "results" ? <Results /> : <How />) : (
        <main className="doc" aria-busy="true"><div className="skeleton doc-skel" /></main>
      ))}

      <footer className="foot">
        <p>Built by Abdallah Safi · <a href={GITHUB}>github.com/PohTeyToe</a> · <a
          href={LINKEDIN}>LinkedIn</a> · <a href={REPO}>code</a></p>
        <p className="fine">A job-application demo for PolicyMe's AI-Driven Full Stack role. Python (pdfplumber, LangGraph), React,
          Redux Toolkit, TypeScript. Every certificate is made up, and nothing here is coverage advice.</p>
      </footer>
    </div>
  );
}
