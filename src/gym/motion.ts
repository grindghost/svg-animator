/**
 * Motion for the pages themselves, taken from the product: letters, traces
 * and athletes all use the editor's own catalog and SMIL engine.
 */
import { signal } from '@preact/signals';
import { animationDef, withDefaults, type Params } from '@/anim/catalog';
import { sample, type Ease, type TransformValue } from '@/anim/keyframes';
import { animationMarkup } from '@/anim/smil';
import type { Rect } from '@/core/geometry';
import { specOf, type Athlete } from './art/roster';

/** What the page is allowed to do. `free`: things move when invited. `all`: whistle blown. `still`: frozen. */
export type Mode = 'free' | 'all' | 'still';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const mode = signal<Mode>(reduced.matches ? 'still' : 'free');
reduced.addEventListener('change', (e) => (mode.value = e.matches ? 'still' : 'free'));

const cssEase = (e: Ease | undefined) => (!e || e === 'linear' ? 'linear' : e === 'hold' ? 'steps(1, end)' : `cubic-bezier(${e.join(',')})`);

/** Make an HTML element do one repetition of a catalog move. Distances are in `unit` px. */
export function perform(el: HTMLElement, type: string, params: Params = {}, duration?: number, unit = 1): Animation | null {
  const def = animationDef(type);
  if (!def || mode.value === 'still') return null;
  const effect = def.build(withDefaults(def, params)).find((e) => e.kind === 'transform');
  if (effect?.kind !== 'transform') return null;
  el.style.transformOrigin = effect.pivot === 'bottom' ? '50% 100%' : '50% 50%';
  const frames = effect.keys.map((k) => {
    const v = k.value;
    return {
      offset: k.t,
      easing: cssEase(k.ease),
      transform: `translate(${(v.tx ?? 0) * unit}px, ${(v.ty ?? 0) * unit}px) rotate(${v.rotate ?? 0}deg) skewX(${v.skewX ?? 0}deg) skewY(${v.skewY ?? 0}deg) scale(${v.sx ?? 1}, ${v.sy ?? 1})`,
    };
  });
  return el.animate(frames, { duration: (duration ?? def.duration) * 1000 });
}

// ---------- Athletes ----------

let seq = 0;

/** SVG content of an athlete, animated by the same code that writes exported files. */
export function athleteMarkup(a: Athlete, box: Rect): { back: string; body: string } {
  const id = `gym-fx-${++seq}`;
  let n = 0;
  const m = animationMarkup([specOf(a)], { box, uid: () => `${id}-${++n}`, bleed: 8 });
  // SMIL meant for the element itself goes inside its (single) shape.
  const move = m.inside ? a.move.replace(/\/>$/, `>${m.inside}</path>`) : `<g>${a.move}</g>`;
  return {
    back: a.back ?? '',
    body: `${m.defs.length ? `<defs>${m.defs.join('')}</defs>` : ''}${m.before}${move}${m.after}${a.front ?? ''}`,
  };
}

const NEUTRAL: TransformValue = { tx: 0, ty: 0, rotate: 0, sx: 1, sy: 1, skewX: 0, skewY: 0 };

/** The trace: SVG transforms of the moving part at evenly spaced moments of its cycle. */
export function traceOf(a: Athlete, box: Rect): string[] {
  const count = a.ghosts ?? 0;
  const spec = specOf(a);
  const effect = animationDef(a.type)!.build(spec.params)[0];
  if (!count || !effect) return [];
  if (effect.kind === 'orbit') {
    return Array.from({ length: count }, (_, i) => {
      const t = (i / count) * Math.PI * 2;
      return `translate(${effect.radius * Math.cos(t)} ${effect.radius * Math.sin(t)})`;
    });
  }
  if (effect.kind !== 'transform') return [];
  const px = box.x + (a.anchor?.x ?? 0.5) * box.width;
  const py = box.y + (a.anchor?.y ?? (effect.pivot === 'bottom' ? 1 : 0.5)) * box.height;
  return Array.from({ length: count }, (_, i) => {
    const v = { ...NEUTRAL, ...sample(effect.keys, (i + 0.5) / count, NEUTRAL) };
    return `translate(${px + v.tx!} ${py + v.ty!}) rotate(${v.rotate}) skewX(${v.skewX}) skewY(${v.skewY}) scale(${v.sx} ${v.sy}) translate(${-px} ${-py})`;
  });
}

// ---------- Whistle ----------

let audio: AudioContext | null = null;

/** A short pea whistle, synthesized. Only ever plays from a click on the whistle. */
export function blowWhistle(): void {
  try {
    audio ??= new AudioContext();
    const t = audio.currentTime;
    const out = audio.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(0.045, t + 0.02);
    out.gain.setValueAtTime(0.045, t + 0.3);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    out.connect(audio.destination);
    // The pea: a fast flutter on the volume.
    const flutter = audio.createGain();
    flutter.gain.value = 0.6;
    const lfo = audio.createOscillator();
    const depth = audio.createGain();
    lfo.frequency.value = 38;
    depth.gain.value = 0.4;
    lfo.connect(depth).connect(flutter.gain);
    flutter.connect(out);
    for (const f of [2210, 2330]) {
      const o = audio.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f * 0.94, t);
      o.frequency.linearRampToValueAtTime(f, t + 0.05);
      o.connect(flutter);
      o.start(t);
      o.stop(t + 0.45);
    }
    lfo.start(t);
    lfo.stop(t + 0.45);
  } catch {
    // No audio available: the whistle still works, silently.
  }
}

/** A tap, as opposed to a mouse click: hover doesn't exist there, so taps switch things on and off. */
export const isTouch = (e: Event): boolean => (e as PointerEvent).pointerType === 'touch';
