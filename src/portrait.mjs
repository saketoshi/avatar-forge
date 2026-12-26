// A parametric bust drawn as SVG, from appearance.json alone. Every expression is in the one drawing, switched by the
// data-expression attribute, so the same function makes the still image and the animated avatar.
const HEX = /^#[0-9a-fA-F]{6}$/;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `hex` moved towards black (amount < 0) or white (amount > 0). */
export function shade(hex, amount) {
  if (!HEX.test(hex)) throw new Error(`not a color: ${hex}`);
  const to = amount < 0 ? 0 : 255;
  return `#${[1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(v + (to - v) * Math.abs(amount)).toString(16).padStart(2, "0");
  }).join("")}`;
}

const HAIR_BACK = {
  bob: "M240 92C142 92 112 168 114 250C115 306 112 338 126 362C150 384 196 376 240 376C284 376 330 384 354 362C368 338 365 306 366 250C368 168 338 92 240 92Z",
  short: "M240 92C146 92 124 164 126 236C127 270 132 292 146 304L334 304C348 292 353 270 354 236C356 164 334 92 240 92Z",
  long: "M240 92C142 92 110 168 112 262C112 372 92 452 104 520C150 542 196 520 240 520C284 520 330 542 376 520C388 452 368 372 368 262C370 168 338 92 240 92Z",
  ponytail: "M240 92C146 92 124 164 126 236C127 270 132 292 146 304L334 304C346 294 351 276 353 250C396 262 414 330 398 398C392 424 404 440 420 448C378 462 350 432 352 384C354 340 350 316 334 300L354 236C356 164 334 92 240 92Z",
};
const FRONT = "M240 104C168 104 136 158 137 232C140 254 146 268 152 280C154 250 160 226 172 208C196 206 222 192 238 166C246 190 274 210 312 212C321 228 326 250 328 280C334 268 340 254 343 232C344 158 312 104 240 104Z";
const FACE = "M151 218C149 142 190 124 240 124C290 124 331 142 329 218C330 262 322 296 296 324C276 345 258 356 240 356C222 356 204 345 184 324C158 296 150 262 151 218Z";
const BODY = "M58 610C60 520 84 462 146 440C176 430 196 424 208 414L272 414C284 424 304 430 334 440C396 462 420 520 422 610Z";

function eye(x, color) {
  const dark = shade(color, -0.45);
  return `<g class="eye" transform="translate(${x} 252)">
<ellipse rx="19" ry="23" fill="#fff"/>
<ellipse cy="1" rx="14.5" ry="20" fill="${dark}"/><ellipse cy="8" rx="11" ry="11" fill="${color}"/><ellipse cy="0" rx="6.5" ry="9" fill="#201a22"/>
<circle cx="-5" cy="-9" r="5.4" fill="#fff"/><circle cx="6" cy="9" r="2.6" fill="#fff" opacity=".85"/></g>`;
}

const mouths = (line, pop) => `
<g class="mouth m-relaxed"><path d="M218 312Q240 330 262 312" fill="none" stroke="${line}" stroke-width="4" stroke-linecap="round"/></g>
<g class="mouth m-happy"><path d="M212 308Q240 314 268 308Q264 344 240 344Q216 344 212 308Z" fill="#7c2434"/><path d="M223 334Q240 322 257 334Q250 343 240 343Q230 343 223 334Z" fill="#ef8088"/><path d="M216 310Q240 315 264 310L262 317Q240 321 218 317Z" fill="#fff"/></g>
<g class="mouth m-surprised"><ellipse cx="240" cy="322" rx="10" ry="13" fill="#7c2434"/></g>
<g class="mouth m-sad"><path d="M222 322Q231 313 240 320Q249 327 258 318" fill="none" stroke="${line}" stroke-width="4" stroke-linecap="round"/></g>
<g class="mouth m-angry"><path d="M222 323Q240 309 258 323" fill="none" stroke="${line}" stroke-width="4" stroke-linecap="round"/></g>
<g class="mouth m-talk"><g class="lips"><path d="M221 311Q240 306 259 311Q257 336 240 336Q223 336 221 311Z" fill="#7c2434"/><path d="M229 330Q240 322 251 330Q247 336 240 336Q233 336 229 330Z" fill="${pop}"/></g></g>`;

