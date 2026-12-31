/**
 * The animation catalog: every animation v1 offered, with consistent
 * parameters. Each one describes *effects* (keyframes, a filter, a motion
 * path); `smil.ts` turns effects into SMIL.
 */
import type { AnimationSpec, ParamValue } from '@/core/model';
import { EASE, sample, sampled, type Bezier, type Ease, type Key, type TransformValue } from './keyframes';

export type Params = Record<string, ParamValue>;

export type ParamDef =
  | { key: string; label: string; kind: 'number'; min: number; max: number; step: number; default: number; unit?: string }
  | { key: string; label: string; kind: 'choice'; options: readonly { value: string; label: string }[]; default: string }
  | { key: string; label: string; kind: 'toggle'; default: boolean }
  | { key: string; label: string; kind: 'path'; default: string };

export type Pivot = 'center' | 'bottom';

export type Effect =
  | { kind: 'transform'; keys: Key<TransformValue>[]; pivot?: Pivot }
  | { kind: 'opacity'; keys: Key<{ o: number }>[] }
  | { kind: 'blur'; keys: Key<{ v: number }>[] }
  | { kind: 'boil'; intensity: number; frequency: number; frames: number }
  | { kind: 'dash'; dash: number; gap: number; reverse: boolean }
  | { kind: 'orbit'; radius: number; clockwise: boolean; orient: boolean }
  | { kind: 'path'; d: string; reverse: boolean; orient: boolean };

export type Group = 'Emphasis' | 'Motion' | 'Effects';

export interface AnimationDef {
  type: string;
  label: string;
  group: Group;
  /** Default seconds per cycle. */
  duration: number;
  params: readonly ParamDef[];
  build(p: Params): Effect[];
  /** v1 stored some params differently (numbers for directions…). */
  fromV1?(v1: Params, duration: number): { params: Params; duration?: number };
}

// ---------- helpers ----------

const num = (p: Params, key: string, fallback = 0) => {
  const v = Number(p[key]);
  return Number.isFinite(v) ? v : fallback;
};
const str = (p: Params, key: string, fallback: string) => (typeof p[key] === 'string' ? (p[key] as string) : fallback);
const bool = (p: Params, key: string, fallback: boolean) => (typeof p[key] === 'boolean' ? (p[key] as boolean) : fallback);

const n = (key: string, label: string, min: number, max: number, step: number, def: number, unit?: string): ParamDef => ({
  key, label, kind: 'number', min, max, step, default: def, unit,
});
const choice = (key: string, label: string, options: [string, string][], def: string): ParamDef => ({
  key, label, kind: 'choice', options: options.map(([value, l]) => ({ value, label: l })), default: def,
});
const toggle = (key: string, label: string, def: boolean): ParamDef => ({ key, label, kind: 'toggle', default: def });

const ROTATION: [string, string][] = [['cw', '↻ Clockwise'], ['ccw', '↺ Counter']];
const DIRECTIONS: [string, string][] = [['left', 'Left'], ['right', 'Right'], ['up', 'Up'], ['down', 'Down']];

/** Unit vector for a direction choice. */
function axis(direction: string): [number, number] {
  switch (direction) {
    case 'left': return [-1, 0];
    case 'right': return [1, 0];
    case 'up': return [0, -1];
    default: return [0, 1];
  }
}

const T = (t: number, value: TransformValue, ease?: Ease): Key<TransformValue> => ({ t, value, ease });
const transform = (keys: Key<TransformValue>[], pivot?: Pivot): Effect => ({ kind: 'transform', keys, pivot });
const move = (dx: number, dy: number, f: number): TransformValue => ({ tx: dx * f, ty: dy * f });

// ---------- recorded motion tables from v1 ----------

