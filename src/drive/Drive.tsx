import { Coupe } from "./Coupe";

const pines = [
  [47,422,.35],[72,421,.53],[112,412,.38],[153,410,.68],[181,415,.4],[218,409,.51],[682,416,.56],
  [730,410,.45],[761,396,.73],[801,379,.58],[856,380,.64],[926,366,1],[969,350,1.55],[1002,351,.8],
];

function Skyline() {
  return <g fill="#6399c1">
    <path d="M48 346V309H78V290H94V303H133V274H146V315H191V285H219V268H251V299H274V258H290V246H305V287H321V263H363V287H397V249H411V223H434V269H457V196H479V288H500V249H523V280H564V254H579V228H607V249H621V302H637V266H666V294H688V248H712V226H730V280H751V292H767V270H799V306H833V343Z" />
    <path fill="#457fb2" d="M88 333V319H170V295H203V322H248V311H334V284H358V309H400V278H441V297H503V272H542V304H577V283H629V311H685V303H744V319H845V350H88Z"/>
    <g fill="#e4eddc" opacity=".74">
      <path d="M413 224H420V268H413ZM462 202H469V269H462ZM583 231H589V275H583ZM716 229H723V277H716ZM274 265H280V299H274Z"/>
      <path d="M397 321Q448 258 510 321ZM305 322Q332 270 372 322Z"/>
    </g>
    <g fill="#336fa3">
      <path d="M532 319 545 179H554L562 319ZM545 175 548 108H551L554 175Z" />
      <path d="M548 145V72H551V145Z"/>
      <path d="M537 166H562L570 171V176L559 180H539L529 176V171Z" />
      <path d="M543 136H556V141H543Z" />
    </g>
    <path d="M531 172H566M549 184 540 316" fill="none" stroke="#ffefc4" strokeWidth="3" />
  </g>;
}