const OUTFIT = {
  apron: ({ color, inner, accent }) => `
<path d="${BODY}" fill="${inner}"/>
<path d="M205 412L240 462L275 412L292 428L262 480L240 462L218 480L188 428Z" fill="${shade(inner, 0.45)}" stroke="${shade(inner, -0.25)}" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M170 434L186 430L190 610L142 610C158 560 166 500 170 434Z" fill="${color}"/><path d="M310 434L294 430L290 610L338 610C322 560 314 500 310 434Z" fill="${color}"/>
<path d="M166 500Q240 512 314 500L342 610L138 610Z" fill="${color}"/><path d="M166 500Q240 512 314 500L316 510Q240 522 164 510Z" fill="${accent}"/>
<path d="M192 554L288 554L284 610L196 610Z" fill="${shade(color, 0.12)}" stroke="${accent}" stroke-width="2.5" stroke-dasharray="7 5"/>
<g transform="translate(284 530)"><rect x="-19" y="-10" width="38" height="22" rx="4" fill="#fff"/><path d="M-11 -2h22M-11 5h14" stroke="${accent}" stroke-width="3" stroke-linecap="round"/></g>`,
  shirt: ({ color, inner, accent }) => `
<path d="${BODY}" fill="${color}"/><path d="M212 412L240 458L268 412Z" fill="${inner}"/>
<path d="M206 408L240 460L212 486L180 432ZM274 408L240 460L268 486L300 432Z" fill="${shade(color, 0.22)}" stroke="${shade(color, -0.2)}" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M240 462V610" stroke="${shade(color, -0.2)}" stroke-width="2.5"/><g fill="${accent}"><circle cx="248" cy="506" r="5"/><circle cx="248" cy="556" r="5"/></g>`,
  hoodie: ({ color, inner, accent }) => `
<path d="M140 446C150 396 190 384 240 384C290 384 330 396 340 446L300 474H180Z" fill="${shade(color, -0.22)}"/>
<path d="${BODY}" fill="${color}"/><path d="M204 412Q240 470 276 412Z" fill="${inner}"/>
<path d="M198 412Q240 500 282 412L304 432Q240 540 176 432Z" fill="${shade(color, 0.14)}"/>
<path d="M216 478V542M264 478V534" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>`,
  jacket: ({ color, inner, accent }) => `
<path d="${BODY}" fill="${inner}"/>
<path d="M194 420L236 540V610H58C60 520 84 462 146 440C170 432 184 428 194 420ZM286 420L244 540V610H422C420 520 396 462 334 440C310 432 296 428 286 420Z" fill="${color}"/>
<path d="M194 420L236 540L176 500L190 484L160 470Z M286 420L244 540L304 500L290 484L320 470Z" fill="${shade(color, 0.16)}"/>
<path d="M240 446L230 460L237 470L230 530L240 546L250 530L243 470L250 460Z" fill="${accent}"/>`,
};

const ACCESSORY = {
  none: () => "",
  hairclip: (c) => `<g transform="translate(306 190) rotate(32)" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width="2"><rect x="-19" y="-9" width="38" height="8" rx="4"/><rect x="-19" y="3" width="38" height="8" rx="4"/></g>`,
  glasses: (c) => `<g fill="#fff" fill-opacity=".14" stroke="${c}" stroke-width="5"><rect x="166" y="226" width="62" height="54" rx="22"/><rect x="252" y="226" width="62" height="54" rx="22"/><path d="M228 248Q240 240 252 248M166 246L150 240M314 246L330 240" fill="none"/></g>`,
  bandana: (c) => `<path d="M139 196C150 126 190 100 240 100C290 100 330 126 341 196C312 158 280 148 240 148C200 148 168 158 139 196Z" fill="${c}"/><g fill="#fff" opacity=".9"><circle cx="190" cy="138" r="5"/><circle cx="222" cy="124" r="5"/><circle cx="258" cy="124" r="5"/><circle cx="290" cy="138" r="5"/><circle cx="166" cy="164" r="5"/><circle cx="314" cy="164" r="5"/></g><path d="M326 172Q360 150 370 172Q352 180 338 184Q362 196 356 212Q336 208 328 190Z" fill="${shade(c, -0.14)}"/>`,
};

