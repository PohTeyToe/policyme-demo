import { ArrowUpRight, Gauge, WineOff, Siren, CarFront } from "lucide-react";
import { dollars, rateFor, sample, scenarios, source, type Scenario } from "../lib/rates";
import { Drive } from "./Drive";

const icons = { conv_minor: Gauge, claim: CarFront, conv_major: Siren, conv_serious: WineOff };

export function Hero({ scenario, choose }: { scenario: Scenario; choose: (s: Scenario) => void }) {
  const { price, delta, percent } = rateFor(scenario);
  return <section className="hero" aria-label="Compare PolicyMe’s published sample premiums">
    <div className="canvas">
      <div className="scene"><Drive percent={percent}/></div>
      <div className="story">
        <h1 aria-live="polite">In PolicyMe’s sample,<br/>
          <span key={scenario.field} className="subject">{scenario.subject.toLowerCase()}</span><br/>
          adds <span key={price} className="amount">{dollars(delta)}</span> a year.
        </h1>
        <div className="choices" role="group" aria-label="Driving record">
          {scenarios.map(option => {
            const Icon = icons[option.field];
            return <button key={option.field} aria-label={option.label} aria-pressed={option === scenario}
              onClick={() => choose(option)}><Icon size={17} />{option.button}</button>;
          })}
        </div>
        <div className="comparison" role="group" aria-label={`Annual premium up ${percent}%`}>
          <div><span>Clean record</span><b>{dollars(sample.base)}</b></div>
          <svg viewBox="0 0 54 18" fill="none" aria-hidden="true"><path d="M0 9H51M43 1L51 9L43 17" stroke="currentColor" strokeWidth="2"/></svg>
          <div><span>{scenario.label}</span><b key={price}>{dollars(price)}</b></div>
        </div>
        <a className="citation" target="_blank" rel="noreferrer" href={source}>
          {sample.city} · {sample.gender}, {sample.age} · {sample.updated} <ArrowUpRight size={14} />
        </a>
      </div>
    </div>
  </section>;
}
