import { useEffect } from "react";
import { ArrowRight, ArrowUpRight, UploadCloud, LockKeyhole } from "lucide-react";
import { useAppDispatch, useAppSelector } from "../hooks";
import { actions, loadCase } from "../store";
import { NavLink } from "../components/NavLink";
import { scenarios } from "../lib/rates";
import { Hero } from "./Hero";
import { Audit } from "./Audit";
import { Review } from "./Review";
import "./home.css";

export function Home({ open }: { open: () => void }) {
  const dispatch = useAppDispatch();
  const { index, cases, errors, scenario: current } = useAppSelector(s => s.app);
  const scenario = scenarios.find(s => s.field === current)!;
  useEffect(() => { dispatch(loadCase("C02")); dispatch(loadCase("C04")); }, [dispatch]);
  const b = index?.sets.b.summary;
  return <main className="home">
    <Hero scenario={scenario} choose={s => dispatch(actions.scenario(s.field))} />
    <div className="wrap">
      {cases.C02 ? <Review key={scenario.field} data={cases.C02} scenario={scenario}/> :
        errors.C02 ? <p role="alert">Couldn’t load the example. Reload to try again.</p> : <div className="review" aria-busy="true"/>}
      <div className="explain">
        <p>PolicyMe’s <a href="https://www.policyme.com/car-insurance-quotes#:~:text=What%20do%20you%20need" target="_blank" rel="noreferrer">quote checklist <ArrowUpRight size={13}/></a> asks for claims and driving history. The mock drivers have no connection to the published prices.</p>
        <NavLink to={{caseId:"C02", tab:"oaf", run:1}} opts={{scroll:".bench"}}>Full broker desk <ArrowRight size={16}/></NavLink>
      </div>
      <section className="explore">
        {errors.C04 ? <p role="alert">Couldn’t load the recorded comparison.</p> :
          b && cases.C04 && <Audit data={cases.C04} totals={b}/>}
        <div>
          <h2>Check your own certificate</h2>
          <p>Find VINs, dates and amounts in a PDF or photo. Select a value to see where it came from, or type in a VIN.</p>
          <small><LockKeyhole size={13}/> Files stay on this device.</small>
          <button className="file-zone" onClick={open}>
            <UploadCloud size={32}/> Drop a file or choose one
            <span>PDF, JPG, PNG or WebP</span>
          </button>
        </div>
      </section>
    </div>
  </main>;
}