/** Tremble: (x, y) per 1/30 of the cycle, for intensity 1. */
const TREMBLE: [number, number][] = [
  [0, 0], [-0.18923, 1.45485], [-0.84296, -1.32524], [0.67971, 1.00422], [-0.5056, 0.83616], [1.31368, -0.51401],
  [-1.21184, 1.49193], [1.09065, -0.21259], [-1.49916, 0.56159], [1.48086, 1.21228], [-1.43889, -1.152],
  [1.35914, 1.34835], [-1.42834, 0.3091], [1.47472, -1.49889], [-0.92402, 1.4416], [1.0657, -0.75306],
  [-1.19035, -1.07484], [0.28828, 0.79337], [-0.47167, -1.42789], [0.64753, -0.09795], [0.41006, -0.26292],
  [-0.22477, -1.3683], [0.03588, 0.92931], [-1.01937, -1.18398], [0.8724, -0.60494], [-0.71151, 1.4786],
  [1.40734, -1.49607], [-1.33062, 0.46957], [1.23264, 1.26738], [-1.48975, -1.03867], [0, 0],
];

/** Swim: (x, y, degrees) per 1/12 of the cycle, for intensity 1. */
const SWIM: [number, number, number][] = [
  [0, 0, 0], [-5.96462, 4.90845, -13.66821], [5.25471, -2.05606, 0.47337], [2.30929, 5.79372, 13.8564],
  [-5.75556, -4.60802, 10.94246], [3.73522, 5.97742, -14.03079], [4.2628, -3.01222, -10.61323],
  [-4.65975, -2.51269, 5.2869], [1.64024, -1.05167, 10.27343], [5.55954, -4.22763, -5.72726],
  [-2.84602, 5.91439, -14.99193], [-0.70744, -5.43063, 6.16192], [0, 0, 0],
];

/** Pulse: v1 scale values for amount 0.15, with their easings. */
const PULSE: [number, number, Bezier | undefined][] = [
  [0, 0.85, [0.3333, 0.3333, 0.3124, 0.6668]],
  [0.005, 1.141, [0.0233, -0.3865, 0.6667, 0.6667]],
  [0.015, 1.124, [0.2893, 0.354, 0.6158, 0.6958]],
  [0.11, 0.992, [0.2861, 0.4196, 0.6215, 0.7476]],
  [0.25, 0.887, [0.0793, 0.2627, 0.9972, 1.5511]],
  [0.495, 0.85, [0.6664, 0.3332, 0.6667, 0.6667]],
  [0.5, 1.15, [0, 0.3522, 1, 0.6686]],
  [0.51, 1.132, [0.2668, 0.4036, 0.554, 0.7657]],
  [0.735, 0.894, [0.2997, 1.0028, 0.6671, 1]],
  [1, 0.85, undefined],
];

/** Swing: (x, degrees) for a 20° swing. */
const SWING: [number, number, number, Bezier | undefined][] = [
  [0, -10, -20, [0.7806, 0.0715, 0.8998, 0.731]],
  [0.175, -6.18, -12.36, [0.484, 0.3308, 0.6853, 0.6667]],
  [0.276, 2.48, 4.96, [0.0676, 0.1836, 0.0518, 0.9433]],
  [0.501, 10, 20, [0.7773, 0.0708, 0.9008, 0.735]],
  [0.676, 6.16, 12.32, [0.4888, 0.331, 0.6153, 0.6674]],
  [0.8, -4.57, -9.14, [0.0801, 0.2206, 0.1357, 0.9363]],
  [1, -10, -20, undefined],
];

/** Flip: rotation angle over the cycle, as v1's 3D flip did it. */
const FLIP: Key<{ a: number }>[] = [
  { t: 0, value: { a: 0 }, ease: [0.1909, 0.4373, 0.4509, 0.7454] },
  { t: 0.3, value: { a: 153.72 }, ease: [0.128, 0.2315, 0.9704, 0.8632] },
  { t: 0.5, value: { a: 180 }, ease: [0.5788, 0.3001, 0.5613, 0.6784] },
  { t: 0.55, value: { a: 238.68 }, ease: [0.1545, 0.4929, 0.6089, 0.9373] },
  { t: 1, value: { a: 360 } },
];

// ---------- the catalog ----------

