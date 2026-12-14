import { useState } from "react";
import { ArrowUpFromLine, Menu, X } from "lucide-react";
import { useAppSelector } from "../hooks";
import { NavLink } from "./NavLink";

export function Header({open}: { open: () => void }) {
  const { view, index } = useAppSelector(s => s.app);
  const [menu, setMenu] = useState(false);
  return <header className="mast">
    <div className="wrap">
      <NavLink className="identity" to={{view:"home"}}>
        <svg viewBox="0 0 36 36" fill="none" width="36" height="36" aria-hidden="true">
          <path d="M4 17 12 4H35L27 17Z" fill="#205bdb"/>
          <path d="M1 32 9 19H32L24 32Z" fill="#16294b"/>
          <path d="M8 13H21L15 23H27" stroke="white" strokeWidth="3" />
        </svg>Switch Intake
      </NavLink>
      <nav aria-label="Views" className={menu ? "expanded" : ""} onClick={() => setMenu(false)}>
        <NavLink to={{view:"workbench"}} opts={{scroll:".bench"}} current={view==="workbench"}>Workbench</NavLink>
        <NavLink to={{view:"results"}} current={view==="results"}>Results{index && <span aria-hidden="true">{index.sets.b.summary.runs}</span>}</NavLink>
        <NavLink to={{view:"how"}} current={view==="how"}>Method</NavLink>
      </nav>
      <button className="try" onClick={() => {setMenu(false); open();}}><ArrowUpFromLine size={17}/>Check file</button>
      <button className="hamburger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X/> : <Menu/>}</button>
    </div>
  </header>;
}