const STYLE = `.mouth,.shut,.happy{display:none}
[data-expression=neutral]:not([data-talking]) .m-relaxed,[data-expression=relaxed]:not([data-talking]) .m-relaxed,[data-expression=happy]:not([data-talking]) .m-happy,[data-expression=surprised]:not([data-talking]) .m-surprised,[data-expression=sad]:not([data-talking]) .m-sad,[data-expression=angry]:not([data-talking]) .m-angry,[data-talking] .m-talk{display:inline}
[data-expression=happy] .open,[data-blink] .open{display:none}
[data-expression=happy] .happy{display:inline}
[data-blink]:not([data-expression=happy]) .shut{display:inline}
.brow{transform-box:fill-box;transform-origin:center}
[data-expression=surprised] .brow{transform:translateY(-9px)}[data-expression=happy] .brow,[data-expression=relaxed] .brow{transform:translateY(-4px)}
[data-expression=sad] .bl{transform:rotate(-17deg)}[data-expression=sad] .br{transform:rotate(17deg)}
[data-expression=angry] .bl{transform:rotate(17deg) translateY(3px)}[data-expression=angry] .br{transform:rotate(-17deg) translateY(3px)}
.blush{opacity:.42}[data-expression=happy] .blush,[data-expression=relaxed] .blush{opacity:.72}
.lips{transform-origin:240px 311px;transform:scaleY(var(--mouth,.6))}`;

/** The avatar as a complete SVG document. `expression` is the one shown first. */
export function renderPortrait(style, name, expression = "relaxed") {
  const { hair, eyes, skin, outfit, accessory } = style;
  for (const c of [hair.color, eyes.color, skin, outfit.color, outfit.inner, outfit.accent, accessory.color]) shade(c, 0);
  const line = shade(hair.color, -0.45);
  const skinDark = shade(skin, -0.16);
  const strands = shade(hair.color, 0.2);
  const lash = (x, s) => `<path d="M${x - 21 * s} 246Q${x - 8 * s} 224 ${x + 12 * s} 230Q${x + 21 * s} 235 ${x + 23 * s} 246" fill="none" stroke="${line}" stroke-width="6" stroke-linecap="round"/>`;
  const curve = (x, d) => `<path d="M${x - 19} ${254 + d}Q${x} ${254 - d * 2.4} ${x + 19} ${254 + d}" fill="none" stroke="${line}" stroke-width="6" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 70 400 540" role="img" aria-label="${esc(name ?? "アバター")}" class="avatar" data-expression="${esc(expression)}">
<style>${STYLE}</style>
<g class="head-back"><path d="${(HAIR_BACK[hair.shape] ?? HAIR_BACK.short)}" fill="${shade(hair.color, -0.2)}"/></g>
<g class="torso">
<path d="M206 330V418Q240 462 274 418V330Z" fill="${skinDark}"/>
${OUTFIT[outfit.kind](outfit)}
<path d="M207 372V414Q240 452 273 414V372Z" fill="${skin}"/><path d="M207 366Q240 396 273 366V384Q240 412 207 384Z" fill="${skinDark}"/>
</g>
<g class="head">
<ellipse cx="149" cy="250" rx="15" ry="22" fill="${skinDark}"/><ellipse cx="331" cy="250" rx="15" ry="22" fill="${skinDark}"/>
<path d="${FACE}" fill="${skin}"/>
<g class="blush" fill="${"#f2788a"}"><ellipse cx="177" cy="291" rx="19" ry="10"/><ellipse cx="303" cy="291" rx="19" ry="10"/></g>
<g class="open">${eye(196, eyes.color)}${eye(284, eyes.color)}${lash(196, 1)}${lash(284, -1)}</g>
<g class="shut">${curve(196, -5)}${curve(284, -5)}</g><g class="happy">${curve(196, 7)}${curve(284, 7)}</g>
<path d="M237 284Q242 288 244 283" fill="none" stroke="${shade(skin, -0.35)}" stroke-width="3.5" stroke-linecap="round"/>
${mouths(shade(line, -0.1), "#ef8088")}
<path d="${FRONT}" fill="${hair.color}"/>
<path d="M176 150Q206 122 246 126" fill="none" stroke="${strands}" stroke-width="9" stroke-linecap="round" opacity=".75"/><path d="M262 129L272 132" stroke="${strands}" stroke-width="9" stroke-linecap="round" opacity=".75"/>
<path d="M238 166Q232 142 240 118" fill="none" stroke="${shade(hair.color, -0.22)}" stroke-width="3" stroke-linecap="round"/>
<g fill="none" stroke="${line}" stroke-width="6" stroke-linecap="round"><path class="brow bl" d="M175 217Q193 206 213 213"/><path class="brow br" d="M267 213Q287 206 305 217"/></g>
${ACCESSORY[accessory.kind](accessory.color)}
</g></svg>
`;
}
