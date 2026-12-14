import { useState, type ReactElement } from "react";
import { DEFAULT_DROPPED, DRIVER, DROPPABLE, money, saved, TOTAL, TOWN, TRUCK } from "../lib/cover";
import { POLICYME } from "../lib/quote";

// The first screen: Gail's driveway in Sudbury. Each line of cover a cheaper quote leaves out changes the
// picture (hail with no theft-and-hail cover, a dented bumper with no crash cover, a yard sign knocked
// down) and the price, using the premiums printed on her made-up certificate.
const ICON: Record<string, ReactElement> = {
  collision: <path d="M3 15l2-5h10l2 5v3H3zM6 18v2M15 18v2M19 4l-2 3M22 8l-3 1M15 3l0 3" />,
  comprehensive: <path d="M6 14a4 4 0 010-8 5 5 0 019.6-1A4 4 0 1117 14zM8 18v1M12 17v1M16 18v1M10 21v1M14 21v1" />,
  increased_mrac: <path d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10zM12 9v5M9.5 11.5h5" />,
  opcf44r: <path d="M8 8a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM16 9a2 2 0 100-4 2 2 0 000 4zM3 20v-4a4 4 0 018 0v4M13 20v-3a3 3 0 016 0v3" />,
};
const Icon = ({ id }: { id: string }) => (
  <svg className="ic" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICON[id]}</svg>
);
const SIGN_X: Record<string, number> = { collision: 70, comprehensive: 150, increased_mrac: 470, opcf44r: 550 };

