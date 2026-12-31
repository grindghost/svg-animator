/**
 * The playbook's moving parts. Nothing here imitates the editor: scenes go
 * through the same catalog and SMIL engine, so what the reader sees, reads as
 * code and downloads is what the editor would export.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { animationDef, withDefaults, type Params } from '@/anim/catalog';
import { animationMarkup } from '@/anim/smil';
import type { Rect } from '@/core/geometry';
import type { AnimationSpec } from '@/core/model';
import { APP_ID, FORMAT_VERSION, METADATA_ID } from '@/io/format';
import { C } from '../art/roster';
import { mode } from '../motion';

export interface Subject {
  /** Used as the id of the moving part in the file. */
  id: string;
  move: string;
  back?: string;
  front?: string;
}

export const spec = (type: string, params: Params = {}, more: Partial<AnimationSpec> = {}): AnimationSpec => {
  const def = animationDef(type)!;
  return { id: `doc-${type}`, type, duration: def.duration, params: withDefaults(def, params), ...more };
};

let seq = 0;

/** The moving part with its animations around it, as written in exported files. */
function moving(subject: Subject, specs: readonly AnimationSpec[], box: Rect | null, prefix: string): string {
  let n = 0;
  const m = animationMarkup(specs, { box, uid: () => `${prefix}-${++n}`, bleed: 8 });
  const single = /^<(path|circle|rect)[^>]*\/>$/.test(subject.move);
  const shape = single
    ? subject.move.replace(/^<(\w+)([^>]*)\/>$/, (_, tag: string, attrs: string) => `<${tag} id="${subject.id}"${attrs}${m.inside ? `>${m.inside}</${tag}>` : '/>'}`)
    : `<g id="${subject.id}">${m.inside}${subject.move}</g>`;
  return `${m.defs.length ? `<defs data-sa-generated="">${m.defs.join('')}</defs>` : ''}${m.before}${shape}${m.after}`;
}

/** A complete file: plays anywhere, and reopens in the editor with its animations editable. */
export function fileOf(subject: Subject, specs: readonly AnimationSpec[], box: Rect | null, view: string, floor?: string): string {
  const [x, y, w, h] = view.split(' ').map(Number) as [number, number, number, number];
  const meta = JSON.stringify({ app: APP_ID, version: FORMAT_VERSION, animations: { [subject.id]: specs }, destinations: [] });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${w}" height="${h}">`,
    `<metadata id="${METADATA_ID}">${meta.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</metadata>`,
    floor ? `<rect id="floor" x="${x}" y="${y}" width="${w}" height="${h}" fill="${floor}"/>` : '',
    subject.back ? `<g id="behind">${subject.back}</g>` : '',
    moving(subject, specs, box, 'fx'),
    subject.front ? `<g id="in-front">${subject.front}</g>` : '',
    '</svg>',
  ].filter(Boolean).join('');
}

export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface SceneProps {
  subject: Subject;
  specs: readonly AnimationSpec[];
  view?: string;
  label: string;
  /** False: at rest on the first frame. */
  on?: boolean;
  /** Changing it starts the animation over. */
  restart?: unknown;
  /** Drawn over the scene, in its units. */
  children?: ComponentChildren;
  onBox?: (box: Rect) => void;
  onTime?: (seconds: number) => void;
  class?: string;
}

