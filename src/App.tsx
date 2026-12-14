import { useEffect, useRef } from "react";
import { CaseList } from "./components/CaseList";
import { Hero } from "./components/Hero";
import { How } from "./components/How";
import { NavLink } from "./components/NavLink";
import { PageView } from "./components/PageView";
import { Panel } from "./components/Panel";
import { Results } from "./components/Results";
import { useAppDispatch, useAppSelector } from "./hooks";
import { GITHUB, LINKEDIN, REPO } from "./links";
import { ASKS, ON_CERT, POLICYME } from "./lib/quote";
import { OwnDrop } from "./components/OwnDrop";
import { Proof } from "./components/Proof";
import { OWN } from "./route";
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
          <span className="brand-by">certificate intake for PolicyMe's AI full stack role, by Abdallah Safi · <a href={REPO}>code</a></span>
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
          <Hero />
          <section className="hero" aria-labelledby="bench-title">
            <h2 id="bench-title">A switching driver's certificate pre-fills {ON_CERT} of PolicyMe's {ASKS} quote items.</h2>
            <div className="hero-side">
              <p className="hero-try">Watch a recorded Claude read fill PolicyMe's list. Then fix the VIN, switch certificates, or bring your own PDF.</p>
              <p className="hero-src fine">Source: the "{POLICYME.heading}" list on <a href={POLICYME.source} target="_blank"
                rel="noreferrer">policyme.com</a>, read {POLICYME.read}. The one it can't fill: licence numbers.</p>
            </div>
          </section>

          <div className="bench">
            <CaseList />
            {checked ? (
              <div className="work">
                <PageView />
                <Panel />
              </div>
            ) : caseId === OWN ? (
              <div className="work work-own"><OwnDrop /></div>
            ) : (
              <div className="work work-loading" aria-busy="true"><div className="skeleton page-skel" /><div className="skeleton panel-skel" /></div>
            )}
          </div>
          {index && <Proof />}
        </main>
      )}
      {view !== "workbench" && (index ? (view === "results" ? <Results /> : <How />) : (
        <main className="doc" aria-busy="true"><div className="skeleton doc-skel" /></main>
      ))}

      <footer className="foot">
        <p>Built by Abdallah Safi · <a href={GITHUB}>github.com/PohTeyToe</a> · <a
          href={LINKEDIN}>LinkedIn</a> · <a href={REPO}>code</a></p>
        <p className="fine">A job-application demo for PolicyMe's AI-Driven Full Stack role. PolicyMe didn't ask for it and isn't involved;
          the only thing of theirs here is their public car-quote page, quoted word for word. Python (pdfplumber, LangGraph), React,
          Redux Toolkit, TypeScript, pdf.js. Every certificate is made up, and nothing here is coverage advice.</p>
      </footer>
    </div>
  );
}
