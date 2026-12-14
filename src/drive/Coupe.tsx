// Original side elevation. Both tyres rotate around their hubs independently of the suspension.
function Wheel({ x }: { x: number }) {
  return <g transform={`translate(${x} 135)`}>
    <circle r="48" fill="#101d36" />
    <circle r="41" fill="none" stroke="#405067" strokeWidth="2" />
    <circle r="33" stroke="#ece2c7" strokeWidth="3" fill="#23385a" />
    <g className="spokes">
      {Array.from({length: 8}, (_, i) => <path key={i} transform={`rotate(${i*45})`} d="M-3 -10 -6 -29 1 -31 5 -10Z" fill="#becdd1" />)}
      <circle r="14" fill="#fff4d7" stroke="#14223c" strokeWidth="3" />
      <circle r="9" fill="#7694ac" />
      <path d="M-8 0A8 8 0 0 1 8 0Z" fill="#e6f1ea" />
      <circle r="5" fill="#eb4628" stroke="#152743" strokeWidth="2" />
    </g>
    <path d="M-44 0A44 44 0 0 1 28 -34" fill="none" stroke="#0a172b" strokeWidth="6" />
  </g>;
}

export function Coupe() {
  return <g transform="translate(180 306) scale(1.08)">
    <ellipse cx="284" cy="182" rx="287" ry="10" fill="#0e2341" opacity=".85" />
    <path d="M51 98H494L535 142 487 161H50Z" fill="#09182b"/>
    <Wheel x={118}/><Wheel x={449}/>
    <g className="suspension" stroke="#132541" strokeLinejoin="round">
      {/* Body, wings and roof */}
      <path strokeWidth="4" fill="#fe542f" d="M13 70 99 61Q117 60 133 50L197 14Q213 6 239 6L299 7Q326 7 345 19L411 58Q494 56 548 71L572 86 578 118 568 146 507 153Q505 79 449 79Q392 79 391 154L176 154Q170 78 118 79Q61 79 60 148L22 138 18 123 7 116 7 92Z" />
      <g stroke="none">
        <path fill="#be272a" d="M17 118 57 118 58 147 25 137ZM176 125 390 125 388 153 178 153ZM510 116 574 110 572 142 505 151Z" />
        <path fill="#ff9555" d="M11 83 16 72 106 63 152 58 397 60 462 60 539 71 493 74 467 68 425 69 393 78 150 79 126 72 88 74 56 83Z" />
        <path fill="#ffefd1" d="M15 71 99 62 150 57 412 59 475 59 535 69 460 63 124 64Z" />
        <path fill="#d13728" d="M204 98 384 93 380 101 189 113ZM15 90 71 84 59 102 14 102Z" />
        <path fill="#ff7442" d="M190 114 375 103 358 119 190 122Z"/>
        <path fill="#90202a" d="M177 140H390V150H177Z" />
      </g>
      {/* Chrome around the glass, B-pillar, reflections and seat silhouettes */}
      <path fill="#fff4d9" strokeWidth="2.5" d="M128 58 204 17Q218 10 241 10H296Q321 10 339 22L400 59Z"/>
      <path fill="#386482" strokeWidth="2" d="M146 55 208 21Q218 15 239 15L218 55ZM230 55 247 15H291Q313 15 330 24L376 56Z" />
      <path fill="#0d2642" stroke="none" d="M147 55 209 23 195 55ZM232 55 249 16 283 16 264 54ZM310 56 330 29 375 56Z" />
      <path fill="#9bc8d1" stroke="none" d="M260 16H282L259 54H241ZM285 16H293L273 54H266ZM330 25 379 55H355ZM214 22 223 18 202 54H194Z"/>
      <path d="M244 55Q241 31 254 32Q262 32 267 55M300 54Q305 45 323 44L334 56M338 53 344 41 359 46" fill="#132541" strokeWidth="3"/>
      <path d="M227 62 209 76 207 127Q208 137 218 137H352Q364 137 366 128L384 66" strokeWidth="1.6" fill="none" opacity=".82" />
      <path d="M230 81H251" strokeWidth="6" strokeLinecap="round"/><path stroke="#fff3cc" strokeWidth="2.8" d="M229 79H249" />
      <path strokeWidth="2.5" fill="#d3dfd9" d="M344 66 352 53Q359 46 368 52L371 59 359 61 352 68Z"/>
      <path d="M54 128Q63 73 118 73Q173 74 181 133M385 135Q392 73 449 73Q502 73 511 131" stroke="#ffcf8b" strokeWidth="3" fill="none" />
      <path d="M181 144H384M180 151H391" stroke="#ffeebd" strokeWidth="3" />
      <path d="M180 148H391M508 137 573 128M21 116 56 119" strokeWidth="3" fill="none"/>
      {/* Rear lights, bumper, hood stripes and headlights */}
      <path fill="#a31a2c" strokeWidth="3" d="M8 85 33 84 26 107 6 107Z"/>
      <path fill="#fff0d2" strokeWidth="3" d="M4 111 57 115 53 126 9 122Z"/>
      <path d="M12 90H27M11 97H24" stroke="#ffad52" strokeWidth="3"/>
      <path d="M19 141H46" strokeWidth="7" strokeLinecap="round"/>
      <path fill="#fff0cf" stroke="none" d="M462 61 491 64 545 78 527 80ZM502 65 512 67 557 77 551 78Z"/>
      <path d="M521 83Q541 77 572 87L578 114 525 122Z" fill="#132e47" strokeWidth="3"/>
      <path d="M545 91 572 94M548 99 572 101M547 108 574 108" stroke="#6685a0" strokeWidth="2"/>
      <ellipse cx="528" cy="98" rx="13" ry="17" fill="#fff2c8" strokeWidth="4"/>
      <ellipse cx="531" cy="96" rx="7" ry="11" fill="#ffffed" stroke="none"/>
      <path fill="#ffe0ae" strokeWidth="3" d="M510 124 582 114 579 128 508 138Z"/>
      <path d="M534 131 575 125" stroke="#68859b" strokeWidth="4"/>
      <path d="M181 87 191 87 187 97 177 97Z" fill="#ffeab5" />
      <path d="M490 62 483 26" strokeWidth="2"/><circle cx="483" cy="26" r="2"/>
    </g>
  </g>;
}
