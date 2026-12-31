/** One playable figure per idea. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ANIMATIONS, animationDef, GROUPS, usesAnchor, withDefaults, type Params } from '@/anim/catalog';
import type { Rect } from '@/core/geometry';
import type { AnimationSpec } from '@/core/model';
import { ATHLETES, C } from '../art/roster';
import { SCENES } from '../art/scenes';
import { Stretch } from '../Mark';
import { mode } from '../motion';
import { MOVES, SHORTCUTS } from './book';
import { Code, fileOf, Num, Pick, Scene, spec, TEAM, type Subject } from './live';

/** Splits a practice drawing around one of its parts. */
function around(sceneId: string, part: string): Subject {
  const root = new DOMParser().parseFromString(SCENES.find((s) => s.id === sceneId)!.svg, 'image/svg+xml').documentElement;
  const kids = [...root.children].filter((n) => n.localName !== 'metadata');
  const at = kids.findIndex((n) => n.id === part);
  const text = (list: Element[]) => list.map((n) => new XMLSerializer().serializeToString(n)).join('');
  return { id: part, back: text(kids.slice(0, at)), move: text(kids.slice(at, at + 1)), front: text(kids.slice(at + 1)) };
}

// ---------- First minute ----------

const STEPS = [
  ['Open an SVG', 'Drop it anywhere in the window, or choose Import. No file at hand? The editor lends you one.'],
  ['Click the part that should move', 'A frame appears around it. Here, the nucleus.'],
  ['Pick a move', 'In the Animate tab, hover a move to try it on your drawing. Click to keep it.'],
  ['Tune it', 'Slower, bigger, later. Every setting shows its effect right away.'],
  ['Export', 'You get one SVG file. It plays by itself, and it opens again here with every move still editable.'],
] as const;