export const ANIMATIONS: readonly AnimationDef[] = [
  {
    type: 'beating',
    label: 'Heartbeat',
    group: 'Emphasis',
    duration: 1.5,
    params: [n('amplitude', 'Peak size', 1, 3, 0.05, 1.2, '×')],
    build: (p) => {
      const a = num(p, 'amplitude', 1.2);
      const s = (v: number): TransformValue => ({ sx: v, sy: v });
      return [transform([
        T(0, s(1), [0.1028, 0.2484, 0.1372, 0.849]),
        T(0.34, s(a), [0.7116, 0.2095, 0.8159, 0.6876]),
        T(0.68, s(1 + (a - 1) * 0.2), [0.1475, 0.2888, 0.294, 0.883]),
        T(0.84, s(1 + (a - 1) * 0.1), [0.8176, 0.2193, 0.867, 0.6889]),
        T(1, s(1)),
      ])];
    },
  },
  {
    type: 'pulse',
    label: 'Pulse',
    group: 'Emphasis',
    duration: 1,
    params: [n('amount', 'Amount', 0.02, 0.5, 0.01, 0.15)],
    build: (p) => {
      const k = num(p, 'amount', 0.15) / 0.15;
      return [transform(PULSE.map(([t, v, ease]) => T(t, { sx: 1 + (v - 1) * k, sy: 1 + (v - 1) * k }, ease)))];
    },
  },
  {
    type: 'breath',
    label: 'Breathe',
    group: 'Emphasis',
    duration: 2,
    params: [n('amount', 'Amount', 0.01, 0.5, 0.01, 0.06)],
    build: (p) => {
      const a = num(p, 'amount', 0.06);
      const sine: Bezier = [0.37, 0, 0.63, 1];
      return [transform([T(0, { sx: 1 - a, sy: 1 - a }, sine), T(0.5, { sx: 1 + a, sy: 1 + a }, sine), T(1, { sx: 1 - a, sy: 1 - a })])];
    },
  },
  {
    type: 'squeeze',
    label: 'Jelly',
    group: 'Emphasis',
    duration: 1,
    params: [n('amount', 'Amount', 0.05, 0.8, 0.05, 0.5)],
    build: (p) => {
      const a = num(p, 'amount', 0.5);
      const at = (u: number): TransformValue => ({ sx: 1 - a * (1 - u), sy: 1 - a * u });
      return [transform([
        T(0, at(0), [0.1685, 0.4459, 0.3641, 0.7833]),
        T(0.3, at(0.898), [0.0995, 0.199, 0.9948, 0.959]),
        T(0.5, at(1), [0.6064, 0.3078, 0.5406, 0.6764]),
        T(0.55, at(0.604), [0.1401, 0.5826, 0.6091, 0.9651]),
        T(1, at(0)),
      ])];
    },
  },
  {
    type: 'tremble',
    label: 'Tremble',
    group: 'Emphasis',
    duration: 0.5,
    params: [n('intensity', 'Intensity', 0.1, 20, 0.1, 1.5, 'px')],
    build: (p) => {
      const k = num(p, 'intensity', 1.5);
      return [transform(TREMBLE.map(([x, y], i) => T(i / 30, { tx: x * k, ty: y * k })))];
    },
  },
  {
    type: 'swim',
    label: 'Swim',
    group: 'Emphasis',
    duration: 2,
    params: [n('intensity', 'Intensity', 0.1, 4, 0.1, 1, '×')],
    build: (p) => {
      const k = num(p, 'intensity', 1);
      return [transform(SWIM.map(([x, y, r], i) => T(i / 12, { tx: x * k, ty: y * k, rotate: r * k })))];
    },
  },
  {
    type: 'skew',
    label: 'Skew',
    group: 'Emphasis',
    duration: 1,
    params: [n('skewAmount', 'Angle', 1, 45, 1, 20, '°'), choice('axis', 'Axis', [['y', 'Vertical'], ['x', 'Horizontal']], 'y')],
    build: (p) => {
      const a = num(p, 'skewAmount', 20);
      const key = str(p, 'axis', 'y') === 'x' ? 'skewX' : 'skewY';
      const inE: Bezier = [0.4, 0, 1, 0.6];
      const outE: Bezier = [0, 0.4, 0.6, 1];
      const v = (k: number, s: number): TransformValue => ({ [key]: k, sx: s, sy: s });
      return [transform([T(0, v(a, 1), inE), T(0.25, v(0, 0.9), outE), T(0.5, v(-a, 1), inE), T(0.75, v(0, 0.9), outE), T(1, v(a, 1))])];
    },
  },
  {
    type: 'flip-horizontal',
    label: 'Flip',
    group: 'Emphasis',
    duration: 1,
    params: [choice('axis', 'Axis', [['horizontal', 'Horizontal'], ['vertical', 'Vertical']], 'horizontal')],
    build: (p) => {
      // A 3D turn seen from the front: the width follows the cosine of the angle.
      const vertical = str(p, 'axis', 'horizontal') === 'vertical';
      return [transform(sampled((t) => {
        const c = Math.cos((sample(FLIP, t, { a: 0 }).a * Math.PI) / 180);
        return vertical ? { sy: c } : { sx: c };
      }, 48))];
    },
  },
  {
    type: 'spin',
    label: 'Spin',
    group: 'Emphasis',
    duration: 1,
    params: [choice('direction', 'Direction', ROTATION, 'cw'), choice('easing', 'Speed', [['smooth', 'Smooth'], ['linear', 'Constant']], 'smooth')],
    build: (p) => {
      const end = str(p, 'direction', 'cw') === 'ccw' ? -360 : 360;
      const ease: Ease = str(p, 'easing', 'smooth') === 'linear' ? 'linear' : [0.5856, 0.0703, 0.4143, 0.9297];
      return [transform([T(0, { rotate: 0 }, ease), T(1, { rotate: end })])];
    },
    fromV1: (v1) => ({ params: { direction: Number(v1.direction) < 0 ? 'ccw' : 'cw', easing: 'smooth' } }),
  },
  {
    type: 'clock',
    label: 'Tick',
    group: 'Emphasis',
    duration: 6,
    params: [choice('direction', 'Direction', ROTATION, 'cw'), n('steps', 'Ticks per turn', 2, 60, 1, 12)],
    build: (p) => {
      const sign = str(p, 'direction', 'cw') === 'ccw' ? -1 : 1;
      const steps = Math.max(2, Math.round(num(p, 'steps', 12)));
      const tick: Bezier = [0, 0.7, 0.3, 1];
      return [transform(Array.from({ length: steps + 1 }, (_, i) => T(i / steps, { rotate: (sign * 360 * i) / steps }, tick)))];
    },
    fromV1: (v1) => ({ params: { direction: Number(v1.direction) < 0 ? 'ccw' : 'cw', steps: 12 } }),
  },
  {
    type: 'metronome',
    label: 'Swing',
    group: 'Emphasis',
    duration: 1,
    params: [n('angle', 'Angle', 2, 60, 1, 20, '°')],
    build: (p) => {
      const k = num(p, 'angle', 20) / 20;
      return [transform(SWING.map(([t, x, r, ease]) => T(t, { tx: x * k, rotate: r * k }, ease)))];
    },
  },
  {
    type: 'bounce',
    label: 'Bounce',
    group: 'Motion',
    duration: 1,
    params: [n('height', 'Height', 2, 400, 1, 40, 'px'), n('squash', 'Squash', 0, 0.8, 0.05, 0.4)],
    build: (p) => {
      const h = num(p, 'height', 40);
      const sq = num(p, 'squash', 0.4);
      return [transform([
        T(0, { ty: 0, sy: 1 }, [0.1361, 0.2514, 0.2175, 0.8786]),
        T(0.37, { ty: -h, sy: 1 }, [0.7674, 0.1844, 0.8382, 0.7157]),
        T(0.72, { ty: 0, sy: 1 }, [0.1118, 0.2149, 0.2172, 0.941]),
        T(0.87, { ty: 0, sy: 1 - sq }, [0.7494, 0.2259, 0.8209, 0.6963]),
        T(1, { ty: 0, sy: 1 }),
      ], 'bottom')];
    },
  },
  {
    type: 'bounce-alt',
    label: 'Hop',
    group: 'Motion',
    duration: 0.5,
    params: [n('height', 'Height', 2, 400, 1, 14, 'px')],
    build: (p) => {
      const h = num(p, 'height', 14);
      return [transform([T(0, { ty: 0 }, [0.1348, 0.3256, 0.2495, 0.8687]), T(0.51, { ty: -h }, [0.7426, 0.1782, 0.8523, 0.6514]), T(1, { ty: 0 })])];
    },
  },
  {
    type: 'yoyo',
    label: 'Yo-yo',
    group: 'Motion',
    duration: 2,
    params: [n('distance', 'Distance', 1, 1000, 1, 50, 'px'), choice('direction', 'Direction', DIRECTIONS, 'left')],
    build: (p) => {
      const d = num(p, 'distance', 50);
      const [x, y] = axis(str(p, 'direction', 'left'));
      return [transform([
        T(0, move(x, y, 0), EASE.out),
        T(0.3, move(x, y, d)),
        T(0.4, move(x, y, d * 1.1)),
        T(0.5, move(x, y, d), EASE.inOut),
        T(0.8, move(x, y, 0)),
        T(0.9, move(x, y, d * 0.1)),
        T(1, move(x, y, 0)),
      ])];
    },
    fromV1: (v1) => ({ params: { distance: num(v1, 'distance', 50), direction: ['left', 'right', 'up', 'down'][num(v1, 'direction', 0)] ?? 'left' } }),
  },
  {
    type: 'bungee',
    label: 'Bungee',
    group: 'Motion',
    duration: 3.5,
    params: [n('distance', 'Distance', 1, 1000, 1, 80, 'px'), choice('direction', 'Direction', DIRECTIONS, 'left')],
    build: (p) => {
      const d = num(p, 'distance', 80);
      const [x, y] = axis(str(p, 'direction', 'left'));
      return [transform([
        T(0, move(x, y, 0), EASE.out),
        T(0.2, move(x, y, d)),
        T(0.3, move(x, y, d * 1.15)),
        T(0.4, move(x, y, d * 0.85), EASE.inOut),
        T(0.5, move(x, y, 0), EASE.out),
        T(0.7, move(x, y, -d)),
        T(0.8, move(x, y, -d * 1.15)),
        T(0.9, move(x, y, -d * 0.85), EASE.inOut),
        T(1, move(x, y, 0)),
      ])];
    },
    fromV1: (v1) => ({ params: { distance: num(v1, 'distance', 80), direction: ['up', 'right', 'down', 'left'][num(v1, 'direction', 4) - 1] ?? 'left' } }),
  },
  {
    type: 'scroll-vertical',
    label: 'Scroll',
    group: 'Motion',
    duration: 2,
    params: [n('distance', 'Distance', 1, 2000, 1, 100, 'px'), choice('direction', 'Direction', DIRECTIONS, 'down')],
    build: (p) => {
      const d = num(p, 'distance', 100);
      const [x, y] = axis(str(p, 'direction', 'down'));
      return [transform([T(0, move(x, y, 0)), T(1, move(x, y, d))])];
    },
    fromV1: (v1) => ({ params: { distance: num(v1, 'distance', 100), direction: 'down' } }),
  },
  {
    type: 'orbit',
    label: 'Orbit',
    group: 'Motion',
    duration: 5,
    params: [n('diameter', 'Diameter', 2, 2000, 1, 100, 'px'), choice('direction', 'Direction', ROTATION, 'cw'), toggle('orient', 'Turn with the path', false)],
    build: (p) => [{ kind: 'orbit', radius: num(p, 'diameter', 100) / 2, clockwise: str(p, 'direction', 'cw') !== 'ccw', orient: bool(p, 'orient', false) }],
    fromV1: (v1) => ({ params: { diameter: num(v1, 'diameter', 200), direction: Number(v1.direction) < 0 ? 'ccw' : 'cw', orient: Number(v1.orient) === 1 } }),
  },
  {
    type: 'offset-path',
    label: 'Follow path',
    group: 'Motion',
    duration: 4,
    params: [
      { key: 'path', label: 'Path', kind: 'path', default: '' },
      choice('direction', 'Direction', [['forward', 'Forward'], ['reverse', 'Reverse']], 'forward'),
      toggle('orient', 'Turn with the path', true),
    ],
    build: (p) => {
      const d = str(p, 'path', '').trim();
      return d ? [{ kind: 'path', d, reverse: str(p, 'direction', 'forward') === 'reverse', orient: bool(p, 'orient', true) }] : [];
    },
    fromV1: (v1, duration) => ({
      params: { path: str(v1, 'path', ''), direction: Number(v1.direction) === 1 ? 'reverse' : 'forward', orient: true },
      duration,
    }),
  },
  {
    type: 'fade',
    label: 'Fade',
    group: 'Effects',
    duration: 1,
    params: [n('to', 'Lowest opacity', 0, 1, 0.05, 0), toggle('back', 'Fade back in', false)],
    build: (p) => {
      const to = num(p, 'to', 0);
      const ease: Bezier = [0.2057, 0.573, 0.3723, 0.9184];
      if (bool(p, 'back', false)) {
        return [{ kind: 'opacity', keys: [{ t: 0, value: { o: 1 }, ease: EASE.inOut }, { t: 0.5, value: { o: to }, ease: EASE.inOut }, { t: 1, value: { o: 1 } }] }];
      }
      return [{ kind: 'opacity', keys: [{ t: 0, value: { o: 1 }, ease }, { t: 1, value: { o: to } }] }];
    },
  },
  {
    type: 'blink',
    label: 'Blink',
    group: 'Effects',
    duration: 1,
    params: [n('to', 'Lowest opacity', 0, 1, 0.05, 0)],
    build: (p) => {
      const to = num(p, 'to', 0);
      return [{ kind: 'opacity', keys: [{ t: 0, value: { o: 1 }, ease: 'hold' }, { t: 0.5, value: { o: to }, ease: 'hold' }, { t: 1, value: { o: 1 } }] }];
    },
  },
  {
    type: 'blur',
    label: 'Blur',
    group: 'Effects',
    duration: 1,
    params: [n('blurAmount', 'Amount', 0, 40, 0.5, 10, 'px')],
    build: (p) => {
      const v = num(p, 'blurAmount', 10);
      return [{ kind: 'blur', keys: [{ t: 0, value: { v: 0 }, ease: EASE.inOut }, { t: 0.5, value: { v }, ease: EASE.inOut }, { t: 1, value: { v: 0 } }] }];
    },
  },
  {
    type: 'boiled',
    label: 'Boiling line',
    group: 'Effects',
    duration: 5,
    params: [n('intensity', 'Intensity', 0.5, 20, 0.5, 4), n('frequency', 'Grain', 0.005, 0.2, 0.005, 0.02), n('to', 'Variations', 2, 100, 1, 60)],
    build: (p) => [{ kind: 'boil', intensity: num(p, 'intensity', 4), frequency: num(p, 'frequency', 0.02), frames: Math.max(2, Math.round(num(p, 'to', 60))) }],
    fromV1: (v1, duration) => ({
      params: { intensity: num(v1, 'intensity', 4), frequency: num(v1, 'frequency', 0.02), to: num(v1, 'to', 60) },
      // v1 timed the effect with its own `speed` param.
      duration: num(v1, 'speed', duration) || duration,
    }),
  },
  {
    type: 'stroke-dash',
    label: 'Marching ants',
    group: 'Effects',
    duration: 2,
    params: [n('dashLength', 'Dash', 0.5, 100, 0.5, 10), n('gapLength', 'Gap', 0.5, 100, 0.5, 5), choice('direction', 'Direction', [['forward', 'Forward'], ['reverse', 'Reverse']], 'forward')],
    build: (p) => [{ kind: 'dash', dash: num(p, 'dashLength', 10), gap: num(p, 'gapLength', 5), reverse: str(p, 'direction', 'forward') === 'reverse' }],
  },
];