function Scene({ dropped }: { dropped: string[] }) {
  const off = (id: string) => dropped.includes(id);
  const label = dropped.length
    ? `${DRIVER}'s pickup in her driveway. Left out of the cheaper quote: ${DROPPABLE.filter((d) => off(d.id)).map((d) => d.name.toLowerCase()).join(", ")}.`
    : `${DRIVER}'s pickup in her driveway on a clear day, every line of her cover kept.`;
  return (
    <svg className={`scene${off("comprehensive") ? " is-storm" : ""}${off("collision") ? " is-crash" : ""}`} viewBox="0 0 620 380" role="img" aria-label={label}>
      <rect className="sky" width="620" height="240" />
      <circle className="sun" cx="520" cy="70" r="34" />
      <g className="storm">
        <ellipse cx="380" cy="72" rx="92" ry="34" fill="#7f8a96" />
        <ellipse cx="320" cy="86" rx="62" ry="28" fill="#8e98a3" />
        <ellipse cx="446" cy="88" rx="58" ry="26" fill="#8e98a3" />
        <g className="hail">
          {Array.from({ length: 26 }, (_, i) => (
            <circle key={i} cx={290 + ((i * 37) % 190)} cy={120 + ((i * 23) % 60)} r={2.4} style={{ animationDelay: `${(i % 7) * 0.13}s` }} />
          ))}
        </g>
      </g>
      {/* Canadian Shield rock, pines and a lake: Sudbury, not a skyline. */}
      <path d="M0 210 L60 170 L110 188 L170 150 L240 196 L300 176 L360 200 L620 190 L620 240 L0 240Z" fill="#c4a597" />
      <path d="M0 222 L80 196 L150 212 L220 186 L300 214 L620 206 L620 240 L0 240Z" fill="#b08c7d" />
      {[24, 196, 236, 560, 596].map((x, i) => (
        <path key={x} d={`M${x} ${226 - (i % 2) * 14} l-14 26 h9 l-12 22 h34 l-12 -22 h9z`} fill="#3f5a3a" />
      ))}
      <rect y="232" width="620" height="12" fill="#8fbfd6" />
      <rect y="244" width="620" height="136" fill="#a9c98a" />
      <path d="M210 380 L250 292 L560 292 L620 380Z" fill="#dccfb8" />
      {/* House */}
      <g>
        <rect x="26" y="168" width="150" height="106" fill="#f2e2c4" />
        <path d="M14 172 L101 116 L188 172Z" fill="#a4553a" />
        <rect x="88" y="214" width="28" height="60" fill="#46542c" />
        <rect x="40" y="194" width="34" height="28" fill="#fff6dc" stroke="#d9c7a3" strokeWidth="3" />
        <rect x="130" y="194" width="34" height="28" fill="#fff6dc" stroke="#d9c7a3" strokeWidth="3" />
      </g>
      {/* Mailbox at the end of the driveway: knocked over when there's no crash cover. */}
      <g className="mailbox">
        <rect x="574" y="252" width="5" height="44" fill="#6b5a45" />
        <rect x="560" y="236" width="34" height="20" rx="9" fill="#3f6fa8" />
      </g>
      {/* Her pickup, facing the road. */}
      <g className="truck">
        <path d="M222 232 L330 232 L338 196 Q342 190 350 190 L418 190 Q426 190 430 198 L446 228 L512 232 Q520 234 520 244 L520 276 Q520 284 512 284 L230 284 Q222 284 222 276Z" fill="#2f6aa8" />
        <path d="M346 226 L352 198 L384 198 L384 226Z M390 198 L418 198 L432 226 L390 226Z" fill="#d6ebf5" />
        <path d="M330 232 V272 M386 228 V276 M222 252 H520" stroke="#24548a" strokeWidth="2.5" />
        <rect x="506" y="240" width="12" height="8" rx="2" fill="#fff1a8" />
        <rect x="512" y="254" width="9" height="16" fill="#1f416b" />
        <rect x="430" y="206" width="8" height="10" rx="2" fill="#24548a" />
        <g className="dents">{[[360, 194], [384, 193], [404, 194], [262, 236], [292, 237], [470, 236]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.2" fill="#24548a" />)}</g>
        <path className="crumple" d="M498 232 L522 240 L510 248 L526 257 L512 264 L524 276 L500 284Z" fill="#244f80" />
        {[270, 470].map((x) => <g key={x}><circle cx={x} cy="286" r="26" fill="#2b2b2b" /><circle cx={x} cy="286" r="11" fill="#c9ccd1" /></g>)}
      </g>
      {/* One yard sign per line of cover; it falls over when the quote leaves that line out. */}
      {DROPPABLE.map((d) => (
        <g key={d.id} className={`sign${off(d.id) ? " is-down" : ""}`} style={{ transformOrigin: `${SIGN_X[d.id]}px 360px` }}>
          <rect x={SIGN_X[d.id] - 2} y="322" width="4" height="38" fill="#6b5a45" />
          <rect x={SIGN_X[d.id] - 22} y="300" width="44" height="34" rx="6" className="sign-board" />
          <g transform={`translate(${SIGN_X[d.id] - 12} 305)`} className="sign-ic"><Icon id={d.id} /></g>
        </g>
      ))}
    </svg>
  );
}

export function Hero() {
  const [dropped, setDropped] = useState<string[]>(DEFAULT_DROPPED);
  const less = saved(dropped);
  const toggle = (id: string) => setDropped((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));
  const goBench = () => document.querySelector(".bench")?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <section className="hero2" aria-labelledby="hero-title">
      <div className="hero2-copy">
        <h1 id="hero-title">
          {less ? <>A quote <em>{money(less)}</em> cheaper can just be {money(less)} less cover.</> : <>Same cover, so a cheaper quote is a real saving.</>}
        </h1>
        <p className="hero2-lede">{DRIVER} in {TOWN} pays {money(TOTAL)} a year for her {TRUCK}. Pick what a cheaper quote leaves out:</p>
        <div className="drops" role="group" aria-label="Lines the cheaper quote leaves out">
          {DROPPABLE.map((d) => (
            <button key={d.id} className={`drop-opt${dropped.includes(d.id) ? " is-off" : ""}`} aria-pressed={dropped.includes(d.id)} onClick={() => toggle(d.id)}>
              <Icon id={d.id} />
              <span className="drop-name"><span className="drop-t">{d.name}</span><small>{d.detail}</small></span>
              <span className="drop-price">{money(d.premium)}<small>{dropped.includes(d.id) ? "left out" : "kept"}</small></span>
            </button>
          ))}
        </div>
        <div className="prices" aria-live="polite">
          <div><span>Her policy now</span><strong>{money(TOTAL)}</strong></div>
          <span className="arrow" aria-hidden="true">→</span>
          <div><span>Quote without those</span><strong className={less ? "is-less" : ""}>{money(TOTAL - less)}</strong></div>
        </div>
        <p className="fine hero2-src">Prices are the premiums on her certificate, which is made up on FSRA's real 2026 layout. PolicyMe's quote
          list asks for "Selected coverage options" (<a href={POLICYME.source} target="_blank" rel="noreferrer">policyme.com</a>, read {POLICYME.read}). Her
          certificate prints every one, so the new quote can start from the same lines.</p>
        <button className="btn btn-primary hero2-go" onClick={goBench}>Watch her certificate fill PolicyMe's quote list ↓</button>
      </div>
      <div className="hero2-art">
        <Scene dropped={dropped} />
        {dropped.includes("comprehensive") && <span className="youpay youpay-hail">Hail or theft: she pays</span>}
        {dropped.includes("collision") && <span className="youpay youpay-crash">At-fault crash repair: she pays</span>}
      </div>
    </section>
  );
}
