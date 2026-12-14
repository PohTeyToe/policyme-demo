import { useAppSelector, useAppDispatch } from "../hooks";
import { actions } from "../store";
import { ArrowRight, Check, FileText, Focus, Pencil, RotateCcw } from "lucide-react";
import { NavLink } from "../components/NavLink";
import type { CaseData } from "../lib/types";
import { scenarios, type Scenario } from "../lib/rates";

function evidence(data: CaseData, scenario: Scenario) {
  const { record, where } = data.runs[0];
  const { field } = scenario;
  const driver = record.drivers[1];
  const name = String(driver.name.value).split(" ")[0];
  if (field === "claim") {
    const claim = record.claims[0];
    const car = record.autos.find(a => a.auto === claim.auto)!;
    const path = `claims[auto=${claim.auto},date=${claim.date}]`;
    return {
      path: path + ".coverages", page: where[path].page,
      labels: ["Claim", "Date", "Coverage"],
      values: [`Auto ${claim.auto}`, claim.date.replaceAll("-", "/"), claim.coverages],
      prompt: `Who drove the ${car.make.value}?`,
      detail: "",
      choices: [...record.drivers.map(d => String(d.name.value).split(" ")[0]), "Other"],
    };
  }
  const path = `drivers[1].${field}`;
  const columns = [
    ["Serious", driver.conv_serious], ["Major", driver.conv_major], ["Minor", driver.conv_minor],
  ] as const;
  return {
    // The workbench groups the three conviction columns in one row.
    path: "drivers[1].conv_minor", page: where[path].page,
    labels: ["Driver", ...columns.map(([label]) => label)],
    values: [name, ...columns.map(([, entry]) => String(entry.value))],
    prompt: field === "conv_minor" ? `Was ${name}’s ticket for speeding?` :
      field === "conv_major" ? `Any new major convictions for ${name}?` : `Any new impaired driving convictions for ${name}?`,
    detail: field === "conv_minor" ? "The minor conviction has no offence listed." :
      "The certificate only covers the record at issue.",
    choices: ["Yes", "No"],
  };
}

export function BrokerNotes({data}: {data: CaseData}) {
  const answers = useAppSelector(s => s.app.answers);
  if (data.id !== "C02" || !Object.values(answers).some(x => x?.answer)) return null;
  return <section className="notes">
    <h3>Mock interview notes</h3>
    <p>Visitor answers for the original C02. Confirm them before quoting.</p>
    {scenarios.map(s => {
      const entry = answers[s.field];
      if (!entry?.answer) return null;
      return <p key={s.field}>{evidence(data, s).prompt} <b>{entry.answer}</b>
        {s.field === "claim" && <> · At fault? <b>{entry.fault || "Unconfirmed"}</b></>}</p>;
    })}
    <NavLink to={{view:"home"}}>Return to the interview</NavLink>
  </section>;
}

export function Review({ data, scenario }: { data: CaseData; scenario: Scenario }) {
  const dispatch = useAppDispatch();
  const {answer, fault} = useAppSelector(s => s.app.answers[scenario.field]) ?? {answer:"", fault:""};
  const record = (answer: string, fault = "") => dispatch(actions.answer({answer, fault}));
  const { labels, values, page, path, choices, detail, prompt } = evidence(data, scenario);
  const claim = scenario.field === "claim";
  const needsFault = claim && !!answer && answer !== "Ask later";
  const settled = !!answer && (!needsFault || !!fault);
  const question = needsFault ? `Was ${answer === "Other" ? "that driver" : answer} at fault?` : prompt;
  const pending = answer === "Ask later" || fault === "Ask later";
  const caseLink = {caseId:data.id, tab:"oaf", run: data.runs[0].run} as const;
  return <section className="review" aria-label="Check the certificate">
    <NavLink className="extract" to={caseLink} opts={{select:path, scroll:".pageview"}}>
      <div className="source-caption"><FileText size={17}/> Mock {data.id} · {`p.${page}`} <span>Claude replay</span><Focus size={18}/></div>
      <div className="slip" key={path}>
        {labels.map((label,i) => <div key={label}><span>{label}</span><strong>{values[i]}</strong></div>)}
      </div>
      <span className="inspect">View source <ArrowRight size={15}/></span>
    </NavLink>
    <div className="decision">
      <div className="thread" aria-hidden="true"><ArrowRight size={20}/></div>
      {settled ? <div role="status">
        <h2>{pending ? "Hold for confirmation" : "Broker note"} <Check size={21}/></h2>
        <p>{pending ? question : claim ? `You selected ${answer}. At fault? ${fault}. Verify with the insurer before quoting.`
          : `${prompt} You answered ${answer.toLowerCase()}. Verify the driving record before quoting.`}</p>
        <div className="after">
        <NavLink className="adjust" to={{caseId:data.id, tab:"ask", run:data.runs[0].run}} opts={{scroll:".notes"}}>Open notes <ArrowRight size={15}/></NavLink>
        <button className="adjust" onClick={() => record("")}><RotateCcw size={15}/> Reset</button></div>
      </div> : <>
        <h2>{question}</h2>
        {(needsFault || detail) && <p>{needsFault ? "Confirm fault separately with the insurer." : detail}</p>}
        <div className="answer-list">
          {[...(needsFault ? ["Yes", "No"] : choices), "Ask later"].map(option =>
            <button key={option} onClick={() => needsFault ? record(answer,option) : record(option)}>{option}</button>)}
          {needsFault && <button aria-label="Change driver" onClick={() => record("")}><Pencil size={16}/></button>}
        </div>
      </>}
    </div>
  </section>;
}