const BY_TYPE = new Map(ANIMATIONS.map((a) => [a.type, a]));

export const animationDef = (type: string) => BY_TYPE.get(type);

export const GROUPS: readonly Group[] = ['Emphasis', 'Motion', 'Effects'];

/** Params with every default filled in and unknown keys dropped. */
export function withDefaults(def: AnimationDef, params: Params): Params {
  const out: Params = {};
  for (const pd of def.params) {
    const v = params[pd.key];
    if (pd.kind === 'number') out[pd.key] = typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Number(v) : pd.default;
    else if (pd.kind === 'toggle') out[pd.key] = typeof v === 'boolean' ? v : pd.default;
    else if (pd.kind === 'choice') out[pd.key] = typeof v === 'string' && pd.options.some((o) => o.value === v) ? v : pd.default;
    else out[pd.key] = typeof v === 'string' ? v : pd.default;
  }
  return out;
}

let seq = 0;
export const newAnimationId = () => `a${Date.now().toString(36)}${(++seq).toString(36)}`;

/** A new animation of `type` with default settings. */
export function createAnimation(type: string): AnimationSpec {
  const def = animationDef(type);
  if (!def) throw new Error(`Unknown animation ${type}`);
  return { id: newAnimationId(), type, duration: def.duration, params: withDefaults(def, {}) };
}

