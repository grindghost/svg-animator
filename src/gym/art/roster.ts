/**
 * The roster: one drawing per animation of the catalog. Every one is built
 * from flat shapes on a 200-unit-high scene, with the part that moves kept
 * apart from the parts that stay, so the real engine can animate it.
 */
import { ANIMATIONS, animationDef, withDefaults, type AnimationDef, type Params } from '@/anim/catalog';
import { APP_ID, FORMAT_VERSION, METADATA_ID } from '@/io/format';

export const C = {
  paint: '#fff9ee', ink: '#1a1f3d', yellow: '#ffd23f', pink: '#ffb3c0', sky: '#9accff', leaf: '#8fdba5', red: '#d7341f', blue: '#1f40cc', green: '#0b6e4f',
};

export interface Athlete {
  type: string;
  /** What the drawing is, for its accessible name. */
  name: string;
  /** Scene width (height is 200). */
  w?: number;
  back?: string;
  move: string;
  front?: string;
  params?: Params;
  duration?: number;
  anchor?: { x: number; y: number };
  /** How many frozen positions the trace shows; 0 for moves without one. */
  ghosts?: number;
}

const { paint: W, ink: K, yellow: Y, pink: P, leaf: L } = C;

export const ATHLETES: Record<string, Athlete> = {
  beating: {
    type: 'beating', name: 'Heart', ghosts: 3, params: { amplitude: 1.28 },
    move: `<path fill="${P}" d="M100 172L39 108A38 38 0 1 1 100 62A38 38 0 1 1 161 108Z"/><path fill="none" stroke="${W}" stroke-width="9" d="M52 88A19 19 0 0 1 71 69"/>`,
  },
  pulse: {
    type: 'pulse', name: 'Loudspeaker', ghosts: 3, params: { amount: 0.16 },
    back: `<path fill="${K}" d="M42 22H158V178H42Z"/><circle cx="100" cy="52" r="15" fill="${P}"/><circle cx="100" cy="52" r="5" fill="${K}"/>`,
    move: `<circle cx="100" cy="122" r="39" fill="${W}"/><circle cx="100" cy="122" r="25" fill="${Y}"/><circle cx="100" cy="122" r="10" fill="${K}"/>`,
  },
  breath: {
    type: 'breath', name: 'Lungs', ghosts: 4, params: { amount: 0.09 }, anchor: { x: 0.5, y: 0.2 },
    back: `<path fill="none" stroke="${W}" stroke-width="12" d="M100 18V74M100 70L76 92M100 70L124 92"/>`,
    move: `<path fill="${P}" d="M88 60C52 62 32 116 34 160C34 172 44 174 54 170L88 154Z"/><path fill="${P}" d="M112 60C148 62 168 116 166 160C166 172 156 174 146 170L112 154Z"/><path fill="none" stroke="${K}" stroke-width="5" d="M88 92L66 112M66 112V134M66 112L52 118M112 92L134 112M134 112V134M134 112L148 118"/>`,
  },
  squeeze: {
    type: 'squeeze', name: 'Jelly', ghosts: 3, params: { amount: 0.3 }, anchor: { x: 0.5, y: 1 },
    back: `<path fill="${W}" d="M18 164H182L166 180H34Z"/>`,
    move: `<path fill="${Y}" d="M44 164V108A56 56 0 0 1 156 108V164Z"/><path fill="${K}" d="M66 164V112A7 7 0 0 1 80 112V164ZM93 164V112A7 7 0 0 1 107 112V164ZM120 164V112A7 7 0 0 1 134 112V164Z"/><circle cx="100" cy="44" r="13" fill="${P}"/>`,
  },
  tremble: {
    type: 'tremble', name: 'Alarm clock', ghosts: 6, params: { intensity: 4 },
    move: `<path fill="none" stroke="${K}" stroke-width="10" d="M62 156L48 178M138 156L152 178M100 40V22"/><path fill="${Y}" d="M34 66A27 27 0 0 1 72 28ZM166 66A27 27 0 0 0 128 28Z"/><circle cx="100" cy="106" r="62" fill="${K}"/><circle cx="100" cy="106" r="48" fill="${W}"/><path fill="none" stroke="${K}" stroke-width="8" d="M100 74V106L122 120"/>`,
  },
  swim: {
    type: 'swim', name: 'Fish', ghosts: 5, params: { intensity: 1.8 }, duration: 2.6,
    move: `<path fill="${Y}" d="M128 100L184 58V142Z"/><path fill="${W}" d="M14 100A78 78 0 0 1 146 100A78 78 0 0 1 14 100Z"/><path fill="${P}" d="M80 67.500A78 78 0 0 1 146 100A78 78 0 0 1 80 132.500A62 62 0 0 0 80 67.500Z"/><circle cx="48" cy="92" r="8" fill="${K}"/>`,
  },
  skew: {
    type: 'skew', name: 'Flag', ghosts: 3, params: { skewAmount: 14 }, duration: 1.8, anchor: { x: 0, y: 0.5 },
    back: `<path fill="${K}" d="M38 18H50V182H38Z"/>`,
    move: `<path fill="${W}" d="M50 30H172V114H50Z"/><path fill="${K}" d="M50 30H90V72H50ZM131 30H172V72H131ZM90 72H131V114H90Z"/>`,
  },
  'flip-horizontal': {
    type: 'flip-horizontal', name: 'Coin', ghosts: 5, duration: 1.6,
    move: `<circle cx="100" cy="100" r="68" fill="${Y}"/><circle cx="100" cy="100" r="52" fill="none" stroke="${K}" stroke-width="6"/><path fill="${K}" d="M100 62L110 90H139L116 107L124 135L100 118L76 135L84 107L61 90H90Z"/>`,
  },
  spin: {
    type: 'spin', name: 'Pinwheel', ghosts: 4, params: { easing: 'smooth' }, duration: 1.8,
    back: `<path fill="${K}" d="M95 84H105V186H95Z"/>`,
    move: `<path fill="${W}" d="M100 84V20A64 64 0 0 1 132 52Z"/><path fill="${Y}" d="M100 84H164A64 64 0 0 1 132 116Z"/><path fill="${W}" d="M100 84V148A64 64 0 0 1 68 116Z"/><path fill="${Y}" d="M100 84H36A64 64 0 0 1 68 52Z"/><circle cx="100" cy="84" r="9" fill="${K}"/>`,
  },
  clock: {
    type: 'clock', name: 'Clock', ghosts: 12, anchor: { x: 0.5, y: 1 },
    back: `<circle cx="100" cy="100" r="80" fill="${W}"/><path stroke="${K}" stroke-width="8" d="M100 28V42M100 158V172M28 100H42M158 100H172"/><path stroke="${K}" stroke-width="12" d="M100 100L128 116"/>`,
    move: `<path fill="${K}" d="M95 44H105V100H95Z"/>`,
    front: `<circle cx="100" cy="100" r="10" fill="${P}"/>`,
  },
  metronome: {
    type: 'metronome', name: 'Metronome', ghosts: 7, params: { angle: 24 }, duration: 1.4, anchor: { x: 0.5, y: 1 },
    back: `<path fill="${K}" d="M78 24H122L160 180H40Z"/>`,
    move: `<path fill="${W}" d="M96 26H104V156H96Z"/><path fill="${Y}" d="M84 54H116L110 80H90Z"/>`,
    front: `<path fill="${P}" d="M50 140H150L160 180H40Z"/>`,
  },

  bounce: {
    type: 'bounce', name: 'Ball', ghosts: 6, params: { height: 104, squash: 0.3 }, duration: 1.1,
    back: `<path fill="${K}" d="M52 180H148V187H52Z"/>`,
    move: `<circle cx="100" cy="146" r="34" fill="${Y}"/><path fill="none" stroke="${K}" stroke-width="5" d="M66 146H134M100 112V180M77 121A34 34 0 0 1 77 171M123 121A34 34 0 0 0 123 171"/>`,
  },
  'bounce-alt': {
    type: 'bounce-alt', name: 'Frog', ghosts: 4, params: { height: 58 }, duration: 0.8,
    move: `<circle cx="66" cy="92" r="19" fill="${L}"/><circle cx="134" cy="92" r="19" fill="${L}"/><path fill="${L}" d="M36 180V148A64 52 0 0 1 164 148V180Z"/><circle cx="66" cy="90" r="9" fill="${K}"/><circle cx="134" cy="90" r="9" fill="${K}"/><path fill="none" stroke="${K}" stroke-width="6" d="M70 126A36 22 0 0 0 130 126"/><path fill="${K}" d="M68 180V160A8 8 0 0 1 84 160V180ZM116 180V160A8 8 0 0 1 132 160V180Z"/>`,
  },
  yoyo: {
    type: 'yoyo', name: 'Yo-yo', ghosts: 5, params: { distance: 96, direction: 'down' },
    back: `<path stroke="${W}" stroke-width="4" d="M100 16V150"/><path fill="${P}" d="M70 6H130V24H70Z"/>`,
    move: `<circle cx="100" cy="58" r="30" fill="${W}"/><circle cx="100" cy="58" r="18" fill="${K}"/><circle cx="100" cy="58" r="7" fill="${Y}"/>`,
  },
  bungee: {
    type: 'bungee', name: 'Spider', ghosts: 6, params: { distance: 48, direction: 'down' },
    back: `<path stroke="${W}" stroke-width="4" d="M100 4V176"/>`,
    move: `<path fill="none" stroke="${K}" stroke-width="6" d="M100 98L66 78L54 94M100 104H60L48 118M100 98L134 78L146 94M100 104H140L152 118M100 110L68 126L64 142M100 110L132 126L136 142"/><circle cx="100" cy="102" r="25" fill="${K}"/><circle cx="91" cy="106" r="7" fill="${W}"/><circle cx="109" cy="106" r="7" fill="${W}"/>`,
  },
  'scroll-vertical': {
    type: 'scroll-vertical', name: 'Conveyor belt', w: 400, ghosts: 0, params: { distance: 80, direction: 'right' }, duration: 2.4,
    back: `<path fill="${K}" d="M30 146H370V166H30Z"/><g fill="${W}"><circle cx="110" cy="156" r="5"/><circle cx="155" cy="156" r="5"/><circle cx="200" cy="156" r="5"/><circle cx="245" cy="156" r="5"/><circle cx="290" cy="156" r="5"/></g>`,
    move: `<path fill="${Y}" d="M16 102H60V146H16ZM96 102H140V146H96ZM176 102H220V146H176ZM256 102H300V146H256Z"/><path fill="${K}" d="M32 102H44V122H32ZM112 102H124V122H112ZM192 102H204V122H192ZM272 102H284V122H272Z"/>`,
    front: `<path fill="${P}" d="M0 70H76V178H0ZM324 70H400V178H324Z"/><path fill="${K}" d="M60 88H76V146H60ZM324 88H340V146H324Z"/>`,
  },
  orbit: {
    type: 'orbit', name: 'Moon', ghosts: 10, params: { diameter: 150 },
    back: `<circle cx="100" cy="100" r="40" fill="${Y}"/><path fill="${K}" d="M64 82H112V92H60.800ZM88 110H138.700A40 40 0 0 1 135 120H88Z"/>`,
    move: `<circle cx="100" cy="100" r="17" fill="${W}"/><circle cx="106" cy="95" r="4.500" fill="${K}"/>`,
  },
  'offset-path': {
    type: 'offset-path', name: 'Paper plane', w: 400, ghosts: 0, duration: 5,
    params: { path: 'M24 160C120 172 236 150 236 88A44 44 0 1 0 192 132C260 140 330 110 380 34' },
    back: `<path fill="none" stroke="${W}" stroke-width="4" stroke-dasharray="2 12" stroke-linecap="round" d="M24 160C120 172 236 150 236 88A44 44 0 1 0 192 132C260 140 330 110 380 34"/>`,
    move: `<path fill="${W}" d="M56 160L-10 134L4 160L-10 186Z"/><path fill="${Y}" d="M56 160L4 160L-10 186Z"/>`,
  },

  fade: {
    type: 'fade', name: 'Ghost', ghosts: 0, params: { to: 0.08, back: true }, duration: 2.4,
    move: `<path fill="${W}" d="M42 178V86A58 58 0 0 1 158 86V178L138.700 160L119.300 178L100 160L80.700 178L61.300 160Z"/><circle cx="80" cy="88" r="10" fill="${K}"/><circle cx="122" cy="88" r="10" fill="${K}"/><circle cx="101" cy="116" r="8" fill="${K}"/>`,
  },
  blink: {
    type: 'blink', name: 'Light bulb', ghosts: 0, params: { to: 0.1 },
    back: `<path fill="${W}" d="M76 140V128A48 48 0 1 1 124 128V140Z"/><path fill="${K}" d="M76 146H124V156H76ZM80 162H120V172H80ZM90 178H110V186H90Z"/>`,
    move: `<path fill="${Y}" d="M76 140V128A48 48 0 1 1 124 128V140Z"/><path stroke="${Y}" stroke-width="9" d="M100 4V22M38 26L50 38M162 26L150 38M14 86H32M186 86H168"/>`,
    front: `<path fill="none" stroke="${K}" stroke-width="5" d="M90 140V98L100 108L110 98V140"/>`,
  },
  blur: {
    type: 'blur', name: 'Eye chart', ghosts: 0, params: { blurAmount: 6 }, duration: 2.4,
    back: `<path fill="${W}" d="M40 12H160V188H40Z"/>`,
    move: `<path fill="${K}" d="M76 28H124V40H89V50H119V61H89V72H124V84H76ZM64 100H92V108H82V130H74V108H64ZM108 100H136V108H117V122H136V130H108ZM60 146H67V166H60ZM76 146H94V152H83V160H94V166H76ZM102 146H109V153H114V146H121V166H114V159H109V166H102ZM129 146H136V160H143V166H129Z"/>`,
  },
  boiled: {
    type: 'boiled', name: 'Hot soup', ghosts: 0, params: { intensity: 14, frequency: 0.03 }, duration: 4,
    back: `<path fill="${W}" d="M28 112H172A72 66 0 0 1 28 112Z"/><path fill="${K}" d="M20 102H180V114H20ZM72 176H128V186H72Z"/>`,
    move: `<path fill="none" stroke="${Y}" stroke-width="10" stroke-linecap="round" d="M64 88C52 70 76 58 64 34M100 88C88 66 112 50 100 20M136 88C124 70 148 58 136 34"/>`,
  },
  'stroke-dash': {
    type: 'stroke-dash', name: 'Treasure trail', w: 400, ghosts: 0, params: { dashLength: 16, gapLength: 14 },
    back: `<path fill="${W}" d="M30 134L48 84L66 134ZM74 134L86 100L98 134Z"/><path stroke="${P}" stroke-width="16" d="M330 34L372 76M372 34L330 76"/>`,
    move: `<path fill="none" stroke="${Y}" stroke-width="9" d="M48 156H150A34 34 0 0 0 150 88H140A30 30 0 0 1 140 28H214A40 40 0 0 1 254 68V110A34 34 0 0 0 322 110V96"/>`,
  },
};