export function Scene({ subject, specs, view = '0 0 200 200', label, on = true, restart, children, onBox, onTime, class: cls = '' }: SceneProps) {
  const svg = useRef<SVGSVGElement>(null);
  const probe = useRef<SVGGElement>(null);
  const [box, setBox] = useState<Rect | null>(null);
  const [seen, setSeen] = useState(false);
  const [prefix] = useState(() => `doc-fx${++seq}`);

  useLayoutEffect(() => {
    if (!probe.current) return;
    const b = probe.current.getBBox();
    const next = { x: b.x, y: b.y, width: b.width, height: b.height };
    setBox(next);
    onBox?.(next);
  }, [subject.move]);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting), { rootMargin: '40px' });
    io.observe(svg.current!);
    return () => io.disconnect();
  }, []);

  const run = on && seen && mode.value !== 'still';
  useEffect(() => {
    const el = svg.current!;
    if (run) el.unpauseAnimations();
    else el.pauseAnimations();
    if (!on) el.setCurrentTime(0);
  }, [run, on, box]);

  useEffect(() => svg.current!.setCurrentTime(0), [restart, box]);

  useEffect(() => {
    if (!run || !onTime) return;
    let raf = 0;
    const tick = () => {
      if (svg.current) onTime(svg.current.getCurrentTime());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, onTime]);

  const html = box ? `${subject.back ?? ''}${moving(subject, on ? specs : [], box, prefix)}${subject.front ?? ''}`.replaceAll(` id="${subject.id}"`, '') : '';
  return (
    <svg ref={svg} class={`scene ${cls}`} viewBox={view} role="img" aria-label={label}>
      <g ref={probe} style={{ visibility: 'hidden' }} pointer-events="none" dangerouslySetInnerHTML={{ __html: subject.move }} />
      <g dangerouslySetInnerHTML={{ __html: html }} />
      {children}
    </svg>
  );
}

// ---------- Words that are controls ----------

const tidy = (v: number) => String(Math.round(v * 1000) / 1000);

interface NumProps {
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  label: string;
  onChange: (v: number) => void;
}

/** A number in a sentence: drag it sideways, or use the arrow keys. */
export function Num({ value, min, max, step, unit = '', label, onChange }: NumProps) {
  const from = useRef<{ x: number; v: number } | null>(null);
  const [held, setHeld] = useState(false);
  const put = (v: number) => {
    const next = Math.min(max, Math.max(min, Math.round(v / step) * step));
    if (Math.abs(next - value) > 1e-9) onChange(Number(tidy(next)));
  };
  return (
    <span
      class={`say say-num${held ? ' is-held' : ''}`}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${tidy(value)}${unit && ` ${unit}`}`}
      onPointerDown={(e) => {
        if (e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = { x: e.clientX, v: value };
        setHeld(true);
      }}
      onPointerMove={(e) => {
        const f = from.current;
        if (f) put(f.v + ((e.clientX - f.x) / 260) * (max - min));
      }}
      onLostPointerCapture={() => {
        from.current = null;
        setHeld(false);
      }}
      onKeyDown={(e) => {
        const k = e.shiftKey ? 10 : 1;
        const by = { ArrowRight: step * k, ArrowUp: step * k, ArrowLeft: -step * k, ArrowDown: -step * k }[e.key];
        if (by !== undefined) put(value + by);
        else if (e.key === 'Home') put(min);
        else if (e.key === 'End') put(max);
        else return;
        e.preventDefault();
      }}
    >
      {tidy(value)}{unit && (unit === '×' || unit === '°' ? unit : <small> {unit}</small>)}
    </span>
  );
}

/** A choice in a sentence: a native select wearing the sentence's type. */
export function Pick({ value, options, label, onChange }: { value: string; options: readonly (readonly [string, string])[]; label: string; onChange: (v: string) => void }) {
  return (
    <span class="say say-pick">
      <span aria-hidden="true">{options.find(([v]) => v === value)?.[1]}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </span>
  );
}

// ---------- Code ----------

export function Code({ children, label = 'Code' }: { children: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div class="code">
      <pre tabIndex={0} aria-label={label}><code>{children}</code></pre>
      <button
        onClick={() => {
          void navigator.clipboard.writeText(children).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          }, () => undefined);
        }}
      >
        <span aria-live="polite">{done ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}

export const TEAM = { Emphasis: 'red', Motion: 'blue', Effects: 'green' } as const;
export const TEAM_HEX = { Emphasis: C.red, Motion: C.blue, Effects: C.green } as const;