function Scenery() {
  return <>
    <defs>
      <linearGradient id="haze" x2="0" y2="1">
        <stop stopColor="#91cdf7"/><stop offset=".58" stopColor="#fffae3"/>
      </linearGradient>
      <linearGradient id="fade">
        <stop stopColor="#f6f9fb" offset="0" /><stop stopColor="#f6f9fb" offset=".08" stopOpacity=".97"/>
        <stop stopColor="#f6f9fb" offset=".34" stopOpacity="0"/>
      </linearGradient>
      <path id="pine" d="M0 0-14 -1-11 -34-70 -22-30 -68-62 -55-26 -99-53 -88-20 -132-39 -120-15 -163-28 -156-6 -222 15 -158 6 -161 33 -121 15 -131 46 -89 27 -99 57 -59 22 -73 65 -23 0 -34Z"/>
      <path id="gull" d="M0 0Q12 -2 19 6Q25 -8 39 -10Q23 -3 20 13Q10 2 0 0" />
      <pattern id="rails" width="114" height="100" patternUnits="userSpaceOnUse">
        <path d="M11 0V100" stroke="#223e5c" strokeWidth="12"/>
        <path d="M7 0V100" stroke="#8eabbb" strokeWidth="4"/>
      </pattern>
    </defs>
    <path fill="url(#haze)" d="M0 0H1000V600H0Z"/>
    <circle cx="657" cy="181" r="116" fill="#ffca5d"/>
    <path fill="#fffcf0" d="M58 168Q93 158 175 154Q174 139 210 138Q223 114 260 119Q272 73 328 74Q374 77 387 117Q418 114 431 138L519 146 373 155 282 168ZM706 117Q729 110 770 105Q789 76 817 81Q870 12 925 87Q948 79 971 95H1000V111ZM569 207 656 199Q690 183 711 188Q742 153 785 183L891 188 753 204ZM233 248 297 242Q312 218 361 232L463 239Z"/>
    <path d="M143 186H316M434 154H466M847 123H937M545 223H611M735 78H776" stroke="#fffdf3" strokeWidth="3" />
    <g fill="#193f63">
      <use href="#gull" transform="translate(386 88) scale(.82)"/>
      <use href="#gull" transform="translate(439 108) scale(.53) rotate(12)"/>
      <use href="#gull" transform="translate(474 78) scale(.42) rotate(-14)"/>
    </g>
    <Skyline />
    <path fill="#377ca6" d="M0 336 129 312 193 322 285 311 365 321 476 317 552 323 629 312 687 317 723 307 771 314 907 316V354H0Z"/>
    <path fill="#7bccda" d="M0 332H1000V427H0Z"/>
    <path fill="#fff1c6" d="M73 334H857L505 337 599 341 345 344 464 339ZM92 355H292L200 358ZM619 348H860L723 353ZM398 353H502L459 356Z"/>
    <path fill="#408384" d="M0 379 112 367 208 377 325 355 468 383 705 345 769 317 911 284 1000 217V486H0Z"/>
    <g fill="#20577a">
      {pines.map(([x,y,scale]) => <use key={x} href="#pine" transform={`translate(${x} ${y}) scale(${scale})`}/>)}
    </g>
    <path fill="#183f5c" d="M0 436 121 388 174 421 334 396 483 413 720 408 903 347 1000 317V483H0Z"/>
    <path fill="#faac48" d="M723 401 796 371 823 373 911 339 901 350 1000 326V412H723Z"/>
    <path fill="#102d49" d="M646 432 757 399 835 391 941 361 969 365 1000 334V480H0Z" />
    <g fill="#142e4d">
      <use href="#pine" transform="translate(990 427) scale(1.24)"/>
      <use href="#pine" transform="translate(920 428) scale(.66)"/>
    </g>
    <path fill="url(#rails)" d="M0 412H1000V469H0Z"/>
    <path fill="#6989a4" d="M0 408H1000V431H0Z" />
    <path stroke="#fff2d6" strokeWidth="5" d="M0 409H1000M0 423H1000"/>
    <path fill="#294467" d="M0 460H1000V600H0Z"/>
    <path fill="#162b49" d="M0 460H1000V470H0ZM0 600V564L694 585 1000 574V600Z"/>
    <path fill="#ffbc4f" d="M0 473H1000V478H0Z"/>
    <path strokeDasharray="236 142" className="road-line" stroke="#f5efdd" strokeWidth="9" d="M0 540H1000"/>
    <path stroke="#537196" strokeWidth="3" d="M25 512H230M684 517H954M675 525H883M275 572H564M876 488H991M90 457H212"/>
    <path fill="url(#fade)" className="left-mist" d="M0 0H1000V600H0Z"/>
  </>;
}

export function Drive({ percent }: {percent: number}) {
  return <svg className="drive" viewBox="0 0 1000 600" aria-hidden="true">
    <Scenery/>
    <path fill="#152d46" d="M832 238H850V459H832Z" />
    <path stroke="#a7b7b6" strokeWidth="5" d="M837 273V455"/>
    <g transform="translate(841 206)">
      <g transform="rotate(45)">
        <rect x="-75" y="-75" width="150" height="150" rx="12" fill="#ffca42" stroke="#172b42" strokeWidth="3"/>
        <rect x="-68" y="-68" width="136" height="136" rx="7" fill="none" stroke="#172b42" strokeWidth="4"/>
      </g>
      <path d="M-24 -22 -8 -39 0 -32 21 -53M2 -53H21V-34" stroke="#152333" strokeWidth="7" strokeLinejoin="round" fill="none"/>
      <text key={percent} className="sign" textAnchor="middle" y="24" fill="#152333" fontSize={percent>99?39:46}>+{percent}%</text>
      <circle cy="66" r="4" fill="#364760" />
    </g>
    <g className="car"><g key={percent} className="shift"><Coupe /></g></g>
  </svg>;
}