export interface Entry {
  athlete: Athlete;
  def: AnimationDef;
  /** Jersey number: the position in the catalog. */
  no: number;
}

/** Catalog order. An animation added later without a drawing is left out here, not broken. */
export const ROSTER: readonly Entry[] = ANIMATIONS.flatMap((def, i) => {
  const athlete = ATHLETES[def.type];
  return athlete ? [{ athlete, def, no: i + 1 }] : [];
});

export const MOVE_COUNT = ANIMATIONS.length;

export const specOf = (a: Athlete) => {
  const def = animationDef(a.type)!;
  return {
    id: `gym-${a.type}`,
    type: a.type,
    duration: a.duration ?? def.duration,
    params: withDefaults(def, a.params ?? {}),
    ...(a.anchor ? { anchor: a.anchor } : {}),
  };
};

/** The drawing as an editable file: its animation travels in the editor's own metadata. */
export function athleteFile(a: Athlete): { name: string; text: string } {
  const single = (a.move.match(/<(path|circle)/g) ?? []).length === 1;
  const slug = a.name.toLowerCase().replace(/\W+/g, '-');
  const moving = single ? a.move.replace(/^<(path|circle)/, `<$1 id="${slug}"`) : `<g id="${slug}">${a.move}</g>`;
  const meta = JSON.stringify({ app: APP_ID, version: FORMAT_VERSION, animations: { [slug]: [specOf(a)] }, destinations: [] });
  const w = a.w ?? 200;
  const ground = `<path id="floor" fill="${{ Emphasis: C.red, Motion: C.blue, Effects: C.green }[animationDef(a.type)!.group]}" d="M-40 -40H${w + 40}V240H-40Z"/>`;
  const text = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -40 ${w + 80} 280" width="${(w + 80) * 2}" height="560"><metadata id="${METADATA_ID}">${meta}</metadata>${ground}${a.back ? `<g id="still">${a.back}</g>` : ''}${moving}${a.front ? `<g id="front">${a.front}</g>` : ''}</svg>`;
  return { name: `${slug}.svg`, text };
}
