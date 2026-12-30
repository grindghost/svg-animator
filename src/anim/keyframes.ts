/**
 * Keyframes as the catalog describes them, independent of SMIL: a list of
 * times (0..1) with values and the easing of the interval that starts there,
 * like CSS `animation-timing-function` on a keyframe.
 */

/** Cubic bezier control points, CSS order: x1 y1 x2 y2. */
export type Bezier = readonly [number, number, number, number];
export type Ease = Bezier | 'linear' | 'hold';

export const EASE = {
  linear: 'linear' as Ease,
  in: [0.42, 0, 1, 1] as Bezier,
  out: [0, 0, 0.58, 1] as Bezier,
  inOut: [0.42, 0, 0.58, 1] as Bezier,
};

/** Transform at one moment. Missing fields are neutral. */
export interface TransformValue {
  tx?: number;
  ty?: number;
  /** Degrees, clockwise on screen. */
  rotate?: number;
  sx?: number;
  sy?: number;
  skewX?: number;
  skewY?: number;
}

export interface Key<V> {
  t: number;
  value: V;
  /** Easing from this key to the next. Default linear. */
  ease?: Ease;
}

/** y of a CSS cubic-bezier easing at progress x. */
export function bezierAt(b: Bezier, x: number): number {
  const [x1, y1, x2, y2] = b;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  // Newton, then bisection if it doesn't converge.
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = sampleX(t) - x;
    if (Math.abs(err) < 1e-6) return ((ay * t + by) * t + cy) * t;
    const d = slopeX(t);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 30; i++) {
    const v = sampleX(t);
    if (Math.abs(v - x) < 1e-6) break;
    if (v < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return ((ay * t + by) * t + cy) * t;
}

export function easeAt(ease: Ease | undefined, x: number): number {
  if (!ease || ease === 'linear') return x;
  if (ease === 'hold') return x >= 1 ? 1 : 0;
  return bezierAt(ease, x);
}

/** SMIL keySplines must stay inside 0..1; CSS easings may overshoot. */
export const smilSafe = (ease: Ease | undefined) =>
  !ease || ease === 'linear' || ease === 'hold' || ease.every((v) => v >= 0 && v <= 1);

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/** Interpolate every numeric field of two values. */
export function mix<V extends object>(a: V, b: V, f: number, neutral: V): V {
  const out = {} as Record<string, number>;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const n = (neutral as Record<string, number>)[k] ?? 0;
    out[k] = lerp((a as Record<string, number>)[k] ?? n, (b as Record<string, number>)[k] ?? n, f);
  }
  return out as V;
}

/** Value at time t (0..1). */
export function sample<V extends object>(keys: readonly Key<V>[], t: number, neutral: V): V {
  if (t <= keys[0]!.t) return keys[0]!.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (t <= b.t) {
      const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      return mix(a.value, b.value, easeAt(a.ease, f), neutral);
    }
  }
  return keys[keys.length - 1]!.value;
}

/**
 * Replace intervals whose easing SMIL can't express (overshooting beziers)
 * by `steps` linear pieces that follow the curve.
 */
export function smilKeys<V extends object>(keys: readonly Key<V>[], neutral: V, steps = 10): Key<V>[] {
  const out: Key<V>[] = [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    const next = keys[i + 1];
    if (!next || smilSafe(k.ease)) {
      out.push(k);
      continue;
    }
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      out.push({ t: lerp(k.t, next.t, f), value: mix(k.value, next.value, easeAt(k.ease, f), neutral), ease: 'linear' });
    }
  }
  return out;
}

/** Evenly sampled keys of any function of time (for curves keyframes can't express). */
export function sampled<V>(fn: (t: number) => V, steps: number): Key<V>[] {
  return Array.from({ length: steps + 1 }, (_, i) => ({ t: i / steps, value: fn(i / steps) }));
}