/** Bring a spec read from a file to the current conventions. Unknown types are kept as-is. */
/** Where the animation pivots by default, as a fraction of the box. */
export function defaultAnchor(spec: AnimationSpec): { x: number; y: number } {
  const def = animationDef(spec.type);
  const effects = def ? def.build(withDefaults(def, spec.params)) : [];
  const bottom = effects.some((e) => e.kind === 'transform' && e.pivot === 'bottom');
  return { x: 0.5, y: bottom ? 1 : 0.5 };
}

/** Whether moving the origin changes anything: turns, scales, skews, orbits that turn, paths. */
export function usesAnchor(spec: AnimationSpec): boolean {
  const def = animationDef(spec.type);
  if (!def) return false;
  return def.build(withDefaults(def, spec.params)).some((e) => {
    if (e.kind === 'path') return true;
    if (e.kind === 'orbit') return e.orient;
    if (e.kind !== 'transform') return false;
    return e.keys.some((k) => {
      const v = k.value;
      return Math.abs(v.rotate ?? 0) > 1e-9 || Math.abs(v.skewX ?? 0) > 1e-9 || Math.abs(v.skewY ?? 0) > 1e-9 || Math.abs((v.sx ?? 1) - 1) > 1e-9 || Math.abs((v.sy ?? 1) - 1) > 1e-9;
    });
  });
}