export function FirstMinute() {
  const [at, setAt] = useState(0);
  const [box, setBox] = useState<Rect | null>(null);
  const subject = useMemo(() => around('cell', 'nucleus'), []);
  const specs = at < 2 ? [] : [at === 2 ? spec('breath') : spec('breath', { amount: 0.14 }, { duration: 3.4 })];
  const size = at === 4 && box ? new Blob([fileOf(subject, specs, box, '0 0 640 480')]).size / 1024 : 0;
  return (
    <div class="demo minute">
      <ol class="minute-steps">
        {STEPS.map(([title, text], i) => (
          <li key={title}>
            <button aria-pressed={at === i} onClick={() => setAt(i)}>
              <span class="minute-no">{i + 1}</span>
              <Stretch>{title}</Stretch>
            </button>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <div class="minute-board">
        <Scene subject={subject} specs={specs} view="0 0 640 480" restart={at} onBox={setBox} label={`Step ${at + 1}: ${STEPS[at]![0]}`}>
          {box && at >= 1 && at < 4 && (
            <g pointer-events="none">
              <rect x={box.x - 16} y={box.y - 16} width={box.width + 32} height={box.height + 32} fill="none" stroke={C.ink} stroke-width="4" stroke-dasharray="14 9" />
            </g>
          )}
        </Scene>
        <p class="minute-tag" aria-live="polite">
          {['cell.svg is open', 'nucleus is selected', 'Breathe, 2 s, forever', 'Breathe, 3.4 s, a little more', `cell.svg, ${size.toFixed(1)} KB, plays by itself`][at]}
        </p>
      </div>
    </div>
  );
}

// ---------- Prepare ----------

const VOLCANO_PARTS = ['sun', 'smoke', 'mountain', 'layers', 'magma', 'chimney', 'lava', 'bombs'];

export function Parts() {
  const [split, setSplit] = useState(true);
  const [hit, setHit] = useState('lava');
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => {
    const root = new DOMParser().parseFromString(SCENES.find((s) => s.id === 'volcano')!.svg, 'image/svg+xml').documentElement;
    root.querySelector('metadata')?.remove();
    return `<svg viewBox="0 0 640 480" role="img" aria-label="A volcano made of ${VOLCANO_PARTS.length} parts"><g>${root.innerHTML}</g></svg>`;
  }, []);
  const nudge = (id: string) => {
    setHit(id);
    if (mode.value === 'still') return;
    const el = split ? ref.current?.querySelector(`#${id}`) : ref.current?.querySelector('svg > g');
    if (!(el instanceof SVGElement)) return;
    el.style.transformBox = 'fill-box';
    el.style.transformOrigin = '50% 100%';
    el.animate([{ transform: 'none' }, { transform: 'translateY(-22px) scale(0.97, 1.05)' }, { transform: 'scale(1.05, 0.93)' }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
  };
  return (
    <div class="demo parts-demo">
      <div class="seg" role="group" aria-label="How the drawing was made">
        <button aria-pressed={split} onClick={() => setSplit(true)}>Named parts</button>
        <button aria-pressed={!split} onClick={() => setSplit(false)}>One merged shape</button>
      </div>
      <div
        ref={ref}
        class={`parts-art${split ? '' : ' is-one'}`}
        onClick={(e) => {
          const id = split ? (e.target as Element).closest('svg > g > [id]')?.id : 'all';
          if (id && (id === 'all' || VOLCANO_PARTS.includes(id))) nudge(id);
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <div class="parts-list" role="group" aria-label="Layers">
        {(split ? VOLCANO_PARTS : ['path']).map((id) => (
          <button key={id} aria-pressed={hit === id || !split} onClick={() => nudge(split ? id : 'all')}>{id}</button>
        ))}
        <p>{split ? 'Eight parts, eight things you can animate. Click one.' : 'One shape. All of it moves, or none of it.'}</p>
      </div>
    </div>
  );
}

// ---------- Moves ----------

const DRAWN = ANIMATIONS.filter((a) => ATHLETES[a.type]);

export function MoveBook() {
  const [type, setType] = useState(() => {
    const asked = location.hash.replace('#move-', '');
    return ATHLETES[asked] ? asked : 'bounce';
  });
  const athlete = ATHLETES[type]!;
  const def = animationDef(type)!;
  const note = MOVES[type]!;
  const [edits, setEdits] = useState<Params>({});
  const [duration, setDuration] = useState<number | null>(null);
  const [box, setBox] = useState<Rect | null>(null);
  const pick = (t: string) => {
    setType(t);
    setEdits({});
    setDuration(null);
  };
  useEffect(() => {
    const on = () => {
      const t = location.hash.match(/^#move-(.+)/)?.[1];
      if (t && ATHLETES[t]) {
        pick(t);
        document.getElementById('move-stage')?.scrollIntoView({ block: 'center' });
      }
    };
    on();
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  const params = withDefaults(def, { ...athlete.params, ...edits });
  const s: AnimationSpec = { ...spec(type, params, { duration: duration ?? athlete.duration ?? def.duration }), ...(athlete.anchor ? { anchor: athlete.anchor } : {}) };
  const subject: Subject = { id: athlete.name.toLowerCase().replace(/\W+/g, '-'), move: athlete.move, back: athlete.back, front: athlete.front };
  const view = `-20 -20 ${(athlete.w ?? 200) + 40} 240`;
  const code = box ? fileOf(subject, [s], box, view).match(/<(?:animate\w*|feTurbulence)[^>]*>/g)?.join('\n') ?? '' : '';

  return (
    <div class="movebook">
      <div class="movebook-index" role="group" aria-label="Moves">
        {GROUPS.map((g) => (
          <div key={g} class={`index-team is-${TEAM[g]}`}>
            <h3>{g}</h3>
            {DRAWN.filter((a) => a.group === g).map((a) => (
              <button key={a.type} aria-pressed={a.type === type} onClick={() => pick(a.type)}><Stretch>{a.label}</Stretch></button>
            ))}
          </div>
        ))}
      </div>
      <div class={`movebook-stage is-${TEAM[def.group]}`} id="move-stage">
        <Scene key={type} subject={subject} specs={[s]} view={view} onBox={setBox} label={`${athlete.name}, animated with ${def.label}`} />
      </div>
      <div class="movebook-page">
        <h3>{def.label}</h3>
        <p>{note.use}</p>
        {note.tip && <p class="tip">{note.tip}</p>}
        <div class="knobs">
          <Range label="Duration" value={s.duration} min={0.3} max={10} step={0.1} unit="s" onChange={setDuration} />
          {def.params.map((pd) =>
            pd.kind === 'number' ? (
              <Range key={pd.key} label={pd.label} value={params[pd.key] as number} min={pd.min} max={['px', undefined].includes(pd.unit) && pd.max > 150 ? 150 : pd.max} step={pd.step} unit={pd.unit} onChange={(v) => setEdits({ ...edits, [pd.key]: v })} />
            ) : pd.kind === 'choice' ? (
              <div class="knob" key={pd.key}>
                <span>{pd.label}</span>
                <div class="seg" role="group" aria-label={pd.label}>
                  {pd.options.map((o) => <button key={o.value} aria-pressed={params[pd.key] === o.value} onClick={() => setEdits({ ...edits, [pd.key]: o.value })}>{o.label}</button>)}
                </div>
              </div>
            ) : pd.kind === 'toggle' ? (
              <label class="knob is-check" key={pd.key}>
                <input type="checkbox" checked={params[pd.key] as boolean} onChange={(e) => setEdits({ ...edits, [pd.key]: e.currentTarget.checked })} /> <span>{pd.label}</span>
              </label>
            ) : null,
          )}
        </div>
        <p class="fine">Starts at {def.duration}&nbsp;s when you add it in the editor. {usesAnchor(s) ? 'Has an origin you can move.' : 'Has no origin: it does not turn or change size.'}</p>
        <details class="under-hood">
          <summary>The code it writes</summary>
          <Code label={`SMIL for ${def.label}`}>{code}</Code>
        </details>
      </div>
    </div>
  );
}

function Range({ label, value, min, max, step, unit = '', onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label class="knob">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onInput={(e) => onChange(Number(e.currentTarget.value))} />
      <output>{Math.round(value * 1000) / 1000}{unit && (unit === '×' || unit === '°' ? unit : ` ${unit}`)}</output>
    </label>
  );
}

// ---------- Timing ----------

const BALL = (color: string): Subject => ({ id: 'ball', move: `<circle cx="100" cy="146" r="30" fill="${color}"/>`, back: `<path fill="${C.paint}" d="M40 176H160V182H40Z"/>` });
const BALLS = [BALL(C.yellow), BALL(C.pink), BALL(C.sky)];

export function Relay() {
  const [dur, setDur] = useState(0.9);
  const [d2, setD2] = useState(0.3);
  const [d3, setD3] = useState(0.6);
  const [times, setTimes] = useState('3');
  const [go, setGo] = useState(0);
  const heads = useRef<HTMLDivElement>(null);
  const delays = [0, d2, d3];
  const n = Number(times);
  const span = Math.max(...delays) + dur * (n || 5);
  const onTime = useCallback((t: number) => {
    heads.current?.style.setProperty('--t', String(Math.min(1, n ? t / span : (t % span) / span)));
  }, [span, n]);
  return (
    <div class="demo relay">
      <p class="sentence is-small">
        Each ball takes <Num label="Duration" value={dur} min={0.4} max={3} step={0.1} unit="s" onChange={setDur} />. The second one waits{' '}
        <Num label="Delay of the second ball" value={d2} min={0} max={3} step={0.1} unit="s" onChange={setD2} />, the third{' '}
        <Num label="Delay of the third ball" value={d3} min={0} max={3} step={0.1} unit="s" onChange={setD3} />. They bounce{' '}
        <Pick label="Repeat" value={times} options={[['0', 'forever'], ['1', 'once'], ['2', 'twice'], ['3', 'three times'], ['5', 'five times']]} onChange={setTimes} />.
      </p>
      <div class="relay-balls">
        {BALLS.map((b, i) => (
          <Scene key={i} subject={b} specs={[spec('bounce', { height: 96, squash: 0.35 }, { duration: dur, delay: delays[i], ...(n ? { repeat: n } : {}) })]} restart={`${go}${dur}${d2}${d3}${times}`} onTime={i === 0 ? onTime : undefined} label={`Ball ${i + 1}, delay ${delays[i]} seconds`} />
        ))}
      </div>
      <div class="lanes" ref={heads} aria-hidden="true">
        {delays.map((d, i) => (
          <div key={i} class={`lane lane-${i + 1}`}>
            {d > 0 && <i class="lane-wait" style={{ width: `${(d / span) * 100}%` }} />}
            {Array.from({ length: n || Math.ceil((span - d) / dur) }, (_, k) => <i key={k} class="lane-rep" style={{ width: `${(dur / span) * 100}%` }} />)}
          </div>
        ))}
        <i class="lane-head" />
      </div>
      <button class="paint-btn is-light is-small" onClick={() => setGo(go + 1)}><Stretch>Start over</Stretch></button>
    </div>
  );
}

// ---------- Origin ----------

const ARM: Subject = { id: 'arm', move: `<path fill="${C.yellow}" d="M84 40H116V170H84Z"/><circle cx="100" cy="40" r="30" fill="${C.paint}"/><circle cx="90" cy="34" r="5" fill="${C.ink}"/><circle cx="110" cy="34" r="5" fill="${C.ink}"/><path d="M88 48A14 14 0 0 0 112 48" fill="none" stroke="${C.ink}" stroke-width="4"/>` };
const POINTS = ['top left', 'top', 'top right', 'left', 'center', 'right', 'bottom left', 'bottom', 'bottom right'];

export function OriginLab() {
  const [a, setA] = useState({ x: 0.5, y: 1 });
  const [type, setType] = useState('metronome');
  const [box, setBox] = useState<Rect | null>(null);
  const drag = useRef(false);
  const at = box && { x: box.x + a.x * box.width, y: box.y + a.y * box.height };
  const place = (e: PointerEvent) => {
    const m = (e.currentTarget as SVGGraphicsElement).getScreenCTM();
    if (!m || !box) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const snap = (v: number) => {
      const near = [0, 0.5, 1].find((s) => Math.abs(s - v) < 0.06);
      return near ?? Math.round(Math.min(1.6, Math.max(-0.6, v)) * 100) / 100;
    };
    setA({ x: snap((p.x - box.x) / box.width), y: snap((p.y - box.y) / box.height) });
  };
  const i = POINTS.findIndex((_, k) => a.x === (k % 3) / 2 && a.y === Math.floor(k / 3) / 2);
  return (
    <div class="demo origin">
      <Scene class="origin-stage" subject={ARM} specs={[spec(type, type === 'metronome' ? { angle: 26 } : {}, { duration: type === 'spin' ? 3 : 1.6, anchor: a })]} view="-70 -50 340 300" restart={type} onBox={setBox} label={`A puppet that moves around its ${i >= 0 ? POINTS[i] : 'chosen point'}`}>
        <rect
          class="origin-pad" x="-70" y="-50" width="340" height="300" fill="transparent"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = true;
            place(e);
          }}
          onPointerMove={(e) => drag.current && place(e)}
          onLostPointerCapture={() => (drag.current = false)}
        />
        {box && <rect x={box.x} y={box.y} width={box.width} height={box.height} fill="none" stroke={C.paint} stroke-width="1.5" stroke-dasharray="5 5" pointer-events="none" />}
        {at && <g pointer-events="none" transform={`translate(${at.x} ${at.y})`}><circle r="11" fill={C.red} stroke={C.paint} stroke-width="3" /><path d="M-18 0H18M0 -18V18" stroke={C.paint} stroke-width="3" /></g>}
      </Scene>
      <div class="origin-side">
        <p class="sentence is-small">
          The puppet <Pick label="Move" value={type} options={[['metronome', 'swings'], ['spin', 'spins'], ['squeeze', 'wobbles'], ['beating', 'beats']]} onChange={setType} /> around {i >= 0 ? `its ${POINTS[i]}` : 'the point you chose'}.
        </p>
        <div class="nine" role="group" aria-label="Origin">
          {POINTS.map((p, k) => <button key={p} aria-label={p} aria-pressed={k === i} onClick={() => setA({ x: (k % 3) / 2, y: Math.floor(k / 3) / 2 })} />)}
        </div>
        <p>Use the nine points, or drag the target on the drawing. It may sit outside the part: that is how a planet turns around a star.</p>
      </div>
    </div>
  );
}

// ---------- Stacking ----------

const PLANE: Subject = { id: 'star', move: `<path fill="${C.yellow}" d="M100 62L111 88L139 90L118 108L124 136L100 121L76 136L82 108L61 90L89 88Z"/><circle cx="100" cy="101" r="8" fill="${C.ink}"/>` };

export function Stack() {
  const [order, setOrder] = useState<('yoyo' | 'spin')[]>(['yoyo', 'spin']);
  const [off, setOff] = useState<string[]>([]);
  const make = { yoyo: spec('yoyo', { distance: 95, direction: 'right' }, { duration: 3 }), spin: spec('spin', { easing: 'linear' }, { duration: 3 }) };
  const specs = order.filter((t) => !off.includes(t)).map((t) => make[t]);
  const [first, second] = order.map((t) => animationDef(t)!.label);
  return (
    <div class="demo stack">
      <Scene subject={PLANE} specs={specs} view="-50 -50 300 300" restart={`${order}${off}`} label={`A star with ${first} around ${second}`} />
      <div class="stack-side">
        <div class="nest" aria-label={`${first} wraps ${second}, which wraps the star`} role="img">
          <span class={off.includes(order[0]!) ? 'is-off' : ''}>{first}<span class={off.includes(order[1]!) ? 'is-off' : ''}>{second}<b>star</b></span></span>
        </div>
        <p>{off.length ? 'One move is muted: kept in your project, left out of what plays and what you export.' : order[0] === 'yoyo' ? 'Yo-yo is outside. The star spins on itself while it travels back and forth.' : 'Spin is outside. It turns the whole trip, so the star swings around the floor.'}</p>
        <div class="actions">
          <button class="paint-btn is-light is-small" onClick={() => setOrder([order[1]!, order[0]!])}><Stretch>Swap the order</Stretch></button>
          {order.map((t) => (
            <button key={t} class="paint-btn is-ghost is-small" aria-pressed={off.includes(t)} onClick={() => setOff(off.includes(t) ? off.filter((o) => o !== t) : [...off, t])}>{off.includes(t) ? 'Unmute' : 'Mute'} {animationDef(t)!.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- Paths ----------

const LINES = [
  ['Loop', 'M40 190C150 210 330 190 330 100A62 62 0 1 0 262 160C340 172 450 140 560 50'],
  ['Zigzag', 'M40 190L140 60L230 190L330 60L430 190L560 60'],
  ['Wave', 'M40 130C90 30 140 30 190 130C240 230 290 230 340 130C390 30 440 30 490 130L560 190'],
] as const;
const FLYER: Subject = { id: 'plane', move: `<path fill="${C.paint}" d="M334 125L270 98L284 125L270 152Z"/><path fill="${C.yellow}" d="M334 125L284 125L270 152Z"/>` };

/** Freehand points to a smooth path: thinned, then a curve through what is left. */
function smooth(raw: [number, number][]): string {
  const p = raw.filter((_, i) => i === 0 || i === raw.length - 1 || i % 6 === 0);
  const f = (v: number) => Math.round(v);
  let d = `M${f(p[0]![0])} ${f(p[0]![1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, e] = [p[i - 1] ?? p[i]!, p[i]!, p[i + 1]!, p[i + 2] ?? p[i + 1]!];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return d;
}

export function PathPad() {
  const [d, setD] = useState<string>(LINES[0][1]);
  const [orient, setOrient] = useState(true);
  const [dur, setDur] = useState(4);
  const [draft, setDraft] = useState<[number, number][] | null>(null);
  const point = (e: PointerEvent): [number, number] => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform((e.currentTarget as SVGGraphicsElement).getScreenCTM()!.inverse());
    return [p.x, p.y];
  };
  const shown = draft && draft.length > 1 ? smooth(draft) : d;
  return (
    <div class="demo path-demo">
      <Scene class="path-pad" subject={FLYER} on={!draft} specs={[spec('offset-path', { path: d, orient }, { duration: dur })]} view="0 0 600 250" restart={d} label="A paper plane following a line you can redraw">
        <path d={shown} fill="none" stroke={C.paint} stroke-width="4" stroke-dasharray="2 11" stroke-linecap="round" pointer-events="none" />
        <rect
          width="600" height="250" fill="transparent" class="path-hit"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDraft([point(e)]);
          }}
          onPointerMove={(e) => {
            if (!draft) return;
            const p = point(e);
            const last = draft[draft.length - 1]!;
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 3) setDraft([...draft, p]);
          }}
          onLostPointerCapture={() => {
            if (draft && draft.length > 8) setD(smooth(draft));
            setDraft(null);
          }}
        />
      </Scene>
      <p class="path-call">Draw a flight plan with your finger or your mouse.</p>
      <div class="path-tools">
        <div class="seg" role="group" aria-label="Ready-made lines">
          {LINES.map(([name, line]) => <button key={name} aria-pressed={d === line} onClick={() => setD(line)}>{name}</button>)}
        </div>
        <label class="knob is-check"><input type="checkbox" checked={orient} onChange={(e) => setOrient(e.currentTarget.checked)} /> <span>Turn with the path</span></label>
        <p class="sentence is-small">One trip takes <Num label="Duration" value={dur} min={1} max={10} step={0.1} unit="s" onChange={setDur} />.</p>
      </div>
      <Code label="Path data">{d}</Code>
    </div>
  );
}

// ---------- Keyboard ----------

const ROWS = [
  ['escape', '1', '2', '7', '0', '-', '=', 'delete'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '[', ']', '\\'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'arrows'],
  ['space'],
];
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const NAMES: Record<string, string> = { mod: mac ? '⌘' : 'Ctrl', shift: mac ? '⇧' : 'Shift', alt: mac ? '⌥' : 'Alt', delete: mac ? '⌫' : 'Del', escape: 'Esc', space: 'Space', arrows: '← ↑ ↓ →' };
const ALL = SHORTCUTS.flatMap((g) => g.keys);
export const keyLabel = (combo: string) => combo.split('+').map((k) => NAMES[k] ?? k.toUpperCase());
const CODES: Record<string, string> = { Escape: 'escape', Backspace: 'delete', Delete: 'delete', Space: 'space', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', ArrowLeft: 'arrows', ArrowRight: 'arrows', ArrowUp: 'arrows', ArrowDown: 'arrows' };

export function Keyboard() {
  const [mods, setMods] = useState<string[]>([]);
  const [last, setLast] = useState('');
  const [held, setHeld] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const find = (key: string, m: string[]) => ALL.find(([combo]) => combo === [...['mod', 'shift', 'alt'].filter((x) => m.includes(x)), key].join('+') || combo === [...['mod', 'alt', 'shift'].filter((x) => m.includes(x)), key].join('+'));
  useEffect(() => {
    let near = false;
    const io = new IntersectionObserver(([e]) => (near = !!e?.isIntersecting), { threshold: 0.4 });
    io.observe(ref.current!);
    const of = (e: KeyboardEvent) => [e.metaKey || e.ctrlKey ? 'mod' : '', e.shiftKey ? 'shift' : '', e.altKey ? 'alt' : ''].filter(Boolean);
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!near || t.closest('input, select, textarea, [role=slider]')) return;
      const m = of(e);
      setMods(m);
      const key = CODES[e.code] ?? e.code.replace(/^(Key|Digit)/, '').toLowerCase();
      if (!ROWS.some((r) => r.includes(key))) return;
      setHeld(key);
      const hit = find(key, m);
      if (hit) setLast([...m, key].join('+'));
      // Keep the browser's own save, open and bookmark windows out of the rehearsal.
      if (m.includes('mod') && ['s', 'o', 'e', 'd', 'g'].includes(key)) e.preventDefault();
      // The page would jump while the reader tries the space bar.
      if (key === 'space' && !t.closest('button, a, summary')) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (!near) return;
      setMods(of(e));
      setHeld('');
    };
    const blur = () => {
      setMods([]);
      setHeld('');
    };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    return () => {
      io.disconnect();
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
    };
  }, []);
  const parts = last.split('+');
  const hit = last ? find(parts[parts.length - 1]!, parts.slice(0, -1)) : undefined;
  return (
    <div class="demo keyboard" ref={ref}>
      <p class="key-says" aria-live="polite">{hit ? <><kbd>{keyLabel(last).join(' ')}</kbd> {hit[1]}</> : 'Press any key. Nothing here can break.'}</p>
      <div class="keys">
        {ROWS.map((row, r) => (
          <div class="key-row" key={r}>
            {r === 4 && ['mod', 'shift', 'alt'].map((m) => (
              <button key={m} class="key is-mod" aria-pressed={mods.includes(m)} onClick={() => setMods(mods.includes(m) ? mods.filter((x) => x !== m) : [...mods, m])}>{NAMES[m]}</button>
            ))}
            {row.map((k) => {
              const does = find(k, mods);
              return (
                <button key={k} class={`key${does ? ' is-live' : ''}${held === k ? ' is-down' : ''}${k.length > 1 ? ` is-${k}` : ''}`} disabled={!does} title={does?.[1]} onClick={() => setLast([...mods, k].join('+'))}>
                  <b>{NAMES[k] ?? k.toUpperCase()}</b>
                  {does && <span>{does[1]}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- X-ray ----------

const BOX = { x: 70, y: 116, width: 60, height: 60 };
const NOTES: [RegExp, string, string][] = [
  [/^<svg/, 'The sheet', 'An ordinary SVG. viewBox is the size of the drawing in its own units: that is why it stays sharp at any size.'],
  [/^<metadata/, 'The note to the editor', 'Which moves you used, with which settings. The editor reads it to give you back something you can edit. Browsers ignore it. It knows your settings and the names of your layers, nothing about you.'],
  [/^<g data/, 'The wrapper', 'Every move gets a group of its own around the part. Your drawing inside is never rewritten. Two moves, two wrappers, one inside the other.'],
  [/^<animateTransform.*"scale"/, 'The squash', 'values are the poses, keyTimes say when each one happens, from 0 to 1, and keySplines how to go from one to the next. This is the squash when the ball lands.'],
  [/^<animateTransform.*values="-/, 'Back to its place', 'The last line undoes the first shift, so that everything between them happened around the origin.'],
  [/^<animateTransform/, 'The trip', 'Moves to the origin and carries the height of the bounce. dur is Duration, begin is Delay, repeatCount is Repeat.'],
  [/^<circle/, 'Your drawing', 'One circle, exactly as you drew it.'],
  [/^<\//, 'The end', 'Everything that was opened gets closed. No script anywhere, so nothing to load and nothing that can be blocked.'],
];

export function XRay() {
  const [at, setAt] = useState(2);
  const text = useMemo(() => fileOf({ id: 'ball', move: `<circle cx="100" cy="146" r="30" fill="${C.yellow}"/>` }, [spec('bounce')], BOX, '0 0 200 200'), []);
  const lines = useMemo(() => text.match(/<metadata[\s\S]*?<\/metadata>|<[^>]+>/g)!, [text]);
  const note = NOTES.find(([re]) => re.test(lines[at]!))!;
  return (
    <div class="demo xray">
      <div class="xray-code" role="group" aria-label="The exported file, line by line">
        {lines.map((l, i) => (
          <button key={i} aria-pressed={i === at} onClick={() => setAt(i)} onPointerEnter={(e) => e.pointerType === 'mouse' && setAt(i)}><code>{l.length > 150 ? `${l.slice(0, 150)}…` : l}</code></button>
        ))}
      </div>
      <div class="xray-note" aria-live="polite">
        <h3>{note[1]}</h3>
        <p>{note[2]}</p>
      </div>
    </div>
  );
}

// ---------- Kind motion ----------

export function KindMeter() {
  const [every, setEvery] = useState(1);
  const [times, setTimes] = useState('0');
  const rate = 1 / every;
  const n = Number(times);
  const total = n * every;
  const fast = rate > 3;
  const long = !n || total > 5;
  const bulb = ATHLETES.blink!;
  return (
    <div class="demo kind">
      <Scene subject={{ id: 'bulb', move: bulb.move, back: bulb.back, front: bulb.front }} on={!fast} specs={[spec('blink', { to: 0.1 }, { duration: every, ...(n ? { repeat: n } : {}) })]} restart={times} view="-10 -10 220 220" label="A light bulb" />
      <div>
        <p class="sentence is-small">
          The bulb blinks every <Num label="Duration" value={every} min={0.1} max={3} step={0.05} unit="s" onChange={setEvery} />,{' '}
          <Pick label="Repeat" value={times} options={[['0', 'forever'], ['1', 'once'], ['3', 'three times'], ['5', 'five times'], ['10', 'ten times']]} onChange={setTimes} />.
        </p>
        <ul class="verdicts" aria-live="polite">
          <li class={fast ? 'is-no' : 'is-yes'}><strong>{rate.toFixed(1)} flashes per second.</strong> {fast ? 'Too fast: above three, flashes can trigger seizures. We turned the bulb off.' : 'Under the limit of three.'}</li>
          <li class={long ? 'is-no' : 'is-yes'}><strong>{n ? `It moves for ${total.toFixed(1)} s.` : 'It never stops.'}</strong> {long ? 'Past five seconds, readers need a way to pause it. Set Repeat, or give the page a pause button.' : 'Short enough to need no pause button.'}</li>
        </ul>
      </div>
    </div>
  );
}
