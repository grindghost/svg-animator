/** Lesson drawings to practice on: plain SVG files with named parts. */
import { APP_ID, FORMAT_VERSION, METADATA_ID } from '@/io/format';

export interface Scene {
  id: string;
  label: string;
  /** Part selected when the scene opens, by its svg id. */
  first: string;
  svg: string;
}

const file = (body: string, animations: Record<string, { type: string; duration: number; params: object; anchor?: object }>) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480"><metadata id="${METADATA_ID}">${JSON.stringify({
    app: APP_ID,
    version: FORMAT_VERSION,
    animations: Object.fromEntries(Object.entries(animations).map(([id, a]) => [id, [{ id: `p-${id}`, ...a }]])),
    destinations: [],
  })}</metadata>${body}</svg>`;

const mito = (id: string, x: number, y: number, r: number) =>
  `<g id="${id}"><rect x="${x}" y="${y}" width="112" height="56" rx="28" fill="#d7341f" transform="rotate(${r} ${x + 56} ${y + 28})"/><path d="M${x + 20} ${y + 28}l9 -14 12 28 12 -28 12 28 12 -28 12 28 6 -12" fill="none" stroke="#ffd23f" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" transform="rotate(${r} ${x + 56} ${y + 28})"/></g>`;

const CELL = file(
  `<path id="membrane" d="M322 34C470 20 604 104 598 244C594 384 470 452 326 448C172 446 44 372 42 236C40 108 176 46 322 34Z" fill="#ffd9de" stroke="#d7341f" stroke-width="12"/>` +
    `<path id="vacuole" d="M492 118C532 126 552 162 540 198C528 230 480 232 458 206C434 174 452 112 492 118Z" fill="#9accff" stroke="#1f40cc" stroke-width="6"/>` +
    `<g id="golgi" fill="none" stroke="#0b6e4f" stroke-width="13" stroke-linecap="round"><path d="M112 164C150 122 216 112 252 128"/><path d="M130 190C164 154 214 144 244 154"/><path d="M150 214C178 188 208 178 232 180"/></g>` +
    `<g id="nucleus"><circle cx="318" cy="262" r="86" fill="#1f40cc"/><circle cx="318" cy="262" r="70" fill="none" stroke="#9accff" stroke-width="5" stroke-dasharray="22 12"/><circle cx="338" cy="246" r="28" fill="#1a1f3d"/></g>` +
    mito('mitochondrion-1', 446, 286, -24) + mito('mitochondrion-2', 120, 280, 28) + mito('mitochondrion-3', 318, 70, 8) +
    `<g id="ribosomes" fill="#1a1f3d"><circle cx="250" cy="372" r="9"/><circle cx="284" cy="396" r="9"/><circle cx="330" cy="386" r="9"/><circle cx="374" cy="404" r="9"/><circle cx="420" cy="376" r="9"/><circle cx="216" cy="398" r="9"/></g>`,
  { nucleus: { type: 'breath', duration: 2.4, params: { amount: 0.06 } } },
);

const VOLCANO = file(
  `<rect id="sky" width="640" height="480" fill="#cfe6ff"/>` +
    `<circle id="sun" cx="96" cy="92" r="44" fill="#ffd23f"/>` +
    `<g id="smoke" fill="#fff9ee"><circle cx="300" cy="92" r="36"/><circle cx="350" cy="68" r="46"/><circle cx="402" cy="100" r="32"/><path d="M300 92H402V132H300Z"/></g>` +
    `<path id="mountain" d="M60 392L268 172H372L580 392Z" fill="#1a1f3d"/>` +
    `<path id="layers" d="M150 296H490L532 340H108ZM222 220H418L446 250H194Z" fill="#3a4170"/>` +
    `<path id="ground" d="M0 392H640V480H0Z" fill="#0b6e4f"/>` +
    `<g id="magma"><ellipse cx="320" cy="436" rx="150" ry="36" fill="#d7341f"/><ellipse cx="320" cy="440" rx="104" ry="20" fill="#ffd23f"/></g>` +
    `<path id="chimney" d="M296 412V172H344V412Z" fill="#d7341f"/>` +
    `<path id="lava" d="M268 172H372L396 198C392 222 372 220 368 200C362 232 336 236 330 204C322 250 292 246 292 204C284 222 262 224 252 190Z" fill="#ff7a3d"/>` +
    `<g id="bombs" fill="#d7341f"><circle cx="232" cy="124" r="13"/><circle cx="440" cy="150" r="16"/><circle cx="466" cy="96" r="9"/></g>`,
  { smoke: { type: 'swim', duration: 6, params: { intensity: 0.9 } } },
);

const SPACE = file(
  `<rect id="sky" width="640" height="480" fill="#1a1f3d"/>` +
    `<g id="stars" fill="#fff9ee"><circle cx="70" cy="70" r="4"/><circle cx="196" cy="42" r="3"/><circle cx="420" cy="56" r="4"/><circle cx="584" cy="150" r="3"/><circle cx="52" cy="300" r="3"/><circle cx="150" cy="432" r="4"/><circle cx="476" cy="438" r="4"/><circle cx="600" cy="392" r="3"/></g>` +
    `<g id="orbits" fill="none" stroke="#5a659f" stroke-width="3"><circle cx="290" cy="244" r="122"/><circle cx="290" cy="244" r="196"/></g>` +
    `<g id="sun"><circle cx="290" cy="244" r="62" fill="#ffd23f"/><path d="M262 224A34 34 0 0 1 290 208" fill="none" stroke="#fff9ee" stroke-width="9" stroke-linecap="round"/></g>` +
    `<g id="earth"><circle cx="376" cy="158" r="28" fill="#9accff"/><path d="M352 148C366 138 376 152 370 160C364 168 354 164 349 160ZM382 166C394 160 402 164 402 170C396 182 384 182 380 176Z" fill="#0b6e4f"/></g>` +
    `<g id="saturn"><circle cx="126" cy="350" r="34" fill="#ffb3c0"/><path d="M74 366L178 334" stroke="#fff9ee" stroke-width="9" stroke-linecap="round"/></g>` +
    `<g id="rocket"><path d="M534 206C560 236 562 282 552 316H516C506 282 508 236 534 206Z" fill="#fff9ee"/><path d="M514 278L490 322L518 314ZM554 278L578 322L550 314Z" fill="#d7341f"/><circle cx="534" cy="258" r="13" fill="#1f40cc"/><path d="M522 320H546L534 362Z" fill="#ffd23f"/></g>`,
  { sun: { type: 'pulse', duration: 3, params: { amount: 0.05 } } },
);

export const SCENES: readonly Scene[] = [
  { id: 'cell', label: 'Cell', first: 'mitochondrion-1', svg: CELL },
  { id: 'volcano', label: 'Volcano', first: 'lava', svg: VOLCANO },
  { id: 'space', label: 'Solar system', first: 'rocket', svg: SPACE },
];