export function normalizeAnimation(raw: AnimationSpec): AnimationSpec {
  // Files are untrusted: coerce every field.
  const finite = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  const spec: AnimationSpec = {
    ...raw,
    id: typeof raw.id === 'string' && raw.id ? raw.id : newAnimationId(),
    type: String(raw.type),
    duration: finite(raw.duration, 1),
    params: typeof raw.params === 'object' && raw.params ? raw.params : {},
  };
  if (raw.delay !== undefined) spec.delay = Math.max(0, finite(raw.delay, 0));
  if (raw.repeat !== undefined) spec.repeat = Math.max(0, Math.round(finite(raw.repeat, 0)));
  const a = raw.anchor as unknown;
  if (a && typeof a === 'object' && Number.isFinite(Number((a as { x: unknown }).x)) && Number.isFinite(Number((a as { y: unknown }).y))) {
    const clamp = (v: unknown) => Math.min(10, Math.max(-10, Number(v)));
    spec.anchor = { x: clamp((a as { x: unknown }).x), y: clamp((a as { y: unknown }).y) };
  } else delete spec.anchor;
  if (raw.muted === true) spec.muted = true;
  else delete spec.muted;
  const def = animationDef(spec.type);
  if (!def) return spec;
  let params = spec.params;
  let duration = spec.duration;
  if (spec.origin === 'v1' && def.fromV1) {
    const converted = def.fromV1(spec.params, spec.duration);
    params = converted.params;
    duration = converted.duration ?? duration;
  }
  const { origin: _origin, ...rest } = spec;
  return { ...rest, duration: duration > 0 ? duration : def.duration, params: withDefaults(def, params) };
}
